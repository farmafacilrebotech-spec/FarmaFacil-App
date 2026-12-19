# INFORME — Separación pedidos ordinarios vs presupuestos expresos (07/12/2026)

**STAGING** · Base `acbd752`/`9d7fecd` + migs 126–127 · Farmacia Fase7 · evidencia `/q` #0208 v3

## Causa raíz
La valoración ordinaria incrementaba `quote_version` y permitía emitir `/q`. El GET de presupuesto trataba cualquier token vivo en pedido no cancelado como `awaiting_decision` (también tras preparar/entregar). No había flag de «presupuesto expreso».

## Correcciones
| Pieza | Cambio |
|---|---|
| Mig **128** | `/q` GET/DECIDE: sin decisión si no `request_pending`; estados `order_closed` / `order_in_progress`. RPC staff `ff_pharmacy_issue_order_access_token_v1` → `/o` |
| Mig **129** | Columna `requires_decision` en tokens. Históricos = false (p. ej. #0208). Solo «Solicitar aceptación» marca true |
| `/q` UI | Expreso: Pendiente de respuesta / Aceptado / Rechazado + caducidad. Ordinario/histórico: «Valoración del pedido», sin Aceptar/Rechazar ni «Decisión —» |
| Panel | Etiqueta «Valoración del pedido»; botón principal **Copiar enlace de seguimiento**; presupuesto expreso secundario |
| 126 | Guard `product_not_requestable` verificado intacto |

No se tocó SuperAdmin/tarifas comerciales.

## Evidencia
- #0208 token v3 activo: `requires_decision=false` → sin aceptación obligatoria
- create_request: `has_guard=true` (medicamentos)

## Tests
`public-quote-display`, `public-quote-map`, `quote-status`, mig-126 → pass

## Deploy
`dpl_3od7r9KiE4e4AZezZH9bCNijUEEy` · commit `bc9dfd3` · migs **128+129** aplicadas → https://farmafacil-staging.vercel.app

## Checklist manual
- [ ] `/q` #0208: Valoración del pedido, sin Aceptar/Rechazar
- [ ] Pedido ordinario valorado: Copiar seguimiento /o; preparar sin aceptación
- [ ] Solicitar aceptación → `/q` con Pendiente de respuesta + botones
- [ ] Entregado/cancelado/stale: sin decisión
- [ ] Fusídico / Rx no solicitables en catálogo público
