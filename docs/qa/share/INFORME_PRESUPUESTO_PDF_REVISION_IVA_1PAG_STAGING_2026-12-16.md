# Informe — Revisión PDF presupuesto (IVA incluido / 1 página)

**Fecha:** 2026-12-16  
**Entorno:** solo STAGING. Sin producción. Sin cambio de tarifas ni fórmulas.

## Cambios

- Dos héroes: implantación única y cuota según cobro real (anual + kiosko mensual separado).
- Solo importes **con IVA**; una nota aclaratoria; desglose neto/IVA en SuperAdmin.
- Sin filas duplicadas neto/IVA/total ni totales anualizados en cobro mensual.
- Evolución **cuota mensual** 2027 / 2028 / 2029+ + nota tarifa vigente.
- Ahorro promocional **una sola vez** (periodo 2027–2029 · base tarifa normal software).
- Logo: data URI PNG válido (`object-fit: contain`; se omiten ficheros &lt; 1 KB).
- Documento condensado a **1 página A4** (caso denso ≤ 2).

## Diagnóstico bloque 2

Ver `DIAGNOSTICO_COMPROMISO_FACTURACION_PAGO_STAGING_2026-12-16.md` (sin implementar).

## Despliegue

- Alias: https://farmafacil-staging.vercel.app  
- Producción: intacta.
