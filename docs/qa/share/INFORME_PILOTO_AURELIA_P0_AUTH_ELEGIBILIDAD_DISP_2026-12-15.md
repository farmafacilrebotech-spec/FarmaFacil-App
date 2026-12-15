# Informe QA — Piloto Aurelia P0 (auth / elegibilidad / disponibilidad / textos)

**Fecha:** 2026-12-15  
**Farmacia:** Aurelia (piloto, Asistente IA, catálogo propio 1.336 refs)  
**Entorno:** solo STAGING. Sin producción. Sin Maestro/CIMA. Sin reimportación masiva.

## BLOQUE 1 — Registro cliente y correo

### Causas
1. Si `emailRedirectTo` falta o no está en la **Redirect allowlist** de Supabase Auth STAGING, Auth usa **Site URL** (a menudo `localhost`) → enlace en inglés genérico + redirect local.
2. Las plantillas por defecto de Supabase Auth están en inglés; no hay branding FarmaFácil en el correo de confirmación.

### Correcciones
- `registerCustomerAction`: **siempre** fija `emailRedirectTo` a host STAGING (nunca localhost en staging); conserva `/e/{publicId}/cuenta`.
- `resendCustomerConfirmationAction` + botón «Reenviar correo» en el formulario de registro.
- Plantillas ES + marca: `lib/email/customer-auth-templates.ts` (asunto/HTML para pegar en Supabase → Authentication → Email Templates del proyecto **STAGING**).
- Operativo obligatorio en Supabase STAGING (panel):
  - Site URL: `https://farmafacil-staging.vercel.app`
  - Redirect URLs: `https://farmafacil-staging.vercel.app/**` y `https://farmafacil-staging.vercel.app/auth/callback`
  - Plantilla Confirm signup / Reset password = HTML FarmaFácil (castellano)

### QA manual esperado
| Caso | Esperado |
|---|---|
| Alta desde QR Aurelia | Email en castellano; CTA → `farmafacil-staging.vercel.app/auth/callback?next=/e/…/cuenta&app_env=staging` |
| Email ya registrado | Error «Si ya tienes cuenta…»; sin usuario duplicado |
| Reenviar confirmación | Nuevo correo; misma URL staging |
| Forgot-password | Redirect recovery en staging |

## BLOQUE 2 — Elegibilidad catálogo público (ALOCARE)

### Causas
- `ff_public_catalog_name_looks_like_rx_v1` no capturaba **EFG** ni sólidos orales `N mg + COMPRIMIDOS` (solo `mg/g` + forma).
- ALOCARE EFG 1 mg comprimidos: `looks_rx=false` → visible y solicitabile.
- Import no clasifica: `classification_status` null + categoría vacía (1.332 refs).

### Correcciones
- Migración **142** aplicada en STAGING (función Rx + eligible).
- Espejo TS en `public-catalog-eligibility.ts`.
- Migración **143**: `ff_kiosk_create_order_v1` rechaza no elegibles / `unavailable` / fuera de `catalog_mode` (agujero detectado: el listado ocultaba Rx pero el pedido kiosko no revalidaba).
- Defensa app kiosko: `lib/kiosk/catalog.ts` filtra con `isProductExcludedFromPublicCatalog`.
- Catálogo interno intacto; solo deja de salir en QR/kiosko/asistente/create_request vía eligible.
- Informe: `docs/qa/share/AURELIA_REFS_EXCLUIDAS_CATALOGO_PUBLICO_2026-12-15.csv` (**127** refs; incluye ALOCARE EFG).

### QA manual esperado
| Caso | Esperado |
|---|---|
| Buscar ALOCARE en catálogo cliente | No aparece / no añadible |
| Solicitud forzada por id | `product_not_requestable` en servidor |
| Panel farmacia catálogo | Sigue listando las refs |

## BLOQUE 3 — Disponibilidad QA-AUR + histórico

### Estado tras corrección puntual
| SKU | stock | availability_status | Etiqueta cliente |
|---|---|---|---|
| QA-AUR-001 | 3 | available | En stock |
| QA-AUR-002 | 0 | on_request | Disponible bajo pedido |
| QA-AUR-003 | 0 | **confirm_with_pharmacy** | Consultar disponibilidad |

### Causas
- QA-AUR-003 quedó en `on_request` tras un import con stock 0 informado (o sync); «stock omitido» debe ser `confirm_with_pharmacy` aunque BD guarde `stock=0` (NOT NULL).
- Histórico: **1.329** productos `stock=0` + `available` + sin edición posterior (candidatos preview). El tope «1.000» vs 1.333 es el paging de identidades/listados, no el total de candidatos.

### Acciones
- Corrección **solo** QA-AUR-003 (fixture QA).
- **No** se ha ejecutado corrección masiva. Vista previa existente: «Ver candidatos» en diálogo import / `previewStockUnknownCorrectionAction`.
- Candidatos preview esperados ≈ **1.329** (autorizar apply aparte).

## BLOQUE 4 — Textos e imágenes

### Encoding
- Causa: `file.text()` fuerza UTF-8 → Mac Roman/Latin-1 → `N�5`.
- Fix: `decodeCsvBuffer` (UTF-8 / windows-1252 / mac-roman) en `parseSpreadsheetFile`.
- Persistidos: **52** nombres con `�` en Aurelia (no se reescriben en masa; nuevas importaciones ya decodifican bien). Reimport selectivo futuro bajo autorización.

### Imágenes
- Causa: regla `cuidado-infantil` con needle `infantil` → jarabe infantil = pañal/biberón.
- Fix: needles infantiles más específicos; `jarabe`/`gotas orales` → botella; formas farmacéuticas bloquean icono infantil.

## Pruebas automáticas

```bash
npm run test:public-catalog-eligibility
npm run test:master-catalog          # incluye illustration
npm run test:product-import          # incluye csv-encoding
npm run test:customer-auth-templates
npm run test:invite-auth
npm run test:stock-policy
```

## Despliegue

- URL: https://farmafacil-staging.vercel.app  
- Deploy: `dpl_FwHbpo5Ze5Z9PXoi3BAyWxbitdAz`  
- Preview: https://farmafacil-staging-m68xncpd4-pilars-projects-4b376277.vercel.app  
- Commit: `687e052`  
- Migración: **142** (STAGING aplicada)  
- Confirm import / corrección masiva stock: **no**  
- Producción / Maestro/CIMA: **no**  
- Pendiente operativo: pegar plantillas Auth ES en panel Supabase STAGING (`OPS_SUPABASE_AUTH_TEMPLATES_STAGING_2026-12-15.md`)  

