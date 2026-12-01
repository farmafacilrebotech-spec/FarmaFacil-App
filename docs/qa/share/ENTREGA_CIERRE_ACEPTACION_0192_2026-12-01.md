# Entrega — Cierre aceptación física Pedido 0192 (2026-12-01)

Ámbito: solo STAGING. Sin producción, sin rebind de kioskos, sin mutar pedidos históricos, sin APK nuevo hasta aprobar muestras.

## Correcciones

### 1. Seguimiento QR tras entrega + devoluciones
- Polling `/o/{token}` continúa con pestaña visible también en `delivered` (y al recuperar foco).
- Migración **108**: `ff_get_order_by_access_token_v1` expone `returned_quantity` y resumen `returns` (importe acumulado, kind) sin motivos, actores ni auditoría.
- UI pública: cantidades originales/devueltas, importe original, devoluciones, neto; distingue «Devolución registrada» vs «Reembolso realizado»; estado operativo Entregado intacto; `total_amount` histórico sin tocar; mismo nº/token.

### 2. Desglose de precios
- Con qty > 1: precio unitario (`X € / ud.`) + importe de línea.
- Aplicado en seguimiento QR, ticket web kiosko, panel farmacia y renderer Android.
- Caso referencia: 2× 7,93 € → 15,86 €; total modificado 55,33 € en muestra.

### 3. Stock en buscador de modificación
- `OrderProductSearch`: stock oculto por defecto (`showStock=false`), alineado con el catálogo (visualización no habilitada).
- Política no bloqueante sin cambios.

### 4. Ticket térmico (jerarquía 0015)
- Logo → **FARMAFÁCIL** → farmacia → **Pedido N** → líneas (nombres multilínea) → **TOTAL** / **SUBTOTAL** → pago único → QR → «Escanea para consultar el estado de tu pedido» → «Gracias por confiar en tu farmacia».
- Eliminado eslogan B2B en ticket, confirmación kiosko y seguimiento público (web comercial / B2B intactos).
- Android `KioskTicketBitmap`: SUBTOTAL + «Importe definitivo pendiente de valoración» coherente con payload; **código preparado, APK no compilado**.

### 5. Pruebas y muestras
- `npm run test:order-lines-106` (+ `order-line-amount-display`): devolución parcial/total/acumulada/duplicada, poll post-delivered, importes.
- PNG: `docs/qa/share/tickets-0192/`
  - `Ticket_Propuesta_Precios_Conocidos.png` (TOTAL 55,33 € + desglose 2×)
  - `Ticket_Propuesta_Pendiente_Valoracion.png` (SUBTOTAL)
  - `Ticket_Propuesta_Todo_Pendiente.png`

## Despliegue
- Web: únicamente `farmafacil-staging`.
- Deploy: `dpl_BFyLH85M4Bj6iDszwQ9iJWM5HfeS` → https://farmafacil-staging.vercel.app
- Inspector: https://vercel.com/pilars-projects-4b376277/farmafacil-staging/BFyLH85M4Bj6iDszwQ9iJWM5HfeS
- Commit: `0eac27b`
- SQL **108 aplicada** en staging `dazfdcj…` (`returned_quantity` en RPC verificado).
- Android: código en repo; **APK no compilado** (pendiente OK muestras PNG).
