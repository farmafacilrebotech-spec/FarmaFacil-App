# 107 — Correctiva price_pending en pedidos finalizados (STAGING)

Migración: `107_price_pending_closed_orders_corrective_v1.sql`  
Proyecto: **`dazfdcjscnpfvhcyjddt`** · Prohibido en producción hasta autorización.

## Auditoría previa (staging, 2026-11-27)

Tras el backfill amplio de 106 había **179** líneas `price_pending`.

| Ámbito | Líneas pending |
|--------|----------------|
| Pedidos operativos abiertos | 177 (correcto mantener) |
| `delivered` / `cancelled` | 2 |
| `paid` / `refunded` / `waived` | 1 (solapa con delivered+refunded) |

Casos cerrados observados:

| Pedido | Source | Status | Payment | Producto |
|--------|--------|--------|---------|----------|
| 0001 | public_qr | delivered | pending_confirmation | Champú infantil (0 €) |
| 0189 | kiosk | delivered | refunded | A-DERMA… (0 €) |

Importes y estados **no** se alteran: solo se limpia la bandera `price_pending` para no tratar el cero histórico como valoración pendiente.

## Aplicar en staging

```bash
node scripts/staging-psql.mjs -f supabase/migrations/107_price_pending_closed_orders_corrective_v1.sql
```

Verificación:

```sql
SELECT count(*) FILTER (WHERE i.price_pending) AS pending_openish,
       count(*) FILTER (
         WHERE i.price_pending
           AND (o.status IN ('delivered','cancelled')
                OR o.payment_status IN ('paid','refunded','waived'))
       ) AS pending_closed_should_be_0
FROM pharmacy_order_items i
JOIN pharmacy_orders o ON o.id = i.order_id;
```

## Estrategia producción (cuando se autorice)

1. **No aplicar 106 sola con el backfill original amplio** si el fichero en repo ya está corregido (backfill solo abiertos): aplicar **106 (repo actual) + 107** en el mismo cambio autorizado.
2. Si en algún entorno se aplicó el 106 antiguo (backfill total): **obligatorio 107** antes de usar gates/UI de valoración en prod.
3. 107 es idempotente y **no** toca `unit_price` / totales / status / payment.
4. Pedidos abiertos con PVP 0 siguen `price_pending=true` (comportamiento deseado).
5. Catálogo maestro: fuera de alcance.

## Rollback

No hay DOWN automático. Si hiciera falta reabrir pendientes en cerrados (no recomendado):

```sql
-- NO ejecutar salvo análisis caso a caso
UPDATE pharmacy_order_items i
SET price_pending = true
FROM pharmacy_orders o
WHERE … -- filtrar por order_id concretos
```
