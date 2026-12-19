# INFORME — Ciclo comercial: diagnóstico + P0 alta neutra (09/12/2026)

**Entorno:** solo STAGING · Farmacia Lumea conservada  
**Producción / APK / CIMA / Maestro / Cartera / tarifas:** no tocados

## 1. Diagnóstico de causas (Lumea / alta actual)

| Hallazgo | Causa |
|----------|--------|
| Alta solo permite Piloto y aparece Starter | UI llama siempre `ff_create_pharmacy_commercial_prep_v1`, que ancla plan kernel `starter` + trial `ready` |
| Starter/Business/Enterprise visibles | Etiquetas legacy del kernel; no son SKUs comerciales G/P/IA |
| Representante vacío al preparar contrato | Contrato toma firmante de UI manual; farmacia no guarda representante/NIF/cargo; emisor de contratos usa `STATUS.json`/env, no `platform_issuer_profile` |
| Sin facturación SaaS | Solo registro de implantaciones (`pharmacy_implantation_payments`); no hay series/facturas fiscales |
| Servicios bloqueados sin suscripción | Ya existe `ff_pharmacy_is_operable` + layout tenant; alta limpia `ff_create_pharmacy_v1` (091) existía **sin UI** |

## 2. Inventario reutilizado

- Alta limpia / prep / assign: `091`, `051`, `083`/`093`/`095`
- Emisor SA: `/configuracion/emisor` → `platform_issuer_profile` (103/104)
- Presupuestos/contratos: `/presupuestos`, `/contratos`, `composeContractPreviewFromQuote`
- Gates: `resolvePharmacyCommercialAccess`, RLS operable
- Ficha SA: tabs en `pharmacy-detail-client.tsx` (Contrato agrupa comercial hoy)

## 3. P0 implementado en STAGING

### Migración **134** (aplicada en STAGING)

- Plan técnico `registered` («Sin plan contratado»), sin módulos.
- RPC `ff_create_pharmacy_registered_v1`: farmacia `pending_setup`, branding/settings, **sin** entitlements/trial/subscription/catálogo/entrypoint.
- Propuesta/rollback: `docs/migrations/134_PROPOSAL_pharmacy_registered_alta_v1.md`

### App

- Modalidad **Registrada (sin contratación)** creatable en `/farmacias/nueva` (por defecto).
- Piloto sigue disponible (prep sin reloj).
- UI: plan «Ninguno»; estado «Registrada / Pendiente de configuración»; sin Starter/Business/Enterprise en alta.
- Tenant/público: sigue `blocked` sin suscripción/piloto activo (servidor + UI).

## 4. Pendiente (P1 / facturación) — no implementado aún

1. Apartado «Facturación y cobros» en ficha + datos fiscales/bancarios farmacia + auditoría de cambios (migración nueva, p. ej. 135+).
2. Autocompletado contrato desde presupuesto + farmacia + emisor unificado (`platform_issuer_profile`).
3. Reorganización tabs ficha SA.
4. Borradores/simulación de facturas (sin emisión real).
5. Tests E2E Lumea + farmacia nueva completa (checklist §12).

## 5. Tests / deploy

- Unit onboarding: **9 PASS**
- Commit: `6a9a59a`
- Deploy: `dpl_Dh8BR2KYdxsUvh5FRTMWffBX4JaD` → https://farmafacil-staging.vercel.app
- Mig **134** aplicada en STAGING

### QA Sheet (actualizar)

| ID | Nota |
|----|------|
| QA-56 | Tarifas/alta: SKUs vigentes; alta ya no fuerza Starter como oferta; plan «Ninguno» en Registrada |
| QA-134 | Alta registrada / sin contratación automática |
| QA-141 | Separación piloto vs contratación (prep ≠ activate) |
| QA-148 | Bloqueo servicios sin activación (operable + registered sin entitlements) |

## 6. Checklist manual Pilar (P0)

1. `/farmacias/nueva` → modalidad **Registrada** → crear.
2. Ficha: plan **Ninguno**, estado pendiente configuración, sin piloto.
3. Invitar propietario → primer acceso → **sin** catálogo/pedidos/kiosko operativos.
4. SA puede abrir ficha y editar datos técnicos; no hay facturas ni vencimientos.
5. Crear otra vía **Piloto** (regresión): prep sin reloj; Lumea intacta.
6. No aparecen Starter/Business/Enterprise como oferta de alta.
