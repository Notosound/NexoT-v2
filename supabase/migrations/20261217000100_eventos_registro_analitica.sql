-- =====================================================================
-- Eventos: registro en la entrada (lo hace el equipo) y analítica
-- =====================================================================

-- Cómo llegó cada asistencia: por el QR o registrada por el equipo en la entrada
alter table public.asistencias
  add column canal text not null default 'qr' check (canal in ('qr', 'puerta')),
  add column registrado_por uuid;

-- ---------------------------------------------------------------------
-- Registro en la entrada: para quien no tiene celular o no escanea el QR.
-- Si la cédula ya está en la base, solo se marca la asistencia (sus datos
-- no cambian). Si es nueva, entra con el líder responsable del evento.
-- ---------------------------------------------------------------------
create or replace function public.registrar_asistencia_puerta(p_evento uuid, p jsonb) returns text
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  ev        public.eventos;
  v_ced     text := regexp_replace(coalesce(p ->> 'cedula', ''), '\D', '', 'g');
  v_tel     text := regexp_replace(coalesce(p ->> 'telefono', ''), '\D', '', 'g');
  v_edad    int := nullif(p ->> 'edad', '')::int;
  v_barrio  int := nullif(p ->> 'barrio_id', '')::int;
  v_persona uuid;
  v_n       int;
begin
  if not app.tiene_rol('admin', 'coordinador', 'lider') then
    raise exception 'Tu rol no puede registrar asistentes' using errcode = 'insufficient_privilege';
  end if;
  select * into ev from public.eventos
   where id = p_evento and organizacion_id = app.org_actual()
     and (app.tiene_rol('admin') or lider_id in (select app.mis_lideres()));
  if ev.id is null then raise exception 'Evento no encontrado'; end if;
  if not ev.activo then raise exception 'Este evento está cerrado. Reábrelo para registrar asistentes.'; end if;
  if v_ced !~ '^[0-9]{5,10}$' then raise exception 'Revisa la cédula: solo números, entre 5 y 10 dígitos.'; end if;

  select id into v_persona from public.personas
   where organizacion_id = ev.organizacion_id and cedula = v_ced and eliminado_en is null;
  if v_persona is not null then
    insert into public.asistencias (evento_id, persona_id, canal, registrado_por)
    values (ev.id, v_persona, 'puerta', auth.uid()) on conflict do nothing;
    get diagnostics v_n = row_count;
    return case when v_n = 0 then 'ya_estaba' else 'marcada' end;
  end if;

  -- Persona nueva: primero se avisa que faltan sus datos (el panel muestra el formulario)
  if not (p ? 'nombres') then return 'faltan_datos'; end if;
  -- Lo mismo que pide el formulario del QR, más el barrio (opcional)
  if length(trim(coalesce(p ->> 'nombres', ''))) = 0 then raise exception 'Escribe el nombre.'; end if;
  if v_tel !~ '^3[0-9]{9}$' then raise exception 'El celular debe tener 10 dígitos y empezar por 3.'; end if;
  if coalesce(p ->> 'sexo', '') not in ('femenino','masculino','otro','no_informa') then raise exception 'Elige una opción en sexo.'; end if;
  if v_edad is null or v_edad < 18 or v_edad > 120 then raise exception 'Escribe la edad (debe ser mayor de edad).'; end if;
  if coalesce((p ->> 'acepta')::boolean, false) is not true then raise exception 'Sin la autorización de datos no se puede registrar.'; end if;

  insert into public.personas (organizacion_id, lider_id, cedula, nombres, apellidos, sexo, edad_declarada, edad_declarada_en,
    telefono, barrio_id, origen, consentimiento_version, consentimiento_en, consentimiento_canal)
  values (ev.organizacion_id, ev.lider_id, v_ced, trim(p ->> 'nombres'), nullif(trim(coalesce(p ->> 'apellidos', '')), ''),
    p ->> 'sexo', v_edad, current_date, v_tel, v_barrio, 'manual', coalesce(p ->> 'aviso_version', 'evento'), now(), 'presencial')
  returning id into v_persona;
  insert into public.asistencias (evento_id, persona_id, nueva, canal, registrado_por)
  values (ev.id, v_persona, true, 'puerta', auth.uid());
  return 'nueva';
end $$;

revoke execute on function public.registrar_asistencia_puerta(uuid, jsonb) from public;
grant execute on function public.registrar_asistencia_puerta(uuid, jsonb) to authenticated;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'revoke execute on function public.registrar_asistencia_puerta(uuid, jsonb) from anon';
  end if;
end $$;

