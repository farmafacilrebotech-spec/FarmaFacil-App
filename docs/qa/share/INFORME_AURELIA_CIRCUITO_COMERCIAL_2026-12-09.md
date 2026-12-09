# Informe QA — Circuito comercial Aurelia (STAGING)

**Fecha:** 2026-12-09  
**Entorno:** solo STAGING (`dazfdcjscnpfvhcyjddt` / `farmafacil-staging`)  
**Farmacias de control:** Farmacia Aurelia y Farmacia Lumea (intactas)  
**Migración aplicada en STAGING:** `138_commercial_quote_draft_edit_v1.sql`  
**Sin despliegue a producción. Sin APK / Maestro / CIMA / Cartera / tarifas / CRM.**

## Hallazgo «Maria»

En `FF-PRE-20261209-UZUM` el snapshot guarda `contactName = Maria`.  
El perfil de Facturación de Aurelia tiene `representative_name = Elena Navarro Soler` y `admin_contact_name` es una dirección residual.  
**Causa:** valor introducido al crear el presupuesto (manual o autocompletado del navegador), no el titular.  
**Corrección:** el simulador sugiere el representante de Facturación, limpia al cambiar de farmacia, usa `autocomplete=off`, y no usa `admin_contact_name`. Editar el borrador UZUM actualiza el contacto conservando la referencia.

## Regresión económica (sin cambiar tarifas)

Caso Aurelia IA + Lanzamiento 2027 + mensual + 1 kiosko + instalación:

| Concepto | Esperado | Calculado |
|----------|----------|-----------|
| Pago inicial con IVA | 1.548,80 € | 154880 céntimos |
| Cuota mensual con IVA | 179,08 € | 17908 céntimos |
| Total año 1 con IVA | 3.697,76 € | 369776 céntimos |
| Alta app | 190 € | 19000 |
| Personalización | 1.090 € | 109000 |
| SaaS mensual | 99 € | 9900 |
| Kiosko mensual | 49 € | 4900 |

## Entregables funcionales

1. Ficha titular + invitar/vincular `PHARMACY_OWNER` (sin activar piloto/servicios).  
2. Botones «+ Nuevo presupuesto» (listado + ficha comercial) → simulador.  
3. Selector de farmacias con búsqueda (nombre/titular/NIF/localidad); límite 2000; prospecto sin farmacia.  
4. Autocompletado turquesa desde General + Facturación; forma de pago independiente.  
5. Edición de borrador (mig 138), revisión de enviados, duplicar, anular, eliminar borrador sin dependencias.  
6. Panel de coherencia plan activo / presupuestado / promo / sugerido.  
7. Emails: allowlist + alias Gmail `+`; prefijo `[PRUEBA STAGING]`; simulado vs entregado vs fallido.  
8. PDF: logo data-URI multi-ruta; fiscal destinatario/emisor; forma de pago y periodicidad; banner STAGING.

## Envío real controlado

Requiere acción explícita del operador y env vars STAGING:

- `FF_CORPORATE_EMAIL_SEND_ENABLED=1`
- `FF_CORPORATE_EMAIL_DRY_RUN=0`
- `FF_ALLOW_STAGING_LIVE_EMAIL=1`
- `FF_CORPORATE_EMAIL_TEST_RECIPIENTS` incluye `pilar.reyesbononat@gmail.com` (acepta `+aurelia-qa`)
- Destinatario Aurelia: `pilar.reyesbononat+aurelia-qa@gmail.com`

Bloqueados: firmas definitivas, emisión fiscal, domiciliaciones/cobros reales.
