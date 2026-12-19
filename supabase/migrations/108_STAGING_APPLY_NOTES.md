# 108 — Public order returns on access token (STAGING)

## Qué aplica

REPLACE de `ff_get_order_by_access_token_v1` para exponer en `/o/{token}`:

- `returned_quantity` por línea
- resumen `returns` (`has_returns`, `returned_amount`, `kind` si aplica)

Sin motivos, actores ni auditoría. No toca `total_amount` ni tokens.

## Aplicar solo en staging (`dazfdcj`)

```bash
# desde el worktree, con SUPABASE_DB_URL de staging
psql "$SUPABASE_DB_URL" -v ON_ERROR_STOP=1 \
  -f supabase/migrations/108_public_order_returns_on_access_token_v1.sql
```

## Verificación rápida

```sql
SELECT
  (ff_get_order_by_access_token_v1('<token>') -> 'order' -> 'returns') AS returns,
  (ff_get_order_by_access_token_v1('<token>') -> 'order' -> 'items' -> 0 -> 'returned_quantity') AS rq;
```
