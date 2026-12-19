# Propuesta migración 137 — Colegiado titular y código oficial de farmacia

**Estado:** aplicada en STAGING (2026-12-09)  
**Dependencias:** `pharmacies`, RPC alta `ff_create_pharmacy_registered_v1` (134) y `ff_create_pharmacy_commercial_prep_v1`

## Inventario previo

No existen columnas ni campos de app para:
- número de colegiado del farmacéutico titular
- código oficial identificativo de la oficina de farmacia

No confundir con: `pharmacies.id`, `publicId` / entrypoints, códigos de emparejamiento kiosko, QR.

## Contenido

1. `pharmacies.titular_colegiado text` (opcional)
2. `pharmacies.official_pharmacy_code text` (opcional)
3. Sin reescritura de RPC de alta (evita regresiones en prep piloto). El alta/edición SA escribe vía `UPDATE` con `platform.pharmacies.write`.
4. Sin cambios en gates de piloto, contratación ni entitlements.

## Impacto

- No altera Lumea ni documentos ya firmados (snapshots de contrato conservan lo que tenían).
- No condiciona alta registrada ni activación.

## Rollback

```sql
-- Tras recrear RPC sin los params (opcional) o dejar params huérfanos:
ALTER TABLE public.pharmacies
  DROP COLUMN IF EXISTS titular_colegiado,
  DROP COLUMN IF EXISTS official_pharmacy_code;
```
