# Barrios oficiales de Bogotá

**Fuente:** Unidad Administrativa Especial de Catastro Distrital (UAECD), capa
*Sector Catastral* publicada en el portal de Datos Abiertos Bogotá / IDECA.
Versión 09.26, actualizada el 2026-10-15. Licencia CC BY 4.0
(atribución: UAECD – Catastro Bogotá).

- Archivo descargado (zip): sha256 `6f2844d8eb4ef8e52513a5aa6772fd0014caf4a211f6cbcc1f36ceba9b68b537`
- `sectores_catastrales.csv`: 1230 sectores (código, nombre, tipo urbano/rural y un
  punto interior lon/lat de cada polígono). El sector catastral es la unidad que
  Catastro usa como "barrio".

## Cómo se arma la lista

`python3 scripts/datos/generar_barrios.py` lee el CSV y:

1. Ubica cada sector en su localidad y su UPZ (capa de UPZ de IDECA, la misma de
   `datos/upz/`) con su punto interior.
2. Une los sectores que comparten nombre dentro de la misma localidad
   (por ejemplo "Barrancas" partido en varios sectores): 1230 sectores → 1204 barrios.
   130 barrios quedan sin UPZ (zona rural o fuera de las UPZ).
3. Escribe `barrios.csv`, la migración `supabase/migrations/20261216000100_barrios.sql`
   y la lista de la demostración `web/src/lib/demo-barrios.json`.

El portal cortaba la conexión desde el servidor de trabajo, así que el zip se
descargó y se leyó desde un navegador; la suma de verificación del CSV coincidió
en ambos lados.
