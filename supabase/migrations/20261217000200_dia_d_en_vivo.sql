-- =====================================================================
-- Día D en vivo: solo lo que el equipo sí puede reportar ese día
--   · testigos que llegaron a su mesa (enlace personal, sin cuenta)
--   · incidencias en los puestos
--   · recordatorios del líder a su gente (reemplaza "ya votó")
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Recordatorios. La tabla votos_marcados se reutiliza: ahora guarda a
--    quién ya le recordó su líder que vote (lo único que se puede saber).
-- ---------------------------------------------------------------------
comment on table public.votos_marcados is 'Día D: personas a las que su líder ya les recordó votar';
drop function public.marcar_voto(uuid, uuid, boolean);

create or replace function public.marcar_recordado(p_eleccion uuid, p_persona uuid, p_recordado boolean)
returns boolean language plpgsql security definer set search_path = public, pg_temp as $$
declare v_org uuid;
begin
  if not app.tiene_rol('admin', 'coordinador', 'lider') then
    raise exception 'Tu rol no puede marcar recordatorios' using errcode = 'insufficient_privilege';
  end if;
  if not exists (select 1 from public.elecciones where id = p_eleccion and organizacion_id = app.org_actual()) then
    raise exception 'Elección no encontrada';
  end if;
  select organizacion_id into v_org from public.personas
   where id = p_persona and eliminado_en is null and lider_id in (select app.mis_lideres());
  if v_org is null then raise exception 'Esa persona no está en tu lista'; end if;
  if p_recordado then
    insert into public.votos_marcados (eleccion_id, organizacion_id, persona_id, marcado_por)
    values (p_eleccion, v_org, p_persona, auth.uid()) on conflict do nothing;
  else
    delete from public.votos_marcados where eleccion_id = p_eleccion and persona_id = p_persona;
  end if;
  return p_recordado;
end $$;

drop view public.v_dia_d;
create view public.v_dia_d as
select e.id as eleccion_id, li.id as lider_id, li.nombre as lider,
       l.id as localidad_id, coalesce(l.nombre, 'Sin lugar de votación') as localidad,
       count(p.id)::int as personas,
       count(v.persona_id)::int as recordados
from public.elecciones e
join public.personas p on p.organizacion_id = e.organizacion_id and p.eliminado_en is null
join public.lideres li on li.id = p.lider_id
left join public.puestos pu on pu.id = p.puesto_id
left join public.localidades l on l.id = pu.localidad_id
left join public.votos_marcados v on v.eleccion_id = e.id and v.persona_id = p.id
where e.organizacion_id = app.org_actual()
  and (app.tiene_rol('candidato') or p.lider_id in (select app.mis_lideres()))
group by e.id, li.id, li.nombre, l.id, l.nombre;
grant select on public.v_dia_d to authenticated;

-- ---------------------------------------------------------------------
-- 2. Testigos: enlace personal y hora de llegada
-- ---------------------------------------------------------------------
alter table public.testigos
  add column token    text unique default app.token_nuevo(),
  add column llego_en timestamptz;
update public.testigos set token = app.token_nuevo() where token is null;
alter table public.testigos alter column token set not null;

create or replace view public.v_testigos as
select t.id, t.eleccion_id, t.persona_id, p.nombres, p.apellidos, p.cedula, p.telefono,
       t.puesto_id, pu.nombre as puesto, l.nombre as localidad, t.mesas, li.nombre as lider,
       t.token, t.llego_en
from public.testigos t
join public.personas p on p.id = t.persona_id
join public.puestos pu on pu.id = t.puesto_id
join public.localidades l on l.id = pu.localidad_id
left join public.lideres li on li.id = p.lider_id
where t.organizacion_id = app.org_actual() and app.tiene_rol('admin', 'coordinador');

-- El coordinador marca la llegada cuando el testigo le avisa por teléfono
create or replace function public.marcar_llegada_testigo(p_id bigint, p_llego boolean) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if not app.tiene_rol('admin', 'coordinador') then
    raise exception 'Solo administradores y coordinadores' using errcode = 'insufficient_privilege';
  end if;
  update public.testigos set llego_en = case when p_llego then coalesce(llego_en, now()) end
   where id = p_id and organizacion_id = app.org_actual();
  if not found then raise exception 'Testigo no encontrado'; end if;
