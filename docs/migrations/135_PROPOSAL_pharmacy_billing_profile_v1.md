# Propuesta migración 135 — Perfil fiscal/bancario de farmacia

**Estado:** aplicada en STAGING (2026-12-09)  
**Dependencias:** `006_pharmacies`, permisos `platform.pharmacies.*` / `platform.subscriptions.manage`, patrón audit 103

## Contenido

1. `pharmacy_billing_profiles` (1:1 con farmacia): razón social facturación, NIF, domicilios, contacto admin/facturación, representante (nombre/NIF/cargo), banco (titular/IBAN/BIC), forma de pago, periodicidad, estado domiciliación, flags «coincide con establecimiento».
2. `pharmacy_billing_profile_audit` (before/after jsonb, changed_by, reason, effective_at).
3. Permisos: reutilizar `platform.subscriptions.manage` para escritura sensible + `platform.pharmacies.read` para lectura enmascarada (mismo patrón emisor 104). Sin nuevo key obligatorio en P1.
4. RPC/helpers opcionales: upsert + list audit (SECURITY INVOKER + permission check).
5. Columna `pharmacy_signer_title` en `commercial_contracts` si falta.

## Impacto

- No altera Lumea ni documentos existentes (filas nuevas vacías).
- No activa cobros ni SEPA.

## Rollback

```sql
DROP TABLE IF EXISTS public.pharmacy_billing_profile_audit;
DROP TABLE IF EXISTS public.pharmacy_billing_profiles;
-- ALTER TABLE commercial_contracts DROP COLUMN IF EXISTS pharmacy_signer_title;
```
