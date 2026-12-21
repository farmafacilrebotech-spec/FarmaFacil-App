# Inventario — activación del piloto IA, 21/12/2026

Incidencia: al pulsar **Iniciar los 15 días** en producción aparecía «Operación no autorizada».

## Causa

`POST /farmacias/c792864b-7a6b-4491-9a6f-596050b0ed44/piloto` llamaba a `ff_commercial_trial_activate_v1`.

Esa RPC es `SECURITY INVOKER` y, al final, ejecutaba el helper interno `ff_sync_pharmacy_assistant_consult_flag_v1`. En producción ese helper solo tiene `EXECUTE` para `postgres`. PostgreSQL devolvía `42501 permission denied for function ff_sync_pharmacy_assistant_consult_flag_v1`.

Las migraciones 158 de P05/B45 y 159 de aislamiento no intervienen. El origen es la 158 de consultas digitales, aplicada en base aunque su archivo no viaje en `dpl_HdBd`.

En STAGING el mismo helper tenía `EXECUTE` para `anon` y `authenticated`, por eso el fallo no se vio allí.

## Estado de la farmacia antes de reintentar

- Farmacia: **Farmacia Margarita Taurá**
- `pharmacy_id`: `c792864b-7a6b-4491-9a6f-596050b0ed44`
- Estado: `pending_setup`
- Trial: `ready`, plan `ai_personalized`
- Reloj de 15 días: no iniciado
- Suscripción: ninguna
- Preparación: lista
- Alta parcial de activación: no. La transacción de los tres intentos se revirtió.

## Corrección publicada

Migración `160_trial_activate_ai_consult_flag_v1.sql`:

- `ff_commercial_trial_activate_v1` sigue siendo `INVOKER`
- SuperAdmin sigue necesitando los cuatro permisos de plataforma
- El flag de consultas se escribe con RLS (`platform.entitlements.manage`)
- El helper interno queda sin `EXECUTE` para `anon`, `authenticated` y `service_role`

Aplicada en STAGING y en producción. El código de aplicación `dpl_HdBd` no cambia: el arreglo es de base de datos.

## Recuperación

Restaurar `backup/ff_commercial_trial_activate_v1.sql`.
No devolver `EXECUTE` del helper a roles de aplicación.
