# Inventario de commits pendientes de respaldo remoto

Fecha: 07/12/2026. Solo inventario. No hay push, merge ni despliegue.

El Maestro de productos está aceptado en local y no entra en la actualización de producción. Primero se actualiza producción con el STAGING estable. El Maestro se incorpora después, como bloque independiente, cuando se autorice.

## Pendiente de publicar

Ninguna de estas puntas está en origin.

| Rama | Punta local | Commits que origin no tiene | Publicación prevista |
| --- | --- | --- | --- |
| `policy/desarrollo-despliegue-incremental` | `8f67e99` | 1 respecto de `origin/main` | Rama propia. No actualizar `main` con un push de esta rama: sigue marcada como seguimiento de `origin/main`. |
| `perf/global-optimization-2026-12-02` | `93bb08b` | 26 respecto de `origin/feature/assistant-multichannel-dictation` (`aed85a4`) | Rama propia, sin mezclarla con `main`. Incluye `7649a09`. |
| `feature/catalogo-maestro-cima` | este inventario, después de `cec06f2` | 34 respecto de `origin/integration/farmafacil-staging-2026-11-24`, más este commit | Rama propia, sin mezclarla con `main` ni con la actualización de producción. |

La rama del catálogo no existe en origin. Los dos commits nuevos respecto del inventario anterior, que terminaba en `47568f5`, son:

- `11c0ac2`, migraciones preparadas, fixtures, configuración portable y prueba de instalación.
- `cec06f2`, informe `docs/catalog/PREPARACION_TECNICA_MAESTRO_STAGING.md`.

`docs/catalog/FASE_B0_FUENTES_ABIERTAS_PARAFARMACIA.md` sigue sin seguimiento y no forma parte del respaldo.

## Fuera de este respaldo

La actualización de producción con el STAGING estable no espera al Maestro. El despliegue del catálogo no está autorizado. Antes de integrarlo siguen pendientes la punta consolidada de STAGING, la numeración de migraciones, la capacidad para unos 417 MB y la reconciliación del menú, en especial Pedidos.
