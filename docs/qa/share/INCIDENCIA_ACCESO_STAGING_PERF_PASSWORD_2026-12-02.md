# Incidencia acceso STAGING — contraseña kit QA (02/12/2026)

**Entorno:** solo STAGING (`dazfdcjscnpfvhcyjddt` / farmafacil-staging)  
**Sin:** prod · sin nuevas contraseñas en este informe · sin permisos alterados

---

## Causa

`scripts/staging-perf-probe.mjs --auth --set-temp-password` generaba una contraseña temporal aleatoria y la aplicaba con `updateUserById` **sin restaurar** al terminar.

## Usuarios afectados

| Email | ¿Afectado por el flag? | Restaurado |
|-------|------------------------|------------|
| `catalog.owner.074@farmafacil.test` | **Sí** (único objetivo del script) | Sí |
| Resto del kit QA | No por este flag | Sí (resync preventivo con `E2E_PASSWORD`) |

El probe **no** restauraba la contraseña original al finalizar.

## Acción realizada

1. Resync de contraseñas del kit desde `E2E_PASSWORD` (`.env.e2e.local`) vía `e2e-prepare-credentials.mjs` (staging only).
2. Verificación de login OK en 9/9 usuarios del kit.
3. Roles/farmacias intactos (owner/admin/pharmacist/staff en Fase7; dual Fase7+Staging1; SA `PLATFORM_SUPERADMIN`).
4. `--set-temp-password` **deshabilitado**; probes usan `perf.probe.074@farmafacil.test` + magiclink (sin mutar passwords del kit).

## Acceso manual

Puedes volver a entrar en STAGING con **`catalog.owner.074@farmafacil.test`** y la contraseña habitual del kit QA (`E2E_PASSWORD`).
