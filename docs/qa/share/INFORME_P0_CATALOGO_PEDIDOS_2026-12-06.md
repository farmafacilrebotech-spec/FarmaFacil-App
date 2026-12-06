# INFORME P0 — Catálogo, medicamentos y pedidos invitados (06/12/2026)

**Entorno:** STAGING únicamente (`dazfdcjscnpfvhcyjddt` / `farmafacil-staging`)  
**Farmacia:** TEST Fase7 QR Requests · `catalog.owner.074@farmafacil.test`  
**Pedido evidencia:** `#0208` · public_id catálogo `2mo6cq0yjss6ratr`  
**Base previa comunicada:** `1dd9828` · tip worktree antes de P0: `c294fe1`

---

## 1. Causa raíz

| Incidencia | Causa |
|---|---|
| Búsqueda «Sesderma» vacía en iPhone invitado | El cliente paginaba/filtraba solo el primer lote (~60–150) por **nombre** en memoria. No había búsqueda servidor por marca/EAN/CN sobre todo el catálogo. Había **150** Sesderma elegibles en BD. |
| ÁCIDO FUSÍDICO en `#0208` | Producto activo con `classification_status` NULL; catálogo público/kiosko **sin filtro** de medicamentos. |
| `#0208` bloqueado tras valorar 9 € | Gate `ff_public_qr_may_enter_preparing_v1` (062) exigía `customer_accepted_at` tras valorar. Pedidos ordinarios no emiten `/q`; la UI solo ofrecía cancelar / pago. |
| Progreso «Preparando» prematuro | `getOrderProgressSteps('request_pending')` marcaba el paso de preparación como actual. |
| OG WhatsApp «Panel de gestión» | `/o/[token]` heredaba metadatos del layout staff. |

---

## 2. Correcciones

### App
- `searchPublicCatalogAction` + debounce: búsqueda/paginación servidor (`p_offset`, `has_more`).
- Campos búsqueda: nombre, marca, SKU, EAN, CN, categoría (normalización acentos vía `ff_public_catalog_norm_v1`).
- Elegibilidad compartida TS/SQL: `excluded_medicine`, heurística Rx, pendientes sin categoría útil.
- Gate UI/TS: valorado → preparar **sin** aceptación obligatoria; rechazo explícito sigue bloqueando.
- `deriveQuoteBudgetStatus` → `valued_ready` (ya no `pending_acceptance` tras valorar).
- `/o` progreso: en `request_pending` todos los pasos `upcoming`.
- Metadatos OG/Twitter propios: título/descripción acordados; sin PII/productos/importes.
- Mismo criterio catálogo en QR invitado/registrado y kiosko (RPC).

### Migración `126` (aplicada en STAGING)
- `ff_public_catalog_list_v1` 4 args (query + offset + has_more + brand/ean).
- `ff_public_catalog_create_request_v1`: `product_not_requestable`.
- `ff_kiosk_search_products_v1`: mismo filtro + CN.
- `ff_public_qr_may_enter_preparing_v1`: valorado → `ok`.
- Backfill: **54** productos → `excluded_medicine` (solo `classification_status`; trigger 074 desactivado solo durante el UPDATE).
- Fusídico ISDIN 15 g / 30 g: `excluded_medicine`; búsqueda «fusidico» → 0 ítems.

**No** se tocó CIMA, Cartera, producción, main, passwords QA, ni históricos de pedidos.

---

## 3. Evidencia DB (post-mig)

| Check | Resultado |
|---|---|
| Sesderma count activos | 150 |
| RPC `Sesderma` limit 20 | `ok` count=20 `has_more=true` mode=`own` brand=`sesderma` |
| RPC offset 20 | count=20 `has_more=true` |
| RPC `fusidico` | count=0 |
| Gate `#0208` | `ok` (valued, unpaid, sin accept) |
| Clasificación Fase7 | 1380 NULL + 54 `excluded_medicine` |
| Región Vercel | `dub1` (conservada; Supabase pooler `eu-west-1`) |

---

## 4. Tests

