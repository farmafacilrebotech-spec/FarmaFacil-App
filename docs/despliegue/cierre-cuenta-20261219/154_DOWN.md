# Reversión de la migración 154

No modifica filas de entitlements, fechas, cupos ni consumo.

## STAGING

1. Restaurar las funciones previas al parche de caducidad desde `backup-staging/pre-154-patch/`.
2. Esas copias corresponden a 154 ya aplicada, antes de impedir el consumo al vencer el piloto personalizado.
3. Si hay que retirar 154 por completo, restaurar las definiciones anteriores a 154. En producción esas definiciones están en `backup-produccion/`.
4. `DROP FUNCTION IF EXISTS public.ff_assistant_personalized_trial_exhausted_v1(uuid, text, jsonb);`
5. `ff_assistant_effective_mode_v1` puede permanecer o eliminarse si ninguna función la usa.

## PRODUCCIÓN

No aplicar 154 hasta autorización final. Si se aplicara y hubiera que revertir:

1. Restaurar `backup-produccion/ff_customer_assistant_runtime_status_v1.sql` y el resto de funciones.
2. No borrar consumo ya registrado.
3. No convertir el piloto en contratación.
