# INFORME P0 — Coherencia de precios, navegación y polling (07/12/2026)

**Entorno:** STAGING (`dazfdcjscnpfvhcyjddt` / `farmafacil-staging`)  
**Base conservada:** `7649a09` + mig **126** + dub1  
**Farmacia:** TEST Fase7 QR Requests · evidencia `#0210` (ya entregado tras QA; bug reproducible en pedidos no valorados)

---

## 1. Causa raíz — precios (#0210)

Al crear el pedido QR se copia el PVP de catálogo a `pharmacy_order_items.unit_price`, con `availability_status = pending`.

El trigger `ff_order_item_sync_price_pending_v1` (106) hacía `price_pending = false` si `unit_price > 0`, **aunque la farmacia no hubiera valorado**.

| Capa | Efecto |
|---|---|
| `/o` | Trataba el PVP como definitivo → 21,38 / 11,54 / total |
| Panel | `draftsFromOrder` solo precargaba si `available` → inputs vacíos (placeholder 0,00), `liveTotal = null`, **Confirmar valoración** deshabilitado |
| Texto UI | Seguía diciendo que hacía falta aceptación del cliente (obsoleto tras 126) |

---

## 2. Correcciones

### Precios (mig **127** + app)
- Trigger: `pending` → `price_pending=true` (orientativo); `available`/`unavailable` → confirmado.
- Panel: precarga PVP conocido y sugiere «Disponible» para confirmar en un paso; mixtos solo exigen valorar los pendientes.
- Cliente `/o`: distingue **unknown / estimated / confirmed / free**; muestra «Est.» + total estimado hasta confirmar; definitivo tras valoración.
- Sin cobro automático; importes siguen calculándose en servidor al confirmar.

### Estados
- Texto panel: bloqueo de preparación **solo hasta valorar** (o si hay rechazo). Pedidos ordinarios sin 2ª aceptación.

### Navegación
- Detalle sincronizado con `?order=`; menú **Pedidos** (ruta sin query) y **Volver a pedidos** regresan al listado conservando filtro en memoria.
- Consultas: vista master-detail en la misma ruta (no aplica el mismo fallo).

### Polling `/o`
- Intervalo **4 s** (antes 20 s) con pestaña visible.
- Refresh inmediato al foco / `pageshow` / volver a visible; sin sondeo en segundo plano.

---

## 3. Tests

```
node --experimental-strip-types --test \
  lib/catalog/price-display.test.ts \
  lib/orders/line-valuation-drafts.test.ts \
  lib/orders/public-order-view.test.ts \
  lib/orders/line-valuation.test.ts \
  lib/orders/quote-status.test.ts
→ 57 pass / 0 fail
```

---

## 4. Commit / deploy

| Campo | Valor |
|---|---|
| Commits | `acbd752` (fix) · `9d7fecd` (tsc onClick) |
| Mig 127 | **aplicada** STAGING 07/12 |
| Deploy | `dpl_7DExZLCFMHWJko95Rk9o6dQ8CLr7` READY → https://farmafacil-staging.vercel.app |
| Región | dub1 |

---

## 5. Checklist manual reducido

### Precios
- [ ] Nuevo pedido invitado con PVP de catálogo: panel precarga importes; Confirmar habilitado tras revisar.
- [ ] `/o` muestra «Est.» / total estimado hasta valorar; definitivo después.
- [ ] Pedido mixto (con/sin precio): solo pendientes exigen importe.
- [ ] Precio cero real (Gratis) tras confirmar available + 0.
- [ ] Kiosko / registrado: misma semántica en ticket y Mis pedidos.

### Flujo ordinario
- [ ] Tras valorar → En preparación (sin aceptación cliente).
- [ ] Listo → cobro mostrador → entregado → devolución.

### Nav + poll
- [ ] Desde detalle, menú Pedidos → listado.
- [ ] `/o` abierto: cambio a preparación visible en ≤5 s; al reabrir, inmediato.

### Regresión 126
- [ ] Búsqueda Sesderma / exclusión medicamentos intacta.
