# Informe QA — Aurelia P0 (contexto farmacia / categorías / QR / elegibilidad)

**Fecha:** 2026-12-15  
**Farmacia:** Aurelia (`x4lsikay0cdbjib5`)  
**Entorno:** solo STAGING (`dazfdcj…` / `farmafacil-staging`). Sin producción. Sin Maestro/CIMA.

## BLOQUE 1 — Contexto de farmacia activa (área cliente)

### Causa
`ff_list_my_customer_orders_v1` listaba todos los pedidos del `auth.uid()` sin filtrar por farmacia del `publicId`. Mi cuenta / Mis pedidos / contadores / avisos mezclaban Fase7 con Aurelia. Compras tampoco defaultaban a la farmacia activa.

### Correcciones
- Migración **144** (aplicada en STAGING):
  - `ff_resolve_public_entrypoint_v1` expone `pharmacy_id`.
  - `ff_list_my_customer_orders_v1(limit, offset, public_id)` filtra por farmacia activa.
- Área cliente pasa `publicId` / `pharmacyId` en hub, pedidos, compras, detalle y refrescos live.
- Detalle de pedido de otra farmacia → `notFound` bajo el `publicId` actual.
- Globales sin cambio: Mis farmacias, perfil, direcciones, seguridad.
- Histórico no se borra; no se duplican cuentas.

### QA manual esperado
| Caso | Esperado |
|---|---|
| Aurelia seleccionada → Mi cuenta | Pedidos/compras/consultas/contadores solo Aurelia |
| Cambiar a Fase7 (otro QR / Mis farmacias) | Contexto operativo de Fase7; sesión intacta |
| Recarga / atrás / PWA | Mantiene ámbito del `publicId` de la URL |
| Pedido Fase7 bajo URL Aurelia | 404 / no listado |

## BLOQUE 2 — Categorías catálogo público

### Diagnóstico (STAGING Aurelia, elegibles)
| Categoría en producto | Nº elegibles |
|---|---|
| (sin categoría) | 1205 |
| AVENE (marca, no taxonomía FF) | 3 |
| OTROS (texto crudo) | 1 |

Origen: importador no asigna taxonomía comercial FarmaFácil → chips mostraban solo «OTROS».

### Correcciones
- `listPublicCatalogCategoryChips`: solo taxonomía comercial validada (+ alias legacy 8→26).
- Marcas / familias / OTROS crudos → cubo «Otros», nunca chip de marca.
- Si no hay ninguna comercial aplicable → **sin chips** (buscador + todos los productos).
- Si hay comerciales → chips `Todas` + comerciales presentes + `Otros` al final.
- Filtro local alineado (`filterPublicCatalogItems`).

### QA manual esperado
| Caso | Esperado |
|---|---|
| Aurelia hoy (casi sin categorías FF) | Sin fila de chips; buscador + listado completo elegible |
| Producto con «Protección solar» / «Cuidado facial» | Aparece chip comercial + Todas + Otros |
| AVENE / vacío | No generan chip propio; van a Otros si hay comerciales |

## BLOQUE 3 — Materiales QR SuperAdmin

### Causa
Botón «Descargar pliego de 4 flyers (A4)» en la misma fila flex que Vista previa/PDF/Imprimir; texto largo desbordaba hacia Plantilla 3.

### Corrección
- Acciones primarias en una fila; pliego en fila propia dentro de la tarjeta.
- `min-w-0` / `overflow-hidden` en cards; botón con wrap.
- PDF / diseño de plantillas intactos.

### QA manual esperado
Zoom 80–150 %, viewport estrecho y `lg:grid-cols-3`: el pliego no invade Plantilla 3.

## BLOQUE 4 — Regresión elegibilidad 142/143

### Comprobación STAGING (solo lectura)
```
alocare_still_eligible=0
alocare_excluded=2
qa_eligible=3
kiosk_create_has_eligible_guard=t
qr_create_has_eligible_guard=t
```

Script: `node scripts/staging-eligibility-regression-check.mjs`

Canales cubiertos por guardas servidor:
- QR `ff_public_catalog_create_request_v1` (eligible)
- Kiosko `ff_kiosk_create_order_v1` (mig. 143)
- Reorder / carrito anterior: `not_eligible` en RPC 133 + chequeo app
- Listados kiosko/QR/asistente: eligible en search/list

### QA manual esperado
| Caso | Esperado |
|---|---|
| ALOCARE por id / carrito viejo / endpoint | `product_not_requestable` / no añadible |
| QA-AUR-* permitidas | Siguen solicitables |
| Catálogo interno farmacia | Sigue listando Rx |

## Pruebas automatizadas

```bash
npm run test:public-catalog-eligibility
npm run test:kiosk-create-order-143
npm run test:customer-orders-scope-144
npm run test:master-catalog
npm run test:public-catalog-request
node --experimental-strip-types --test lib/kiosk/public-id.test.ts
node scripts/staging-eligibility-regression-check.mjs
```

## Despliegue

- Migración **144** aplicada en STAGING.
- Commit: `f0ef8ad`
- Deploy: `dpl_9pnkdGj8XqTEmbwY9eenP2C95fJ3` (READY)
- Preview: https://farmafacil-staging-mfd4kg85x-pilars-projects-4b376277.vercel.app
- Alias: https://farmafacil-staging.vercel.app
- Producción: **sin cambios**.
