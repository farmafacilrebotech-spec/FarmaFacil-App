# INFORME — Historial de pedidos y Mis compras (09/12/2026)

**Entorno:** STAGING · región **dub1** · mig **132** aplicada en `dazfdcjscnpfvhcyjddt`  
**Producción / APK / CIMA / Cartera / tarifas:** no tocados

## Causas raíz

| Área | Causa |
|------|--------|
| Pedidos antiguos no abren | Listado sin `Link`; no había ruta autenticada; solo `/o` con token ~90 días |
| Sin historial de compras | No existía agregación de líneas entregadas/cobradas |

## Correcciones

1. **P0:** tarjetas → `/e/.../cuenta/pedidos/[orderId]`; RPC `ff_get_my_customer_order_v1` por `auth.uid` (sin teléfono ni token); paginación «Ver pedidos anteriores».
2. **P1:** «Mis compras» entre Mis pedidos y Mis consultas; RPC `ff_list_my_customer_purchases_v1` (delivered + paid/waived/refunded; netos; filtros q/farmacia/periodo).
3. Conserva estados/importes históricos; aislamiento solo `customer_profile_id`.

## Tests

- Unit cliente/órdenes/farmacia: **238 PASS**
- Mig 132: guard STAGING + asserts aislamiento

## Deploy / commits

| Campo | Valor |
|-------|-------|
| Commit | `c810d6c` |
| Deploy | `dpl_6LgH2VLtFFY9N8Vd4UNwqK5nuXyR` READY · **dub1** |
| Preview | https://farmafacil-staging-d3z8giu7n-pilars-projects-4b376277.vercel.app |
| Alias | https://farmafacil-staging.vercel.app |
| Mig | **132** aplicada en staging |

## Checklist Pilar

1. Mis pedidos: abrir pedido de noviembre → detalle con productos/precios/pago/devoluciones.
2. Pedido reciente: mismo acceso; poll/sonido previos intactos.
3. Devolución parcial/total: neto visible en detalle y en Mis compras.
4. Cliente multi-farmacia: compras de todas; filtro por farmacia.
5. Cliente sin compras: vacío informativo.
6. Otra cuenta: no ve pedidos ajenos (404).
