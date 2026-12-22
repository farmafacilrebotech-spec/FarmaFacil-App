# Auditoría previa — buscador y asistente (22/12/2026)

## Versiones vigentes

| Entorno | Despliegue | URL |
|---|---|---|
| Producción | `dpl_HdBdRr4cwwTj83diSb2wTnTSzfkv` | https://app.farmafacil.solutions |
| STAGING | `dpl_CFG9RWkNRu1v9SiE1Wpunef3RYBH` | https://farmafacil-staging.vercel.app |

`origin/main` (`53e0512`) **no** coincide con producción.

Respaldo GitHub del código de producción: `backup/produccion-dpl-HdBd-20261220` (`fc79d52`).

Base de trabajo de este bloque: esa rama de respaldo, en `feat/buscador-asistente-piloto-20261222`.

La base de datos de producción ya tiene la migración 160 (activación de prueba IA). El código de aplicación vigente sigue siendo el de `dpl_HdBd`.

## Motores actuales

1. **Kiosko** — `ff_kiosk_search_products_v1`: ILIKE sensible a tildes sobre nombre, marca, SKU, EAN, CN, categoría y subcategoría. Debounce 350 ms. Busca antes de paginar.
2. **App móvil / QR** — `ff_public_catalog_list_v1`: LIKE sin tildes sobre los mismos campos. Debounce 300 ms. Mientras llega el servidor, filtraba en local la página ya cargada.
3. **Asistente kiosko** — extrae literales y llama al RPC del kiosko. Enumeraba productos en el prompt.
4. **Asistente móvil** — mismo extractor, RPC público. Enumeraba productos en el prompt.
5. **Panel profesional** — `ff_pharmacy_catalog_list_v1`: sin tildes, **sin subcategoría**. Debounce 300 ms. Busca antes de paginar.

Ningún canal usaba descripción, laboratorio, familia de origen ni sinónimos.

## Causa de PROFILACTICO / preservativos

En el inventario piloto hay referencias cuyo nombre contiene `PROFILACTICO` y casi ninguna `preservativo`. La búsqueda era subcadena literal: `preservativos` no coincide con `PROFILACTICO`. No había diccionario.

## Búsqueda por marca perdida

En `dpl_2teH` el asistente reconocía marcas (`BRAND_RE`: Vichy, Avène, ISDIN…). En `dpl_HdBd` esa detección de marca aislada ya no estaba. El RPC sí buscaba marca, pero el asistente no trataba «Busco Vichy» con la misma cobertura de intención.

## Zip de referencia

`FarmaFacil_Taura.zip`, `buscar.mjs` y `prueba.mjs` no estaban en el escritorio, Descargas ni adjuntos de la sesión. La implementación sigue el prompt. No se ha incorporado inventario real.
