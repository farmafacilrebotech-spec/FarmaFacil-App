# Inventario producción — P05 y B45

Fecha: 20/12/2026

## Qué había antes

- P05: `STAFF` tenía `orders.view` y no `orders.manage`. El panel mostraba el aviso de falta de `orders.manage`. Pedido `#0011` de Farmacia Integral seguía en `pending_payment` / `unpaid`.
- B45: no existía implementación de «Me encargo» en Git, ramas locales, producción ni STAGING. `pharmacy_orders` no tenía columnas de asignación.

## Qué se publicó

- Migración `158_staff_orders_manage_and_assignment_v1.sql`
- `STAFF` recibe `orders.manage`. Siguen denegados catálogo/precios, stock, usuarios, kioskos y configuración.
- Asignación exclusiva, relevo, reasignación supervisada e historial interno.

## Versiones

- Producción anterior: `dpl_EkQ5` / `dpl_EkQ5wBMfXgx1ip7EjmPLn1XT4pTi`
- STAGING anterior: `dpl_6GtT` / `dpl_6GtTY4bVVEJdds8FXFXi9QVc6aEP`
- Recuperación de código: reasignar el alias de producción a `dpl_EkQ5wBMfXgx1ip7EjmPLn1XT4pTi`
- Recuperación de permisos: restaurar el volcado previo de `role_permissions` (STAFF sin `orders.manage`)

## Conservado

- B55 teclado kiosko, B56 micrófono de kiosko apagado, corrección del asistente.
- Cartera y Maestro CIMA fuera de producción.
- Pedido real `#0011` no se modificó durante la verificación.
