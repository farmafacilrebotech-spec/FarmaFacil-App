# Propuesta migración 134 — Alta farmacia registrada (sin contratación)

**Estado:** propuesta · **aplicar solo en STAGING tras OK**  
**Entorno:** `dazfdcjscnpfvhcyjddt` · no producción

## Objetivo

Permitir alta administrativa de farmacia **sin** piloto, plan comercial, suscripción, plaza, facturas ni entitlements operativos.

## Dependencias

- `006_pharmacies` (plan_id nullable)
- `007` modules / plan_modules / entitlements
- `091_create_pharmacy_no_auto_trial_v1` (alta limpia con plan; se conserva)
- Gates `ff_pharmacy_is_operable` (028+) — sin suscripción → no operable

## Contenido previsto

1. Plan técnico `registered` («Sin plan contratado»), activo, **sin** `plan_modules`.
2. RPC `ff_create_pharmacy_registered_v1(...)`:
   - Inserta farmacia `status=pending_setup`, `plan_id` → `registered`
   - Branding + settings mínimos
   - **Sin** entitlements, trial, subscription, catálogo maestro ni entrypoint público
   - Audit `pharmacy.create.registered_v1`
3. Guard `app.ff_environment ≠ production` (mismo patrón que 133)

## Impacto

| Área | Efecto |
|------|--------|
| Alta SA | Nueva modalidad «Registrada» |
| Tenant / público | Sigue bloqueado (`no_valid_subscription`) |
| Farmacias históricas | Sin cambio |
| Piloto / assign plan | Intactos |

## Rollback

```sql
-- Solo STAGING, tras vaciar farmacias de prueba creadas con esta RPC si hace falta
DROP FUNCTION IF EXISTS public.ff_create_pharmacy_registered_v1(...);
-- Opcional: DELETE FROM plans WHERE key = 'registered' AND NOT EXISTS (SELECT 1 FROM pharmacies WHERE plan_id = plans.id);
```

## No incluye (P1+)

Datos fiscales/bancarios farmacia, share CRM, motor de facturas fiscales, cambios de emisor en contratos.