end $$;

-- Página del testigo (enlace personal, sin cuenta)
create or replace function public.testigo_info(p_token text)
returns table (nombre text, campana text, eleccion text, puesto text, direccion text, localidad text, mesas int[], mesas_total int, llego_en timestamptz)
language sql stable security definer set search_path = public, pg_temp as $$
  select p.nombres, o.nombre, e.nombre, pu.nombre, pu.direccion, l.nombre, t.mesas, pu.mesas_total, t.llego_en
  from public.testigos t
  join public.personas p on p.id = t.persona_id and p.eliminado_en is null
  join public.elecciones e on e.id = t.eleccion_id
  join public.organizaciones o on o.id = t.organizacion_id and o.activa
  join public.puestos pu on pu.id = t.puesto_id
  join public.localidades l on l.id = pu.localidad_id
  where t.token = p_token
$$;

create or replace function public.testigo_llegue(p_token text) returns timestamptz
language plpgsql security definer set search_path = public, pg_temp as $$
declare v timestamptz;
begin
  update public.testigos set llego_en = coalesce(llego_en, now()) where token = p_token returning llego_en into v;
  if v is null then raise exception 'Este enlace ya no es válido.'; end if;
  return v;
end $$;

-- ---------------------------------------------------------------------
-- 3. Incidencias en los puestos
-- ---------------------------------------------------------------------
create table public.incidencias (
  id              bigserial primary key,
  organizacion_id uuid not null,
  eleccion_id     uuid not null,
  puesto_id       int not null references public.puestos(id),
  mesa            int,
  tipo            text not null check (tipo in ('material', 'jurados', 'orden_publico', 'presion', 'conteo', 'otro')),
  grave           boolean not null default false,
  detalle         text check (length(detalle) <= 500),
  testigo_id      bigint references public.testigos(id) on delete set null,
  reportado_por   uuid default auth.uid(),
  en              timestamptz not null default now(),
  resuelta_en     timestamptz,
  foreign key (eleccion_id, organizacion_id) references public.elecciones(id, organizacion_id)
);
create index incidencias_eleccion_idx on public.incidencias(eleccion_id, en desc);
alter table public.incidencias enable row level security;
create policy incidencia_ver on public.incidencias for select to authenticated
  using (organizacion_id = app.org_actual() and app.tiene_rol('admin', 'coordinador', 'candidato'));
grant select on public.incidencias to authenticated;
create trigger auditar after insert or update or delete on public.incidencias for each row execute function app.auditar();

create or replace function app.validar_incidencia(p jsonb, p_puesto int) returns void
language plpgsql stable set search_path = public, pg_temp as $$
declare v_max int;
begin
  if coalesce(p ->> 'tipo', '') not in ('material', 'jurados', 'orden_publico', 'presion', 'conteo', 'otro') then
    raise exception 'Elige qué pasó.';
  end if;
  if p ->> 'tipo' = 'otro' and length(trim(coalesce(p ->> 'detalle', ''))) < 5 then raise exception 'Cuenta brevemente qué pasó.'; end if;
  if length(coalesce(p ->> 'detalle', '')) > 500 then raise exception 'El detalle es muy largo (máximo 500 letras).'; end if;
  if p_puesto is null or not exists (select 1 from public.puestos where id = p_puesto) then raise exception 'Elige el puesto.'; end if;
  select max(numero) into v_max from public.mesas where puesto_id = p_puesto;
  if nullif(p ->> 'mesa', '') is not null and ((p ->> 'mesa')::int < 1 or (p ->> 'mesa')::int > coalesce(v_max, 0)) then
    raise exception 'Ese puesto tiene mesas de la 1 a la %', v_max;
  end if;
end $$;

