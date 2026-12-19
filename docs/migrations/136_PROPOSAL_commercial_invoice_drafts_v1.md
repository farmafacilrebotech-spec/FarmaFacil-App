# Propuesta migración 136 — Borradores de factura SaaS (simulación)

**Estado:** aplicada en STAGING (2026-12-09)  
**Dependencias:** 135 (snapshots farmacia), `platform_issuer_profile`, `commercial_quotes`/`commercial_contracts`, `pharmacy_implantation_payments`

## Contenido

1. `commercial_invoice_drafts`: kind (`recurring`|`implantation`|`kiosk`|`initial`|`adjustment`), status (`draft`|`preview`|`simulated`|`void`) — **sin** `issued` fiscal.
2. Snapshots jsonb emisor + farmacia + líneas; importes net/tax/total; periodo; vínculos quote/contract/implantation.
3. `commercial_invoice_draft_audit` opcional o columnas updated_by.
4. RLS: SELECT/WRITE con `platform.subscriptions.manage` OR `platform.commercial_quotes.manage`.
5. Guard anti-producción.

## Impacto

- Solo simulación/borrador PDF marcado DRAFT.
- No series AEAT, no domiciliación, no remesas.

## Rollback

```sql
DROP TABLE IF EXISTS public.commercial_invoice_drafts;
```
