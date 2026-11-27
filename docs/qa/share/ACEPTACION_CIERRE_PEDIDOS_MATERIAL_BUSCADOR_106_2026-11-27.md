# Aceptación — Buscador modificar pedido + seguridad mig. 106/107 — 27/11/2026

**Rama:** `fix/qa-cierre-pedidos-material-2026-11-27`  
**Commit:** `c40c24e`  
**Migraciones staging:** 106 + **107 aplicada**  
**Deploy web STAGING de este fix:** pendiente de redeploy autorizado (proyecto `farmafacil-staging` únicamente)  
**Alcance:** cierre del bloque pedidos + material del 27/11 (sin nuevas features).  
**Producción:** no tocada · **APK:** no compilado (pendiente aceptación visual ticket).

---

## 1. Buscador de productos al modificar pedido

| Criterio | Estado |
|----------|--------|
| Sustituye UUID manual | Sí — `OrderProductSearch` |
| Busca nombre / marca / CN (`national_code`) / EAN / SKU | Sí |
| Muestra nombre, precio o «Pendiente de valoración» | Sí |
| Imagen si existe | Slot preparado; catálogo actual **sin** columna imagen → «Sin img» |
| Selección + cantidad 1–99 | Sí |
| `orders.manage` + aislamiento `pharmacy_id` | Sí (`searchProductsForOrder`) |
| Stock no bloqueante | Sí (se muestra; no filtra) |
| Conserva nº pedido / QR | Sin cambios (sigue RPC 106 modify) |
| Auditoría de modificaciones | Sin cambios (change_events en confirm) |

**Archivos:**  
`lib/orders/search-products-for-order.ts` · `components/pharmacy-tenant/order-product-search.tsx` · `order-modify-section.tsx` · `pedidos/actions.ts`

---

## 2. Seguridad migración 106 → correctiva 107

### Auditoría staging (antes de 107)

- **179** líneas `price_pending`.
- **177** en pedidos operativos abiertos (mantener).
- **2** en pedidos finalizados (incorrecto reinterpretar como pendiente):
  - `0001` public_qr **delivered** / pending_confirmation — Champú infantil 0 €
  - `0189` kiosk **delivered** / **refunded** — A-DERMA… 0 €

### Correctiva 107 (aplicada en staging)

- Limpia `price_pending` en líneas `unit_price=0` de pedidos `delivered|cancelled` o payment `paid|refunded|waived`.
- **No** altera importes, estados ni históricos de cobro.
- Resultado: **pending_closed = 0**, **pending_open = 177**.

### 106 en repo (futuros first-apply)

Backfill de 106 **acotado** a pedidos abiertos (no cerrados). Si un entorno aplicó el 106 antiguo → obligatorio 107.

### Estrategia producción (cuando se autorice)

1. Aplicar **106 (repo actual)** + **107** en el mismo cambio autorizado.  
2. Verificar `pending_closed = 0` tras apply.  
3. No reinterpretar ceros históricos de pedidos finalizados.  
4. No tocar catálogo maestro.

---

## 3. Pruebas de regresión

| Suite | Resultado |
|-------|-----------|
| `npm run test:order-lines-106` | **69/69 OK** (search + gates/modify/returns) |
| `tsc --noEmit` | **OK** |
| SQL 107 staging | NOTICE cleared 2 lines · pending_closed=0 · pending_open=177 |
| E2E UI buscador | **Manual** — checklist abajo |
| Ticket físico / APK | **No** — pendiente aceptación visual previa |

---

## 4. Commits y migraciones para despliegue futuro

| Artefacto | Uso |
|-----------|-----|
| Commits del cierre 27/11 (`fa0ea11` …) | Base funcional pedidos/material |
| Commit de esta entrega (buscador + 107) | Completar bloque antes de aceptación |
| `106_kiosk_order_valuation_modify_returns_v1.sql` | Staging ya aplicada (backfill repo ahora acotado) |
| `107_price_pending_closed_orders_corrective_v1.sql` | Staging aplicada; **requerida** en prod tras 106 |
| Deploy web | Solo `farmafacil-staging` cuando se redeploye esta rama |
| APK 0.2.16 | **Bloqueado** hasta OK visual ticket |

---

## 5. Checklist de aceptación manual (STAGING)

1. Pedido kiosko unpaid → Modificar pedido → buscar por nombre / CN / EAN → añadir cantidad → vista previa → guardar → mismo display_number y QR `/o`.  
2. Stock 0: producto aparece y se puede añadir.  
3. Rol sin `orders.manage`: no ve acciones / búsqueda falla forbidden.  
4. Pedido cobrado: no modificar; sí devolución.  
5. Pedidos 0001 delivered / 0189 refunded: líneas 0 € **no** exigen valoración al refrescar (price_pending false).  
6. Pedido abierto con pendiente: sigue bloqueando ready/paid.  
7. Material pack 3 págs y ticket previews: sin regresión de alcance (no reabrir diseño).

---

## 6. Distinción de cierre

| Capa | Estado |
|------|--------|
| Código buscador | Implementado |
| 107 staging | Aplicada |
| Deploy web STAGING de este fix | Tras commit/redeploy |
| Aceptación física ticket/material | **Pendiente** |
| Producción | **No** |
| APK | **No** hasta OK visual |
