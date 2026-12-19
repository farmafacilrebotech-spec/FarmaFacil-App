# Informe — CON-05 avisos globales cliente + diagnósticos B/C

**Fecha:** 2026-12-16  
**Entorno:** solo STAGING. Producción intacta.  
**CON-06:** aceptada manualmente (sin cambios).

## A. Notificaciones globales (corregido)

### Problema
El cliente solo oía el aviso dentro del hilo (unlock de audio solo en `openThread`). Fuera de Mis consultas el banner intentaba sonar sin AudioContext desbloqueado.

### Solución
- `CustomerIncomingAlertsHost` en cabecera de todas las pantallas `/e/[publicId]` (vía `CustomerAppShell`).
- Polling centralizado consultas + pedidos `ready`.
- Banner discreto sin texto clínico ni productos; enlace a `?consult=` o detalle de pedido.
- Sonido una vez por `eventKey` (persistido); priming sin sonar antiguos.
- Preferencia Avisos on/off + «Probar sonido»; unlock global al primer gesto.
- Listado de consultas ya no emite chime propio (evita duplicados).

### Web Push (diagnóstico aparte)
Ver `DIAGNOSTICO_WEB_PUSH_PWA_CLIENTE_STAGING_2026-12-16.md`: PWA sin push; no hay avisos con app cerrada / pantalla bloqueada.

## B. Caducidad
Ver `DIAGNOSTICO_CADUCIDAD_CONSULTAS_STAGING_2026-12-16.md`.  
Portal: **7 días desde creación**; C-0004 coherente. Política **no** cambiada.

## C. Asistente IA Aurelia
Ver `DIAGNOSTICO_ASISTENTE_IA_AURELIA_PILOTO_STAGING_2026-12-16.md`.  
DB: `mode=demo`, trial, cupo 50, ends 2027-01-14. Sin activar credenciales ni cobros.
