"""Catálogo oficial de barrios de Bogotá, con su localidad y su UPZ.

Fuente: Sector Catastral de la Unidad Administrativa Especial de Catastro
Distrital (UAECD / IDECA), datos abiertos de Bogotá, licencia CC BY 4.0.
Cada sector es un barrio (zona urbana) o una vereda (zona rural).

Entrada: datos/barrios/sectores_catastrales.csv (código, nombre, tipo y un
punto dentro de cada sector) y los límites de localidades y UPZ en GeoJSON.
A cada sector se le asigna la localidad y la UPZ donde cae su punto.

Uso:
  python scripts/datos/generar_barrios.py datos/barrios/sectores_catastrales.csv \
      localidades.geojson upz_limites.geojson \
      datos/barrios/barrios.csv supabase/migrations/<nueva>.sql web/src/lib/demo-barrios.json
"""
import csv
import json
import sys
from collections import Counter, defaultdict

sys.path.insert(0, __file__.rsplit("/", 1)[0])
from asignar_upz_puestos import anillos, dentro, distancia  # noqa: E402

MINUSCULAS = {"de", "del", "la", "las", "los", "el", "y", "e"}


def nombre_bonito(s):
    s = " ".join(s.split())
    palabras = []
    for i, p in enumerate(s.lower().split(" ")):
        if i > 0 and p in MINUSCULAS:
            palabras.append(p)
        elif all(c in "ivxl" for c in p) and len(p) <= 4:
            palabras.append(p.upper())  # números romanos: II, IV, XXV
        else:
            palabras.append(p[:1].upper() + p[1:])
    return " ".join(palabras)


def sql_texto(s):
    return "null" if s is None else "'" + s.replace("'", "''") + "'"


def main(sectores, loc_geojson, upz_geojson, salida_csv, salida_sql, salida_demo):
    locs = [(f["properties"]["code"], anillos(f["geometry"]))
            for f in json.load(open(loc_geojson, encoding="utf-8"))["features"]]
    upzs = [(" ".join(str(f["properties"]["upz_nombre"]).split()).title(), anillos(f["geometry"]))
            for f in json.load(open(upz_geojson, encoding="utf-8"))["features"]]

    filas = []
    for r in csv.DictReader(open(sectores, encoding="utf-8")):
        x, y = float(r["lon"]), float(r["lat"])
        loc = next((c for c, p in locs if dentro(x, y, p)), None)
        if loc is None:
            loc = min((distancia(x, y, p), c) for c, p in locs)[1]
        upz = next((n for n, p in upzs if dentro(x, y, p)), None)
        filas.append({"codigo": r["codigo"], "nombre": nombre_bonito(r["nombre"]), "tipo": int(r["tipo"]),
                      "localidad": loc, "upz": upz})

    # Un nombre por localidad: algunos barrios están partidos en varios sectores
    grupos = defaultdict(list)
    for f in filas:
        grupos[(f["localidad"], f["nombre"])].append(f)
    barrios = []
    for (loc, nombre), fs in sorted(grupos.items()):
        upz = Counter(f["upz"] for f in fs if f["upz"]).most_common(1)
        barrios.append({"localidad": loc, "nombre": nombre, "upz": upz[0][0] if upz else None,
                        "rural": all(f["tipo"] == 1 for f in fs),
                        "sectores": " ".join(sorted(f["codigo"] for f in fs))})

    with open(salida_csv, "w", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, fieldnames=list(barrios[0]))
        w.writeheader()
        w.writerows(barrios)

    valores = ",\n".join(
        f"  ({sql_texto(b['localidad'])}, {sql_texto(b['nombre'])}, {sql_texto(b['upz'])}, "
        f"{'true' if b['rural'] else 'false'}, {sql_texto(b['sectores'])})" for b in barrios)
    with open(salida_sql, "w", encoding="utf-8") as f:
        f.write(SQL.replace("{N}", str(len(barrios))).replace("{S}", str(len(filas))).replace("{VALORES}", valores))

    demo = [[int(b["localidad"]), b["nombre"], b["upz"]] for b in barrios]
    with open(salida_demo, "w", encoding="utf-8") as f:
        json.dump(demo, f, ensure_ascii=False, separators=(",", ":"))

    por_loc = Counter(b["localidad"] for b in barrios)
    print(f"{len(filas)} sectores → {len(barrios)} barrios; sin UPZ: {sum(1 for b in barrios if not b['upz'])}")
    print("Por localidad:", dict(sorted(por_loc.items())))


