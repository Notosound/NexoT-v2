"""Asigna a cada puesto de votación de Bogotá la UPZ donde queda.

Cruza las coordenadas del catálogo (datos/divipole/bogota_congreso_2026.csv)
con los límites oficiales de las UPZ (Secretaría Distrital de Planeación /
IDECA, en GeoJSON WGS84). Sin dependencias: punto en polígono por cruce de
rayos.

Un puesto fuera de toda UPZ (zona rural, borde del mapa) toma la UPZ más
cercana si está a menos de 300 m; si no, queda sin UPZ (rural).

Uso:
  python scripts/datos/asignar_upz_puestos.py upz_limites.geojson \
      datos/divipole/bogota_congreso_2026.csv \
      datos/upz/puestos_upz.csv supabase/migrations/<nueva>.sql
"""
import csv
import json
import math
import sys

MAX_DISTANCIA_M = 300


def anillos(geom):
    if geom["type"] == "Polygon":
        return [geom["coordinates"]]
    if geom["type"] == "MultiPolygon":
        return geom["coordinates"]
    raise ValueError(geom["type"])


def dentro_anillo(x, y, anillo):
    adentro = False
    n = len(anillo)
    for i in range(n):
        x1, y1 = anillo[i][0], anillo[i][1]
        x2, y2 = anillo[(i + 1) % n][0], anillo[(i + 1) % n][1]
        if (y1 > y) != (y2 > y) and x < (x2 - x1) * (y - y1) / (y2 - y1) + x1:
            adentro = not adentro
    return adentro


def dentro(x, y, poligonos):
    for pol in poligonos:
        if dentro_anillo(x, y, pol[0]) and not any(dentro_anillo(x, y, h) for h in pol[1:]):
            return True
    return False


def metros(lon1, lat1, lon2, lat2):
    kx = 111320 * math.cos(math.radians(lat1))
    return math.hypot((lon2 - lon1) * kx, (lat2 - lat1) * 110540)


def distancia_segmento(px, py, ax, ay, bx, by):
    kx = 111320 * math.cos(math.radians(py))
    ky = 110540
    ax, ay, bx, by, qx, qy = ax * kx, ay * ky, bx * kx, by * ky, px * kx, py * ky
    dx, dy = bx - ax, by - ay
    t = 0 if dx == dy == 0 else max(0, min(1, ((qx - ax) * dx + (qy - ay) * dy) / (dx * dx + dy * dy)))
    return math.hypot(qx - (ax + t * dx), qy - (ay + t * dy))


def distancia(x, y, poligonos):
    mejor = float("inf")
    for pol in poligonos:
        for anillo in pol:
            for i in range(len(anillo) - 1):
                mejor = min(mejor, distancia_segmento(x, y, *anillo[i][:2], *anillo[i + 1][:2]))
    return mejor


def sql_texto(s):
    return "'" + s.replace("'", "''") + "'"


def main(geojson, catalogo, salida_csv, salida_sql):
    upz = []
    for f in json.load(open(geojson, encoding="utf-8"))["features"]:
        p = f["properties"]
        codigo = str(p["upz_codigo"]).strip()
        nombre = " ".join(str(p["upz_nombre"]).split()).title()
        upz.append((f"UPZ{int(codigo):02d}" if codigo.isdigit() else codigo, nombre, anillos(f["geometry"])))

    filas, sin, cercanas = [], [], []
    for r in csv.DictReader(open(catalogo, encoding="utf-8")):
        cod, nom = "", ""
        if r["lat"] and r["lon"] and r["descartadas"] != "True":
            x, y = float(r["lon"]), float(r["lat"])
            hallada = next((u for u in upz if dentro(x, y, u[2])), None)
            if hallada is None:
                d, u = min((distancia(x, y, u[2]), u) for u in upz)
                if d <= MAX_DISTANCIA_M:
                    hallada = u
                    cercanas.append(f"{r['nombre']} ({round(d)} m)")
            if hallada:
                cod, nom = hallada[0], hallada[1]
        if not cod:
            sin.append(r["nombre"])
        filas.append({"localidad": r["localidad"], "zona": r["zona"], "codigo": r["codigo"],
                      "puesto": r["nombre"], "upz_codigo": cod, "upz": nom})

    with open(salida_csv, "w", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, fieldnames=list(filas[0]))
        w.writeheader()
        w.writerows(filas)

    con = [f for f in filas if f["upz_codigo"]]
    valores = ",\n".join(
        f"  ({sql_texto(f['localidad'])}, {sql_texto(f['zona'])}, {sql_texto(f['codigo'])}, "
        f"{sql_texto(f['upz_codigo'])}, {sql_texto(f['upz'])})" for f in con)
    with open(salida_sql, "w", encoding="utf-8") as f:
        f.write(f"""-- =====================================================================
-- UPZ de cada puesto de votación de Bogotá
-- =====================================================================
-- La UPZ (Unidad de Planeamiento Zonal) agrupa varios barrios dentro de
-- una localidad. Se asigna por la ubicación del puesto sobre los límites
-- oficiales de UPZ (Secretaría Distrital de Planeación / IDECA).
-- Generado por scripts/datos/asignar_upz_puestos.py — NO editar a mano.
-- Datos revisables en datos/upz/puestos_upz.csv
--
-- {len(con)} de {len(filas)} puestos con UPZ. Sin UPZ (rurales o sin coordenadas): {len(sin)}.

alter table public.puestos
  add column upz_codigo text,
  add column upz        text;

update public.puestos p
set upz_codigo = v.upz_codigo, upz = v.upz
from (values
{valores}
) as v(localidad, zona, codigo, upz_codigo, upz)
join public.localidades l on l.codigo = v.localidad
join public.municipios m on m.id = l.municipio_id and m.divipola = '11001'
where p.localidad_id = l.id and p.zona = v.zona and p.codigo = v.codigo;

create index puestos_upz_idx on public.puestos(upz_codigo);

-- Verificación: si algún puesto no se encontró, la migración falla
do $$
declare n int;
begin
  select count(*) into n from public.puestos where upz_codigo is not null;
  if n <> {len(con)} then
    raise exception 'UPZ: se esperaban {len(con)} puestos con UPZ y hay %', n;
  end if;
end $$;
""")
    print(f"{len(con)} de {len(filas)} con UPZ; {len(cercanas)} por cercanía; sin UPZ: {len(sin)}")
    print("Por cercanía:", "; ".join(cercanas))
    print("Sin UPZ:", "; ".join(sin))


if __name__ == "__main__":
    main(*sys.argv[1:5])
