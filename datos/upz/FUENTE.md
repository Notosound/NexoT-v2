# Fuente de la UPZ de cada puesto

- **Capa:** Unidades de Planeamiento Zonal (UPZ) de Bogotá, Secretaría Distrital de Planeación / IDECA ([servicio oficial](https://sig.catastrobogota.gov.co/arcgis/rest/services/ordenamientoterritorial/unidadplaneamientozonal/MapServer/0)).
- **Copia usada:** `data/upz_limites.geojson` del repositorio público [mptqdecilion/bogota-priorizacion-upz](https://github.com/mptqdecilion/bogota-priorizacion-upz), que la descargó del servicio anterior el 16/10/2026. 112 UPZ. SHA-256 `19ea67b4d93f5552945b42d0ea6d362188ae94bf2eba55ab4d73596b2cc92bf0`.
- **Puestos:** `datos/divipole/bogota_congreso_2026.csv` (Divipole Congreso 2026).

## Cómo se generó

```bash
python scripts/datos/asignar_upz_puestos.py upz_limites.geojson \
  datos/divipole/bogota_congreso_2026.csv datos/upz/puestos_upz.csv \
  supabase/migrations/20261215000100_upz_puestos.sql
```

Cada puesto toma la UPZ donde caen sus coordenadas. Si cae fuera de toda UPZ pero a menos de 300 m de una (7 puestos de borde), toma esa. Los 18 puestos rurales (Sumapaz, veredas de Usme, Ciudad Bolívar, Chapinero, Santa Fe y Suba) quedan sin UPZ porque las zonas rurales no tienen UPZ.

Si se quiere más precisión, se puede repetir con la capa descargada directo del servicio oficial; el resultado debería ser el mismo.
