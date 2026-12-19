# Informe P1 — Ciclo comercial y administrativo (STAGING)

**Fecha:** 2026-12-09  
**Entorno:** solo STAGING (`dazfdcj…` / `farmafacil-staging`)  
**Alcance:** Facturación y cobros, emisor unificado, autofill contrato, facturación SaaS simulada, reorden de pestañas.

## Migraciones aplicadas (STAGING)

| # | Archivo | Contenido |
|---|---------|-----------|
| 135 | `135_pharmacy_billing_profile_v1.sql` | `pharmacy_billing_profiles` + audit; columnas representante emisor; `pharmacy_signer_title` en contratos |
| 136 | `136_commercial_invoice_drafts_v1.sql` | Borradores/simulación facturas SaaS + índice anti-duplicados |

**Permisos reutilizados (sin nuevos keys):**
- Lectura facturación: `platform.pharmacies.read` / `subscriptions.manage` / `commercial_quotes.manage`
- Escritura + revelar IBAN: `subscriptions.manage` / `pharmacies.write`
- Borradores factura: `subscriptions.manage` / `commercial_quotes.manage`
- Auditoría: `subscriptions.manage` / `pharmacies.write` / `audit.read`

## Cambios de aplicación

1. **Pestaña Facturación y cobros** — datos comerciales, fiscal, representante, banco (enmascarado), forma de pago, periodicidad, mandato; historial; solicitud propietario sin aplicar.
2. **Emisor** — campos representante/BIC/serie; fuente única `platform_issuer_profile` para contratos (compose) y snapshots de borradores.
3. **Contrato** — autofill firmante desde billing profile; `pharmacy_signer_title` persistido; firma sigue bloqueada si emisor/farmacia incompletos.
4. **Facturación simulada** — recurring / initial / kiosk_fee desde snapshot aceptado; void + dedupe; sin cobro ni emisión.
5. **Pestañas SA** — orden ciclo de vida: General → Personalización → Comercial y presupuesto → Contrato → Facturación y cobros → Usuarios → Catálogo → QR → Kiosko → Asistente → Clientes → Pedidos → Actividad.

## No tocado (conforme briefing)

- Producción, APK, Maestro, CIMA, Cartera, tarifas/CRM clientes.
- Farmacia Lumea / documentos históricos.
- Alta Aurelia (manual por Pilar).
- Firmas definitivas, domiciliación SEPA, cargos reales.
- Alta neutra P0 (`registrada`) intacta.

## Pruebas automáticas

- `invoice-drafts`, `platform-issuer`, `billing-profile`, `build-preview` — OK.
- Suite comercial UI / onboarding / contratos (regresión) — ejecutar en entrega.

## Checklist validación manual (STAGING)

- [ ] Alta neutra P0 sigue sin plan/piloto/cobro.
- [ ] Ficha farmacia: orden de pestañas correcto.
- [ ] Facturación: guardar razón social/NIF/rep/IBAN; IBAN enmascarado; historial con usuario/fecha.
- [ ] «Registrar solicitud propietario» no altera el perfil hasta Guardar SA.
- [ ] Emisor: incompleto → aviso; borradores contrato OK; firma bloqueada.
- [ ] Presupuesto aceptado → contrato autocompleta representante; no activa servicios.
- [ ] Simular cuota / inicial / kiosk → borrador marcado BORRADOR; re-simular no duplica vivos.
- [ ] Lumea sin cambios en documentos previos.
- [ ] Multifarmacia: perfil A no visible/editable desde B.
- [ ] PDF contrato borrador y PDF presupuesto comerciales intactos.

## Incidencias / pendientes

- PDF HTML dedicado de factura borrador (vista lista + watermark en UI; PDF corporativo factura aplazado).
- Portal propietario para auto-solicitud (hoy registro vía SA).
- Emisión fiscal / SEPA / series reales — fuera de P1.
