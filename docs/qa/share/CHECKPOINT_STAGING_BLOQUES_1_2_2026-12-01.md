# Checkpoint staging — bloques 1+2 consolidados (01/12/2026)

**Ámbito:** solo STAGING. No autoriza producción, integración de IA/catálogo, migraciones nuevas ni APK adicional.

## Punto de partida anclado

| Campo | Valor |
|--------|--------|
| Rama | `fix/qa-cierre-pedidos-material-2026-11-27` |
| Tip código consolidado | `e979db0e7483eeb59c5745217f4470eb13b8b3e1` |
| Etiqueta | `farmafacil-staging-consolidado-bloques-1-2-20261201` → `e979db0` |
| Deploy activo | `dpl_75Q7fsojUjVjHcoBhCeTrWXrM1JW` |
| URL | https://farmafacil-staging.vercel.app |
| Supabase staging | `dazfdcjscnpfvhcyjddt` |
| APK TEST | `~/Desktop/FarmaFacil-APK-TEST/FarmaFacil-TEST-0.2.16-staging.apk` |
| Package | `solutions.farmafacil.kiosk.staging.debug` · `0.2.16-staging-debug` · versionCode 17 |

### Commits de referencia de los bloques

| Bloque | Commit | Contenido |
|--------|--------|-----------|
| 2 comercial/SA | `a997a20` | PDF/aceptación presupuestos, `/presupuestos`, menú SA |
| 1 pedidos/kiosko | `098c21c` | Ticket final, histórico devoluciones, APK 0.2.16 |
| Tip tipado/staging | `e979db0` | Fixes TS post-deploy (`listPharmacyOrderReturns`) |

Ascendencia: `a997a20` → … → `098c21c` → … → `e979db0` (lineal).

## Migraciones aplicadas en staging (documentadas)

Aplicadas en `dazfdcj…` según entregas QA (no re-verificar SQL en este checkpoint):

| Mig. | Notas |
|------|--------|
| **105** | Access token pedido kiosko |
| **106** | Valoración / modificar / devoluciones |
| **107** | Correctiva `price_pending` en cerrados (`pending_closed=0`) |
| **108** | Returns en `ff_get_order_by_access_token_v1` |

En el árbol de esta rama coexisten ficheros con **números duplicados** (p. ej. 089/090/091 de catálogo vs email/seats). No se tocan aquí; son deuda de numeración a resolver antes de fusionar catálogo maestro.

## Pruebas y aceptación

### Superadas (automatizadas / de campo previas)

- Ticket Kotlin `KioskTicketBitmapTest` (aceptación 01/12).
- `register-order-return.test.ts` (bloqueo qty / devolvibles).
- Suite pedidos 106 / cierre 0192 (parcial/total/acumulada, QR post-entrega) según entregas previas.
- Deploy staging READY con huella de contenido de ambos bloques.
- Devolución parcial iPhone pedido 0193 (23,41 → 4,93 → 18,48) aceptada visualmente.
- Muestras PNG parafarmacia en `FarmaFacil-APK-TEST/ticket-samples-0.2.16/`.

### Pendiente de aceptación manual

- Instalación USB del APK TEST 0.2.16 en kiosko físico (ICOD), sin ADB ni desinstalar prod.
- Regresión ticket térmico tras ajustes (sin FARMAFÁCIL bajo logo; PENDING/SUBTOTAL/TOTAL; márgenes 80 mm).
- Histórico de devoluciones en panel (autor/fecha/cantidades/importes) en pedido real staging.
- Revisión final bloque comercial SA en paralelo (no bloquea este ancla).

## Siguiente oleada (NO integrada)

Futura integración de **IA / dictado** y **catálogo** debe partir de la etiqueta
`farmafacil-staging-consolidado-bloques-1-2-20261201` (`e979db0`), no de `main`.

### Inventario solo lectura — catálogo / IA

| Línea | Tip | Worktree / rama | Migraciones vs `e979db0` |
|-------|-----|-----------------|-------------------------|
| Catálogo maestro CIMA | `9127bfa` | `FarmaFacil-App-catalogo-maestro-cima` · `feature/catalogo-maestro-cima` | **Conflicto de numeración:** 107–118 propios (`107_catalog_…` … `118_catalog_intelligence_v1`) chocan con 107/108 de pedidos ya en staging |
| Taxonomía import B | `f3543e3` | `.worktrees/catalog-fase-b` · `feat/catalog-taxonomy-import-b` | Sin diff de migraciones; tip es ancestro de `e979db0` |
| Catálogo SA move | `0e41782` | `.worktrees/catalogo-maestro-move` · `feature/catalogo-maestro-sa-move` | Sin migraciones nuevas; rama divergente |
| Catalog role P0 | `dc875f3` | `.worktrees/catalog-role-p0` · `fix/catalog-role-permissions-p0` | Añade `074_catalog_role_permissions_v1.sql` |
| Publish kiosk catalog | `f032c98` | `FarmaFacil-App-catalog-publish` · `publish/kiosk-catalog-visual` | Sin migraciones; tip ancestro de `e979db0` |
| QR catalog grid/mobile | `877e424` / `00e8de4` | worktrees/repos dedicados | Sin migraciones nuevas relevantes |
| IA / dictado | — | **Sin rama de feature dedicada** | Auditoría en árbol: `docs/qa/share/AUDITORIA_ASISTENTE_MULTICANAL_DICTADO_2026-11-27.md` (commit `eb2c2c6`, ancestro de este tip). Plan maestro §1.9. No hay worktree «dictado» activo |

**No integrar** ninguna de estas líneas hasta planificar renumeración de migraciones CIMA (107+) y alcance IA.

## Prohibiciones vigentes

- No `main` / no force push / no producción.
- No deploy adicional en este checkpoint (alias ya apunta a `dpl_75Q7…`).
- No aplicar migraciones ni recompilar APK aquí.