```
node --experimental-strip-types --test \
  lib/orders/line-valuation.test.ts \
  lib/orders/quote-status.test.ts \
  lib/orders/public-order-view.test.ts \
  lib/orders/public-order-metadata.test.ts \
  lib/catalog/public-catalog-eligibility.test.ts \
  lib/catalog/public-catalog-migration-126.test.ts \
  lib/kiosk/public-catalog-cart-state.test.ts \
  lib/kiosk/public-catalog-limits.test.ts \
  lib/kiosk/public-catalog-request-validation.test.ts
→ 85 pass / 0 fail
```

---

## 5. Commit / deployment

| Campo | Valor |
|---|---|
| Branch | `perf/global-optimization-2026-12-02` |
| Commit | `7649a09` (`7649a090c922071f0de3c127144ad7a10250d872`) |
| Mig 126 | **aplicada** en STAGING (2026-12-06) |
| Deploy | `dpl_8dHaNZ2qKSK8szrPVZo21TwqMUDv` READY · región **dub1** |
| Alias | https://farmafacil-staging.vercel.app → apunta a ese deploy |
| Preview | https://farmafacil-staging-6htg2hlw8-pilars-projects-4b376277.vercel.app |
| OG live | `/o/*` → título «FarmaFácil · Seguimiento de pedido» (verificado) |

---

## 6. Checklist QA-118 / QA-138 (reducido)

### QA-118 — Catálogo público / kiosko
- [ ] iPhone invitado: buscar «Sesderma» → resultados de marca (no solo A…).
- [ ] Cargar más / scroll → sigue trayendo Sesderma (`has_more`).
- [ ] Buscar CN/EAN parcial (si hay dato) → hit.
- [ ] «fusidico» / ÁCIDO FUSÍDICO → no aparece; no solicitables.
- [ ] Catálogo propio (mode=own) sin mezclar genérico.
- [ ] Stock 0 / desconocido no bloquea ficha.
- [ ] Kiosko: misma exclusión y búsqueda por marca.

### QA-138 — Pedido ordinario invitado
- [ ] `#0208` (o réplica): tras valorar → estado presupuesto **Valorado — listo para preparar**.
- [ ] Ofrece **En preparación** (no solo cancelar/pago).
- [ ] Circuito: recibido → valorar → preparing → ready → entregado.
- [ ] Sin segunda aceptación del cliente; sin fake `customer_accepted_at`.
- [ ] Cobro/entrega bloqueados si quedan precios pendientes de valorar.
- [ ] `/o` del token: farmacia, nº, líneas, importes, pago, estado; **no** marca Preparando en pendiente de confirmar.
- [ ] Compartir enlace: OG «FarmaFácil · Seguimiento de pedido» + descripción acordada.
- [ ] Presupuesto especial `/q`: aceptación expresa sigue disponible (opcional; no bloquea ordinarios).
- [ ] Devolución parcial/total y modificación de líneas intactas.
- [ ] Aislamiento entre farmacias / token no enumera otros pedidos.

---

## 7. Residual / no hecho (piloto)

- Aceptación expresa de presupuesto especial **ya no bloquea** `preparing` (el enlace `/q` sigue vivo). Si QA pide re-bloqueo solo cuando hay token activo no respondido, abrir ticket post-piloto.
- No se integró maestro CIMA ni migraciones CIMA.
- No APK nueva.
- Backfill heurístico: 54 refs; revisar false positives en catálogo staff si aparece alguna parafarmacia marcada.
- Flag RPC `awaiting_customer_acceptance` sigue existiendo en payload 062 (legado); la UI ya no lo usa para bloquear.

---

## 8. Rollback STAGING (si hace falta)

1. Redeploy tip previo `c294fe1` / `dpl_FhpzqFux…`.
2. Gate: reponer cuerpo 062 de `ff_public_qr_may_enter_preparing_v1`.
3. Listado: DROP firma 4-args y reponer 055 (3-args).
4. `classification_status='excluded_medicine'` del backfill: restaurar manualmente tras listado (no hay snapshot previo).