-- ---------------------------------------------------------------------
-- El formulario del QR también recibe el barrio (opcional)
-- ---------------------------------------------------------------------
create or replace function public.registrar_asistencia(p_token text, p jsonb) returns text
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  ev       public.eventos;
  v_origen text;
  v_ced    text := regexp_replace(coalesce(p ->> 'cedula', ''), '\D', '', 'g');
  v_tel    text := regexp_replace(coalesce(p ->> 'telefono', ''), '\D', '', 'g');
  v_edad   int := nullif(p ->> 'edad', '')::int;
  v_barrio int := nullif(p ->> 'barrio_id', '')::int;
  v_persona uuid;
begin
  select * into ev from public.eventos where token = p_token and activo;
  if ev.id is null then raise exception 'Este evento ya no recibe asistencias.'; end if;

  begin
    v_origen := split_part(coalesce(current_setting('request.headers', true)::json ->> 'cf-connecting-ip',
                                    current_setting('request.headers', true)::json ->> 'x-forwarded-for', ''), ',', 1);
  exception when others then v_origen := null; end;
  -- En un evento muchos usan la misma red (wifi del salón): límite más alto por conexión
  if (select count(*) from app.enlace_intentos where token = 'evento:' || p_token and en > now() - interval '1 day') >= 2000
     or (v_origen <> '' and (select count(*) from app.enlace_intentos where token = 'evento:' || p_token and origen = v_origen and en > now() - interval '1 hour') >= 300) then
    raise exception 'Demasiados registros seguidos. Intenta de nuevo en un rato.';
  end if;
  insert into app.enlace_intentos(token, origen) values ('evento:' || p_token, nullif(v_origen, ''));

  if v_ced !~ '^[0-9]{5,10}$' then raise exception 'Revisa la cédula: solo números, entre 5 y 10 dígitos.'; end if;
  if coalesce((p ->> 'acepta')::boolean, false) is not true then raise exception 'Para registrarte debes aceptar el tratamiento de tus datos.'; end if;

  select id into v_persona from public.personas where organizacion_id = ev.organizacion_id and cedula = v_ced and eliminado_en is null;
  if v_persona is not null then
    insert into public.asistencias (evento_id, persona_id) values (ev.id, v_persona) on conflict do nothing;
    return 'recibido';
  end if;

  -- Persona nueva: se pide lo mismo que en el formulario del líder
  if length(trim(coalesce(p ->> 'nombres', ''))) = 0 then raise exception 'Escribe tu nombre.'; end if;
  if v_tel !~ '^3[0-9]{9}$' then raise exception 'El celular debe tener 10 dígitos y empezar por 3.'; end if;
  if coalesce(p ->> 'sexo', '') not in ('femenino','masculino','otro','no_informa') then raise exception 'Elige una opción en sexo.'; end if;
  if v_edad is null or v_edad < 18 or v_edad > 120 then raise exception 'Escribe tu edad (debes ser mayor de edad).'; end if;

  insert into public.personas (organizacion_id, lider_id, cedula, nombres, apellidos, sexo, edad_declarada, edad_declarada_en,
    telefono, barrio_id, origen, consentimiento_version, consentimiento_en, consentimiento_canal)
  values (ev.organizacion_id, ev.lider_id, v_ced, trim(p ->> 'nombres'), nullif(trim(coalesce(p ->> 'apellidos', '')), ''),
    p ->> 'sexo', v_edad, current_date, v_tel, v_barrio, 'formulario', coalesce(p ->> 'aviso_version', 'evento'), now(), 'formulario')
  returning id into v_persona;
  insert into public.asistencias (evento_id, persona_id, nueva) values (ev.id, v_persona, true);
  return 'recibido';
end $$;

-- ---------------------------------------------------------------------
-- Analítica de eventos (solo cifras). Mismo alcance que v_eventos.
-- ---------------------------------------------------------------------
create view public.v_eventos_analitica as
select a.evento_id,
       coalesce(p.sexo, 'sin dato') as sexo,
       app.rango_edad(app.edad(p.fecha_nacimiento, p.edad_declarada, p.edad_declarada_en)) as rango_edad,
       b.nombre as barrio,
       lb.nombre as localidad_barrio,
       extract(hour from a.en at time zone 'America/Bogota')::int as hora,
       a.nueva,
       a.canal,
       exists (select 1 from public.asistencias o
                where o.persona_id = a.persona_id and o.evento_id <> a.evento_id and o.en < a.en) as repite,
       p.compromiso,
       count(*)::int as personas
from public.asistencias a
join public.eventos e on e.id = a.evento_id
join public.personas p on p.id = a.persona_id and p.eliminado_en is null
left join public.barrios b on b.id = p.barrio_id
left join public.localidades lb on lb.id = b.localidad_id
where e.organizacion_id = app.org_actual()
  and (app.tiene_rol('admin', 'candidato') or e.lider_id in (select app.mis_lideres()))
group by 1, 2, 3, 4, 5, 6, 7, 8, 9, 10;
grant select on public.v_eventos_analitica to authenticated;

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
                     'v_eventos_analitica') then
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
