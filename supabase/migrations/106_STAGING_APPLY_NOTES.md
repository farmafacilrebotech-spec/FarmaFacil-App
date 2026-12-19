# 106 — Notas de aplicación (SOLO STAGING)

Migración: `106_kiosk_order_valuation_modify_returns_v1.sql`
Proyecto staging: **`dazfdcjscnpfvhcyjddt`**
Estado: **sin aplicar**. Prohibido en producción hasta autorización explícita.

Depende de: 040, 057, 058, 060, 062, 105 (ya aplicadas en staging; 105 verificada).

## Antes de aplicar

1. Confirmar que el project ref activo es `dazfdcjscnpfvhcyjddt` (no producción).
2. Backup / snapshot de staging (la migración hace backfill en `pharmacy_order_items`).
3. Comprobar que existen las dependencias:
   ```sql
   select proname from pg_proc
   where proname in (
     'ff_public_qr_may_enter_preparing_v1',
     'ff_pharmacy_order_payment_transition_allowed',
     'ff_kiosk_create_order_v1',
     'ff_hash_quote_token_v1'
   );
   select column_name from information_schema.columns
   where table_name = 'pharmacy_orders' and column_name = 'quote_legacy_total_only';
   ```
4. Guardar cuántas líneas con precio 0 hay (referencia para el backfill):
   ```sql
   select count(*) filter (where unit_price = 0) as lineas_cero,
          count(*) filter (where unit_price = 0 and availability_status = 'unavailable') as no_disponibles
   from public.pharmacy_order_items;
   ```

## Aplicar

Una sola vez, en el SQL editor de staging o con CLI enlazada a staging:

```bash
supabase link --project-ref dazfdcjscnpfvhcyjddt
supabase db push   # o pegar el contenido de 106_...sql en el SQL editor
```

El backfill (`price_pending = true` donde `unit_price = 0`) solo se ejecuta la
primera vez (se detecta la columna). Re-ejecutar el archivo es seguro y no
vuelve a marcar como pendientes líneas ya confirmadas como gratis.

## Verificación posterior

```sql
-- Columnas y backfill
select count(*) filter (where price_pending) as pendientes,
       count(*) filter (where unit_price = 0 and not price_pending) as gratis_o_no_disp
from public.pharmacy_order_items;

-- Totales históricos intactos: comparar con el snapshot previo
select count(*) from public.pharmacy_orders;

-- Funciones y permisos (authenticated + service_role; sin PUBLIC/anon salvo kiosk create)
select p.proname, p.prosecdef,
       has_function_privilege('anon', p.oid, 'execute') as anon_exec,
       has_function_privilege('authenticated', p.oid, 'execute') as auth_exec
from pg_proc p
where p.proname in (
  'ff_confirm_kiosk_order_line_prices_v1',
  'ff_pharmacy_modify_order_lines_v1',
  'ff_pharmacy_register_order_return_v1',
  'ff_update_pharmacy_order_status_v1',
  'ff_update_pharmacy_order_payment_status_v1',
  'ff_order_pending_price_product_names',
  'ff_kiosk_create_order_v1'
);

-- RLS en tablas de auditoría
select tablename, rowsecurity from pg_tables
where tablename in (
  'pharmacy_order_line_price_events','pharmacy_order_change_events',
  'pharmacy_order_returns','pharmacy_order_return_items'
);
```

## Pruebas funcionales sugeridas (staging, pedido de prueba)

1. Crear pedido kiosko con producto PVP 0 → línea `price_pending = true`, total 0.
2. `ff_update_pharmacy_order_status_v1(... 'preparing')` → `ok`; `'ready'` → `valuation_required` + nombres.
3. `ff_update_pharmacy_order_payment_status_v1(... 'paid')` → `valuation_required`.
4. `ff_confirm_kiosk_order_line_prices_v1` con todas las líneas (una a 0 = gratis) → `ok`, `amount_confirmed_at` informado; repetir → `unchanged: true`.
5. `ff_pharmacy_modify_order_lines_v1` con `p_confirm=false` → `dry_run` sin cambios; con `true` → aplica y `display_number` / token no cambian; vaciar el pedido → `empty_order`.
6. Pagar, luego `ff_pharmacy_register_order_return_v1` parcial → sigue `paid`; devolver el resto → `kind=total`, pago `refunded`; devolver de nuevo → `return_quantity_exceeded` / `already_refunded`.
7. Pedido `public_qr`: flujo de valoración 062 sigue funcionando (líneas con precio > 0 quedan `price_pending=false` por trigger).
8. `ff_get_order_by_access_token_v1(<token>)` (REPLACE de 105, sección 10) → cada `items[]` incluye `price_pending`; la vista pública `/o/{token}` muestra «Gratis» (false + 0 €) vs «Pendiente de valoración» (true). Sin 106 aplicada, la UI cae al fallback `unit_price = 0 → pendiente`.

## Notas

- `payment_status = 'exempt'` no existe en el esquema; las devoluciones usan `waived` como equivalente.
- Las devoluciones NO hacen transferencia bancaria; solo registran y, si es total de un pedido `paid`, pasan el cobro a `refunded`.
- Tablas de auditoría append-only (trigger bloquea UPDATE/DELETE); inserción solo vía RPC SECURITY DEFINER.
- No se toca el catálogo de producción ni código TS de la app.

## Rollback (manual)

Ver bloque `DOWN` al final de la migración. Restaurar los cuerpos previos de
`ff_update_pharmacy_order_status_v1` (062), `ff_update_pharmacy_order_payment_status_v1` (058)
y `ff_kiosk_create_order_v1` (105).
