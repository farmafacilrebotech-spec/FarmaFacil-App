# Inventario del despliegue de producción `dpl_E4gaf7gymeMdyztEs3NwziV9tFmP`

Fecha: 19/12/2026.
Alias: `https://app.farmafacil.solutions`
Proyecto Vercel: `farmafacil-app` (`prj_ezYhkMp2xjm2S5NJs1NO5z5mfMLB`)
Origen del despliegue: CLI. No es un despliegue Git.

## Commit

Los metadatos de Vercel asocian este despliegue a `d07cc1b737796e1c98f9e2c2a55f1c70118ff090` (`main`, «fix: avoid kiosk cookie mutation during RSC on revoked sessions»). Esa asociación es residual del directorio local desde el que se invocó la CLI. **No describe el código publicado.**

El código efectivo es el árbol CLI del candidato reconstruido B sobre A:

- `.worktrees/candidato-prod-bloque-b-sobre-a-20261219`

Este inventario queda en la rama `release/produccion-20261219`, que respalda ese árbol.

Despliegues consecutivos del mismo día:

| Paso | Identificador |
|---|---|
| Producción previa | `dpl_8CKAzQCvfWZV8b93Khugro5Uu4UD` |
| Bloque A | `dpl_FyqRQ814JRsHRdXgMzocEEvBn8gC` |
| Bloque B | `dpl_J75BBLNGuzxdopf3Ef37sCBckDx4` |
| B con flags OpenAI (alias actual) | `dpl_E4gaf7gymeMdyztEs3NwziV9tFmP` |

## Migraciones aplicadas en producción

Orden: 155, publicación A, 154, reconstrucción de B sobre A, 153, publicación B, flags.

- `supabase/migrations/155_pharmacy_catalog_search_unaccent_v1.sql`
- `supabase/migrations/154_assistant_personalized_trial_and_status_v1.sql`
- `supabase/migrations/153_profiles_update_own_grant_v1.sql`

No se aplicó 156. No se incorporó Maestro CIMA.

## Bloques publicados

Bloque A: buscador profesional, ficha de producto de solo lectura, corrección del dashboard, asistente IA multicanal, 154 y 155. Correcciones visuales: micrófono oculto si la farmacia no tiene asistente; «Ver promociones» oculto.

Bloque B: recuperación de contraseña profesional, restablecimiento de cliente, guardado de perfil, edición de direcciones, instalación simplificada, 153.

Imágenes: se conservan las originales de producción (`tubo.svg` 534129 bytes).

## Reversión

1. Reasignar el alias de producción a `dpl_8CKAzQCvfWZV8b93Khugro5Uu4UD` solo con autorización expresa.
2. Restaurar funciones SQL desde `docs/despliegue/produccion-20261219/backup/` y `docs/despliegue/cierre-cuenta-20261219/`.
3. 153: `docs/despliegue/cierre-cuenta-20261219/153_DOWN.sql`.
4. 154: `docs/despliegue/cierre-cuenta-20261219/154_DOWN.md`.

No promocionar STAGING completo. No desplegar `main` sucio ni worktrees mezclados.
