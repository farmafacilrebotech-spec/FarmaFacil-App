# Informe — COM-11 / ALT-11 logo PDF embebido

**Fecha:** 2026-12-16 · STAGING  
**Alcance:** solo recurso del logo en el PDF comercial. Diseño/IVA/1 página ya OK.

## Causa

El PDF usaba `loadCommercialQuoteLogoDataUri()` con `fs` sobre `public/images/logos/…`. En Vercel ese fichero no está en el lambda → fallback a `/images/logos/farmafacil-mark.png`, que Chromium no puede resolver en generación PDF → imagen rota.

## Fix

- Embebido `public/images/logos/farmafacil-mark.png` → `lib/commercial/quote-logo-embedded.ts` (data URI PNG).
- `renderCommercialQuoteHtml` prioriza el data URI; **no** usa URL pública relativa.
- ALT-10 (restricción destinatarios) sin cambios.

## Prueba

Descargar de nuevo FF-PRE-20261216-ML7G (o regenerar) en STAGING y comprobar el isotipo en la cabecera.
