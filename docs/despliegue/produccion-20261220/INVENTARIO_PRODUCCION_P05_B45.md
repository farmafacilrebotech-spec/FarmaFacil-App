# Inventario producción — P05 y B45

Fecha: 20/12/2026

## Qué había antes

- P05: `STAFF` tenía `orders.view` y no `orders.manage`. El panel mostraba el aviso de falta de `orders.manage`. Pedido `#0011` de Farmacia Integral seguía en `pending_payment` / `unpaid`.
- B45: no existía implementación de «Me encargo» en Git, ramas locales, producción ni STAGING. `pharmacy_orders` no tenía columnas de asignación.

## Qué se publicó

- Migración `158_staff_orders_manage_and_assignment_v1.sql`
- Migración `159_hide_order_assignment_from_customers_v1.sql`
- `STAFF` recibe `orders.manage`. Siguen denegados catálogo/precios, stock, usuarios, kioskos y configuración.
- Asignación exclusiva, relevo, reasignación supervisada e historial interno.
- El cliente autenticado no puede leer `assigned_to`, `assigned_at` ni `assigned_by`.

## Versiones

- Producción anterior a P05/B45: `dpl_EkQ5` / `dpl_EkQ5wBMfXgx1ip7EjmPLn1XT4pTi`
- Producción P05/B45: `dpl_BqVT` / `dpl_BqVTNRThgwc8MtUEAZABUHxH4n6i`
- Producción vigente: `dpl_HdBd` / `dpl_HdBdRr4cwwTj83diSb2wTnTSzfkv`
- STAGING anterior a P05/B45: `dpl_6GtT` / `dpl_6GtTY4bVVEJdds8FXFXi9QVc6aEP`
- STAGING P05/B45: `dpl_4gF3` / `dpl_4gF3HfnVH1B5VZ6Fay2TL6bAEdtU`, después `dpl_98rv` conservó la corrección y Cartera
- STAGING vigente: `dpl_9uRx` / `dpl_9uRxqXf4Csparuz5b5A5KWhtJtSF`
- Recuperación de código de producción: reasignar el alias a `dpl_BqVTNRThgwc8MtUEAZABUHxH4n6i` (antes del aislamiento 159) o a `dpl_EkQ5wBMfXgx1ip7EjmPLn1XT4pTi` (antes de P05/B45)
- Recuperación de permisos: restaurar el volcado previo de `role_permissions` (STAFF sin `orders.manage`)
- Recuperación de 159: `GRANT SELECT ON TABLE public.pharmacy_orders TO authenticated;`

## Conservado

- B55 teclado kiosko, B56 micrófono de kiosko apagado, corrección del asistente.
- Cartera y Maestro CIMA fuera de producción. Cartera sigue en STAGING.
- Kiosko físico `FARMACIA INTEGRAL` permanece vinculado.
- Pedido real `#0011` no se modificó en esta verificación. Tras la publicación, el Empleado se encargó y el Farmacéutico reasignó; el pedido sigue en `pending_payment` / `unpaid`.