-- Desde el panel (admin, coordinador o líder)
create or replace function public.reportar_incidencia(p_eleccion uuid, p jsonb) returns bigint
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_id bigint; v_puesto int := nullif(p ->> 'puesto_id', '')::int;
begin
  if not app.tiene_rol('admin', 'coordinador', 'lider') then
    raise exception 'Tu rol no puede reportar incidencias' using errcode = 'insufficient_privilege';
  end if;
  if not exists (select 1 from public.elecciones where id = p_eleccion and organizacion_id = app.org_actual()) then
    raise exception 'Elección no encontrada';
  end if;
  perform app.validar_incidencia(p, v_puesto);
  insert into public.incidencias (organizacion_id, eleccion_id, puesto_id, mesa, tipo, grave, detalle)
  values (app.org_actual(), p_eleccion, v_puesto, nullif(p ->> 'mesa', '')::int, p ->> 'tipo',
          coalesce((p ->> 'grave')::boolean, false), nullif(trim(coalesce(p ->> 'detalle', '')), ''))
  returning id into v_id;
  return v_id;
end $$;

-- Desde el enlace del testigo (en su propio puesto)
create or replace function public.testigo_incidencia(p_token text, p jsonb) returns bigint
language plpgsql security definer set search_path = public, pg_temp as $$
declare t public.testigos; v_id bigint;
begin
  select * into t from public.testigos where token = p_token;
  if t.id is null then raise exception 'Este enlace ya no es válido.'; end if;
  if (select count(*) from public.incidencias where testigo_id = t.id and en > now() - interval '1 day') >= 30 then
    raise exception 'Ya reportaste muchas incidencias hoy. Llama a tu coordinador.';
  end if;
  perform app.validar_incidencia(p, t.puesto_id);
  insert into public.incidencias (organizacion_id, eleccion_id, puesto_id, mesa, tipo, grave, detalle, testigo_id, reportado_por)
  values (t.organizacion_id, t.eleccion_id, t.puesto_id, nullif(p ->> 'mesa', '')::int, p ->> 'tipo',
          coalesce((p ->> 'grave')::boolean, false), nullif(trim(coalesce(p ->> 'detalle', '')), ''), t.id, null)
  returning id into v_id;
  return v_id;
end $$;

create or replace function public.resolver_incidencia(p_id bigint, p_resuelta boolean) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if not app.tiene_rol('admin', 'coordinador') then
    raise exception 'Solo administradores y coordinadores' using errcode = 'insufficient_privilege';
  end if;
  update public.incidencias set resuelta_en = case when p_resuelta then coalesce(resuelta_en, now()) end
   where id = p_id and organizacion_id = app.org_actual();
  if not found then raise exception 'Incidencia no encontrada'; end if;
end $$;

create view public.v_incidencias as
select i.id, i.eleccion_id, l.id as localidad_id, l.nombre as localidad, pu.id as puesto_id, pu.nombre as puesto,
       i.mesa, i.tipo, i.grave, i.detalle, (i.testigo_id is not null) as de_testigo, i.en, i.resuelta_en
from public.incidencias i
join public.puestos pu on pu.id = i.puesto_id
join public.localidades l on l.id = pu.localidad_id
where i.organizacion_id = app.org_actual() and app.tiene_rol('admin', 'coordinador', 'candidato');
grant select on public.v_incidencias to authenticated;

-- ---------------------------------------------------------------------
-- 4. Semáforo por puesto: inscritos, testigos que llegaron, incidencias
-- ---------------------------------------------------------------------
create view public.v_dia_d_puestos as
with ins as (
  select p.organizacion_id, p.puesto_id, count(*)::int as inscritos
  from public.personas p
  where p.eliminado_en is null and p.puesto_id is not null and p.organizacion_id = app.org_actual()
  group by 1, 2
)
select e.id as eleccion_id, l.id as localidad_id, l.nombre as localidad, pu.id as puesto_id, pu.nombre as puesto,
       coalesce(ins.inscritos, 0) as inscritos,
       (select count(*)::int from public.testigos t where t.eleccion_id = e.id and t.puesto_id = pu.id) as testigos,
       (select count(*)::int from public.testigos t where t.eleccion_id = e.id and t.puesto_id = pu.id and t.llego_en is not null) as llegaron,
       (select count(*)::int from public.incidencias i where i.eleccion_id = e.id and i.puesto_id = pu.id and i.resuelta_en is null) as incidencias_abiertas,
       (select count(*)::int from public.incidencias i where i.eleccion_id = e.id and i.puesto_id = pu.id and i.resuelta_en is null and i.grave) as incidencias_graves
