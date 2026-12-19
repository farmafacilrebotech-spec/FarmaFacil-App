# ENTREGA — Cierre consolidado QA kiosko, pedidos y material — 27/11/2026

**Rama:** `fix/qa-cierre-pedidos-material-2026-11-27`  
**Commits:** `fa0ea11` (+ `c377abe` docs)  
**Base previa STAGING:** `9f97b0e`  
**Supabase STAGING:** `dazfdcjscnpfvhcyjddt` · migración **106 aplicada**  
**URL STAGING:** https://farmafacil-staging.vercel.app  
**Deploy:** `dpl_EV8G3Qp2LjkNSYp2grLNzJydYGDZ` (READY · alias staging)  
**Producción:** sin intervención  
**Catálogo maestro:** sin cambios  

Distinción explícita:

| Capa | Estado |
|------|--------|
| Corrección en código | Implementada en esta rama |
| Migración SQL staging | **106 aplicada** en `dazfdcj…` |
| Despliegue web STAGING | **Efectivo** `dpl_EV8G3Qp2LjkNSYp2grLNzJydYGDZ` → farmafacil-staging.vercel.app |
| Aceptación física (ticket/APK/impresión) | **Pendiente de tu aceptación** — no cerrada |

---

## 1. Correcciones implementadas

### Ticket kiosko
- Android `KioskTicketBitmap`: si hay precios pendientes → **Subtotal valorado** + «Importe definitivo pendiente de confirmar»; **sin TOTAL**.
- Misma lógica que el ticket web.
- Previews Python regeneradas (Desktop `farmafacil-qa-cierre-2026-11-27/tickets/`).
- **APK no compilado** (coordinar con 0.2.16 tras aceptación visual).

### Valoración panel farmacia (kiosko)
- UI valoración para `source=kiosk` (precio unitario, gratis explícito = 0).
- RPC `ff_confirm_kiosk_order_line_prices_v1` + auditoría `pharmacy_order_line_price_events`.
- No modifica catálogo general.
- `price_pending` distingue pendiente vs gratis explícito.

### Modificar pedido (pre-cobro)
- Acción «Modificar pedido»: qty / eliminar / añadir (UUID producto) / precio.
- Dry-run + confirmación; conserva nº pedido y QR; histórico en `pharmacy_order_change_events`.
- Bloqueado tras cobro / en `public_qr` (flujo propio).

### Gates estado/cobro
- Servidor: no `ready` / `delivered` / `paid` con líneas `price_pending`.
- Mensaje con nombres de productos.
- Preparar sin precio: permitido.
- Pedidos históricos inconsistentes: **no alterados**; backfill solo marca `price_pending` donde `unit_price=0` (179 líneas en staging).

### Devoluciones
- Formulario parcial/total, motivo, anti doble devolución vía `returned_quantity`.
- Sin movimientos bancarios ni documentos fiscales automáticos.

### Seguimiento `/o/{token}`
- Polling ~20 s visible; pausa en pestaña oculta; refetch al foco.
- UI móvil: nombre a ancho, pendiente bajo el nombre, progreso simple, «Pagado» explícito.
- Token seguro sin cambios; sin vinculación por teléfono.

### Material publicitario
- A5: `backgroundFit: 'cover'` (sin franjas / sin deformar).
- Cartel pub: tapas papel `#F9F9F9` (no gris), nombre centrado.
- Pack = **3 páginas** (A5 + pliego 4 flyers + ad). Botón «pliego de 4 flyers».
- Instrucciones de impresión en UI (1 / 3 / 1 copias). Flyer estética intacta.
- Muestras: `~/Desktop/farmafacil-qa-cierre-2026-11-27/material/` (Fase7 + nombre largo).

---

## 2. Archivos y migraciones

