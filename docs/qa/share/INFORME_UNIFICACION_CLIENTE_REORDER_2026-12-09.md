# INFORME — Unificación experiencia cliente + compra recurrente (09/12/2026)

**Entorno:** solo STAGING (`dazfdcjscnpfvhcyjddt` / `farmafacil-staging`)  
**Base:** tip consolidado `9f6889b` + mig **132**  
**Producción / APK / CIMA / Cartera / tarifas / PDF cliente:** no modificados

## Alcance

1. **Chrome común** (`CustomerAppShell` + nav inferior): cabecera `#0B0B0B` / `#1ABBB3` / `#C5CCD3`, farmacia seleccionada, saludo compuesto / «¡Hola!», avatar, campana, ajustes; barra Catálogo · Farmacias · Cuenta con safe-area.
2. Aplicado a catálogo, carrito (barra elevada sobre nav), cuenta, farmacias, pedidos, detalle, compras, consultas, perfil, direcciones; `/o` y `/q` con cabecera coherente **sin** nav de autenticación.
3. **Mis compras** rediseñado: ilustración, marca (sin «0» vacío), farmacia, fecha, nº pedido enlazable, uds. netas, importe histórico, cobro/devolución, «Volver a solicitar», filtros con periodo inicial **Todo**.
4. **Reorder:** RPC `ff_public_catalog_product_for_reorder_v1` (mig **133**) + action servidor + carrito `sessionStorage` existente; +1 ud.; toast + enlace; sin pedido/cobro/precio histórico; conflicto entre farmacias; bloqueo medicamentos.

## Migración

| # | Contenido |
|---|-----------|
| **133** | `ff_list_my_customer_purchases_v1` + `pharmacyPublicId`/categoría; `ff_public_catalog_product_for_reorder_v1` (entrypoint `pharmacy_home`) |

## Tests automatizados

- `lib/customer/account-hub.test.ts` — saludo compuesto, «¡Hola!», iniciales
- `lib/customer/reorder.test.ts` — conflicto carrito + mensajes

## Checklist aceptación (STAGING)

1. Saludo nombre real / compuesto / sin nombre → «¡Hola!»
2. Cabecera + nav inferior en pantallas cliente
3. Logo/contexto al cambiar de farmacia
4. Pedidos antiguos y nuevos
5. Compra histórica → carrito → revisar → solicitar
6. Varios productos misma farmacia
7. Producto retirado / no elegible
8. Otra farmacia con carrito activo → mensaje
9. Devoluciones parciales/totales en historial
10. Aislamiento cuentas
11. Notificaciones / estados sin regresión
12. iPhone / Android / escritorio / PWA

## Deploy

| Campo | Valor |
|-------|-------|
| Commits | `4ca1894` · `9237ba1` · `4861493`/`de94de2` (cabecera sticky) |
| Deploy | `dpl_9JwjpDLmceEpzXFsMPJzQHskDfGc` READY · preview → alias |
| Alias | https://farmafacil-staging.vercel.app |
| Inspector | https://vercel.com/pilars-projects-4b376277/farmafacil-staging/9JwjpDLmceEpzXFsMPJzQHskDfGc |
| Mig | **133** aplicada en STAGING (`dazfdcj…`) |
| Capturas | unificado + `cliente-sticky-*-scrolled-*.png` (cabecera fija al scroll) |

### Cabecera sticky (ajuste visual)

- `CustomerAppShell`: `position: sticky` compacta, `top: var(--ff-staging-offset)`.
- Banner STAGING mide altura (`StagingStickyOffset`) + safe-area.
- Layout `/e`: `overflow-x-clip` (no `hidden`) para no romper sticky.
- Validado scrolled: cuenta / catálogo / compras (móvil) + catálogo desktop.

## Tests ejecutados

- Unit saludo/reorder: **4 PASS**
- Typecheck post-fix: OK
- Smoke visual STAGING (Playwright Chrome): cuenta / catálogo / compras móvil+desktop