from public.elecciones e
join public.puestos pu on true
join public.localidades l on l.id = pu.localidad_id
left join ins on ins.puesto_id = pu.id and ins.organizacion_id = e.organizacion_id
where e.organizacion_id = app.org_actual()
  and app.tiene_rol('admin', 'coordinador', 'candidato')
  and (ins.inscritos is not null
       or exists (select 1 from public.testigos t where t.eleccion_id = e.id and t.puesto_id = pu.id)
       or exists (select 1 from public.incidencias i where i.eleccion_id = e.id and i.puesto_id = pu.id));
grant select on public.v_dia_d_puestos to authenticated;

-- ---------------------------------------------------------------------
-- Permisos
-- ---------------------------------------------------------------------
revoke execute on function public.marcar_recordado(uuid, uuid, boolean), public.marcar_llegada_testigo(bigint, boolean),
  public.testigo_info(text), public.testigo_llegue(text), public.reportar_incidencia(uuid, jsonb),
  public.testigo_incidencia(text, jsonb), public.resolver_incidencia(bigint, boolean) from public;
grant execute on function public.marcar_recordado(uuid, uuid, boolean), public.marcar_llegada_testigo(bigint, boolean),
  public.reportar_incidencia(uuid, jsonb), public.resolver_incidencia(bigint, boolean) to authenticated;
grant execute on function public.testigo_info(text), public.testigo_llegue(text), public.testigo_incidencia(text, jsonb) to authenticated;
revoke execute on function app.validar_incidencia(jsonb, int) from public;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'grant execute on function public.testigo_info(text) to anon';
    execute 'grant execute on function public.testigo_llegue(text) to anon';
    execute 'grant execute on function public.testigo_incidencia(text, jsonb) to anon';
  end if;
end $$;

-- Se agrega a las vistas que el panel puede pedir
create or replace function public.vista_completa(p_vista text, p_filtro text default '{}', p_orden text default null)
returns jsonb language plpgsql stable security invoker set search_path = public, pg_temp as $$
declare
  v_filtro jsonb := coalesce(nullif(p_filtro, ''), '{}')::jsonb;
  v_where  text := '';
  v_res    jsonb;
  k        text;
begin
  if p_vista not in ('v_demografia', 'v_tendencia_diaria', 'v_avance_lideres', 'v_ubicaciones_por_revisar', 'v_registros_mesa',
                     'v_calidad_lideres', 'v_seguimiento_lideres', 'v_metas_lideres', 'v_dia_d', 'v_testigos', 'v_testigos_cobertura',
                     'v_potencial_puestos', 'v_e14_pendientes', 'v_e14_revision', 'v_e14_localidades', 'v_e14_puestos',
                     'v_e14_lideres', 'v_e14_plantilla', 'v_mis_digitaciones', 'v_e14_lecturas', 'v_barrios',
                     'v_eventos_analitica', 'v_incidencias', 'v_dia_d_puestos') then
    raise exception 'Vista no permitida: %', p_vista;
  end if;
  if jsonb_typeof(v_filtro) <> 'object' then raise exception 'Filtro no válido'; end if;
  for k in select jsonb_object_keys(v_filtro) loop
    if k not in ('eleccion_id', 'historico_id') then raise exception 'Filtro no permitido: %', k; end if;
    v_where := v_where || (case when v_where = '' then ' where ' else ' and ' end)
               || format('t.%I = %L::uuid', k, v_filtro ->> k);
  end loop;
  if p_orden is not null and p_orden !~ '^[a-z_]+( desc)?(, ?[a-z_]+( desc)?)*$' then
    raise exception 'Orden no válido';
  end if;
  execute format('select coalesce(jsonb_agg(to_jsonb(t)%s), ''[]''::jsonb) from public.%I t%s',
                 case when p_orden is null then '' else ' order by ' || p_orden end, p_vista, v_where)
    into v_res;
  return v_res;
end $$;
