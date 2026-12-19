# Informe — Rediseño PDF presupuesto comercial (STAGING)

**Fecha:** 2026-12-15  
**Entorno:** solo STAGING. Sin producción. Sin cambio de tarifas, fórmulas, descuentos, impuestos, contratos ni presupuestos históricos.

## Objetivo

Facilitar la comprensión comercial del PDF: importes clave, IVA claro, ahorro Lanzamiento 2027 y evolución de cuota (no previsión económica anual).

## Cambios de presentación

| Antes | Ahora |
|---|---|
| Héroes con implantación «con impuestos» y cuota a veces anualizada | Dos héroes: **pago único de implantación** y **cuota según periodicidad real**, cada uno con sin IVA / IVA / con IVA |
| Tabla «Previsión por año natural» (totales anuales, pagos iniciales, IVA año) | Tabla **cuota mensual + descuentos** 2027 / 2028 / 2029+ |
| Ahorro poco visible | Bloque destacado **Ahorro oferta Lanzamiento 2027** (software vs tarifa normal) |
| Condiciones futuras genéricas | Nota explícita: **desde 2029 tarifa vigente** + nota contractual de revisión |

La previsión económica anual completa permanece en el **simulador SuperAdmin**.

## Periodicidad

- Mensual: héroe = cuota mensual (software ± kiosko).
- Anual sin kiosko: héroe = cuota anual de software.
- Anual con kiosko: héroe = software anual + bloque extra de **kiosko mensual** (cobro real).

## Alcance técnico

- Plantilla: `docs/commercial/templates/FarmaFacil_plantilla_presupuesto.html`
- Fuente runtime: `lib/commercial/quote-template-source.ts` (sync)
- Mapper: `lib/commercial/quote-template-html.ts` (solo presentación; importes del snapshot + `buildCommercialYearProjection`)
- Tests: `quote-template-html.test.ts`, `quote-pdf.test.ts`

## Validación

```bash
npm run test:commercial-quotes   # HTML + document; PDF con Chromium disponible
```

Casos cubiertos: mensual/anual × con/sin kiosko; launch vs tarifa normal; 2 páginas A4.

## Despliegue

- Commit: `7fdc959`
- Deploy: `dpl_DjaHn7tvbRf5Ssz4Vbtz3cLBgzY9` (READY)
- Preview: https://farmafacil-staging-2j318p96u-pilars-projects-4b376277.vercel.app
- Alias: https://farmafacil-staging.vercel.app
- Producción: **sin cambios**.