- `supabase/migrations/106_kiosk_order_valuation_modify_returns_v1.sql` (+ notas apply)
- Pedidos: `lib/orders/*`, `components/pharmacy-tenant/order-*-section.tsx`, `pharmacy-orders-panel.tsx`, `app/f/.../pedidos/actions.ts`
- Público: `app/o/[token]/*`, `public-order-status-client.tsx`, `public-order-view.ts`
- Material: `pharmacy-qr-poster*.ts`, `pharmacy-flyer-sheet*`, `qr-tab.tsx`, `pharmacy-welcome-pack.ts`
- Ticket: `KioskTicketBitmap.kt` + tests + `export_ticket_previews.py`
- `.vercelignore` (límite tamaño deploy)

---

## 3. Resultados de pruebas

| Suite | Resultado |
|-------|-----------|
| `npm run test:order-lines-106` | 66/66 OK |
| `npm run test:public-order-view` | 8/8 OK |
| `npm run test:pharmacy-qr` | 76/76 OK |
| Migración 106 staging | Aplicada; RPCs presentes |
| Previews ticket PNG | Generadas |
| PDFs material (pack=3 págs) | Generados Fase7 + nombre largo |
| E2E Playwright pedidos/devoluciones | **No ejecutado end-to-end en UI** — verificar manual |
| Impresión física / APK | **Pendiente aceptación** |

---

## 4. Muestras visuales

- Tickets: `~/Desktop/farmafacil-qa-cierre-2026-11-27/tickets/`
- Material: `~/Desktop/farmafacil-qa-cierre-2026-11-27/material/`
  - `fase7-pack-bienvenida.pdf` (3 págs)
  - `nombre-largo-cartel-pub-a4.pdf` / `a3.pdf`
  - accesos A5 + pliegos 4

---

## 5. Commit y deployment

- Commit: `fa0ea11` — `fix(qa): cierre pedidos kiosko, valoración, material pack 3 págs`.
- Deploy: **solo** proyecto Vercel `farmafacil-staging` (alias Production del proyecto staging ≠ producción app).
- Supabase: staging `dazfdcj…` con 106.

---

## 6. Funcionalidades pendientes / otras líneas

| Ítem | Estado |
|------|--------|
| Menú lateral SuperAdmin | Otra línea / docs RF — no tocado |
| Asistente IA multicanal | Código parcial; **OPENAI_API_KEY staging pendiente** |
| Control consumo IA | Pendiente clave + entitlement |
| Dictado voz cliente/kiosko | Auditoría docs; no APK dictado |
| APK 0.2.16 | **No compilar** hasta OK previews + dictado |
| Catálogo maestro | Otra línea — no tocado |

---

## 7. Bloqueos reales

1. **OPENAI_API_KEY** ausente en Vercel staging → asistente no operativo.
2. **Aceptación física** ticket/material/impresión pendiente.
3. Añadir producto en «Modificar pedido» requiere UUID (sin buscador de catálogo en esta entrega).
4. Pedidos históricos con `unit_price=0` ahora `price_pending=true` (179): no se recalcularon totales; al marcar ready/paid exigirán valoración.

---

## 8. Pruebas manuales que debes repetir

1. Kiosko: pedido mixto → ticket (tras APK 0.2.16) subtotal vs total.
2. Panel Fase7: valorar 0189/0190; comprobar seguimiento `/o` sin refresh (≤20 s).
3. Intentar cobro/listo sin valorar → mensaje con productos.
4. Modificar qty pre-cobro; confirmar QR/nº iguales.
5. Devolución parcial + intento duplicado.
6. Material SA: A5 sin franja/logo cortado; pack 3 págs; pliego 4; ad sin cajas grises; nombre largo centrado.
7. Impresión pack: 1 A5 + 3× pliego A4 + 1 ad.

---

## 9. Preparación producción

**No listo para producción.** Staging operativo para aceptación. Producción requiere: OK físico, migración 106 autorizada en prod, APK 0.2.16, sin OPENAI accidental, sin catálogo maestro en este PR.
