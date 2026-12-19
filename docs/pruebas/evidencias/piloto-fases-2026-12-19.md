# Evidencia técnica — Gestionar piloto por fases

Fecha: 2026-12-19  
Estado: pendiente de validación de usuario en staging. No publicado en producción.

## Comprobación de datos (solo lectura)

Producción, Farmacia Integral:

- Piloto `active`, plan `ai_personalized`, modalidad `app_kiosk`.
- Suscripción `trialing` (prueba), no de pago.
- Kiosko en `trial`.
- Dispositivo FARMACIA INTEGRAL vinculado.
- Ningún KSK asociado. KSK-0001 sigue en almacén.

La lectura de preparación posterior a la activación marca como no cumplidos el estado de la farmacia (`active`), el piloto (`active`) y la suscripción corriente, porque esa suscripción de prueba cuenta como `trialing`. Son consecuencia de la activación. No se ha modificado ningún dato.

## Pruebas técnicas

`node --experimental-strip-types --test lib/commercial/pilot-phase.test.ts lib/commercial/pilot-guide.test.ts lib/commercial/readiness-presentation.test.ts`

11 pruebas correctas.

## Validación visual

Pendiente en staging. Producción no se ha desplegado.