SQL = """-- =====================================================================
-- Catálogo oficial de barrios de Bogotá
-- =====================================================================
-- Fuente: Sector Catastral, Unidad Administrativa Especial de Catastro
-- Distrital (UAECD / IDECA), datos abiertos de Bogotá, CC BY 4.0.
-- Generado por scripts/datos/generar_barrios.py — NO editar a mano.
-- Datos revisables en datos/barrios/barrios.csv
--
-- {S} sectores catastrales agrupados en {N} barrios (un nombre por
-- localidad). Cada barrio trae su localidad y su UPZ.
--
-- El barrio es donde VIVE la persona; la localidad del registro es donde
-- VOTA. Por eso son campos distintos.

create table public.barrios (
  id            serial primary key,
  localidad_id  int not null references public.localidades(id),
  nombre        text not null,
  nombre_normal text not null,
  upz           text,
  rural         boolean not null default false,
  sectores      text not null,               -- códigos de sector catastral
  unique (localidad_id, nombre)
);
create index barrios_normal_idx on public.barrios(nombre_normal);

insert into public.barrios (localidad_id, nombre, nombre_normal, upz, rural, sectores)
select l.id, v.nombre, app.normalizar(v.nombre), v.upz, v.rural, v.sectores
from (values
{VALORES}
) as v(localidad, nombre, upz, rural, sectores)
join public.localidades l on l.codigo = v.localidad
join public.municipios m on m.id = l.municipio_id and m.divipola = '11001';

alter table public.barrios enable row level security;
create policy catalogo_lectura on public.barrios for select to authenticated using (true);
create policy catalogo_publico on public.barrios for select to anon using (true);
grant select on public.barrios to authenticated, anon;

-- Barrio de cada persona: del catálogo. El texto "barrio" se conserva
-- (importaciones viejas, barrios fuera de Bogotá) y se llena solo.
alter table public.personas add column barrio_id int references public.barrios(id);
create index personas_barrio_idx on public.personas(barrio_id) where barrio_id is not null;

create or replace function app.personas_barrio() returns trigger
language plpgsql set search_path = public, app, pg_temp as $$
declare v_id int; v_n int;
begin
  if new.barrio_id is not null then
    if tg_op = 'INSERT' or new.barrio_id is distinct from old.barrio_id then
      select nombre into new.barrio from public.barrios where id = new.barrio_id;
    end if;
  elsif new.barrio is not null and (tg_op = 'INSERT' or new.barrio is distinct from old.barrio) then
    -- Texto escrito a mano o importado: si coincide con un solo barrio, se enlaza
    select min(id), count(*) into v_id, v_n from public.barrios
    where nombre_normal = app.normalizar(new.barrio);
    if v_n = 1 then new.barrio_id := v_id; end if;
  end if;
  return new;
end $$;

create trigger personas_barrio before insert or update of barrio, barrio_id on public.personas
  for each row execute function app.personas_barrio();

-- Enlaza los barrios ya escritos
update public.personas set barrio = barrio where barrio is not null and barrio_id is null;

-- Simpatizantes por barrio donde viven (solo cifras)
create view public.v_barrios as
select b.id as barrio_id, b.nombre as barrio, b.upz, l.id as localidad_id, l.nombre as localidad,
       app.rango_edad(app.edad(p.fecha_nacimiento, p.edad_declarada, p.edad_declarada_en)) as rango_edad,
       coalesce(p.sexo, 'sin dato') as sexo,
       count(*)::int as personas
from public.personas p
join public.barrios b on b.id = p.barrio_id
join public.localidades l on l.id = b.localidad_id
where p.eliminado_en is null
  and p.organizacion_id = app.org_actual()
  and app.tiene_rol('admin','coordinador','candidato')
group by b.id, b.nombre, b.upz, l.id, l.nombre, 6, 7;
grant select on public.v_barrios to authenticated;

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
                     'v_e14_lideres', 'v_e14_plantilla', 'v_mis_digitaciones', 'v_e14_lecturas', 'v_barrios') then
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

-- Verificación
do $$
declare n int;
begin
  select count(*) into n from public.barrios;
  if n <> {N} then raise exception 'Barrios: se esperaban {N} y hay %', n; end if;
end $$;
"""

if __name__ == "__main__":
    main(*sys.argv[1:7])
