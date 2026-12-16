# Diagnóstico — Web Push / PWA cliente (consultas y pedidos listos)

**Fecha:** 2026-12-16  
**Entorno:** STAGING. Solo diagnóstico. Sin activar push ni credenciales.

## Qué existe hoy

| Capacidad | Estado |
|---|---|
| PWA instalable (`manifest` + `sw-customer.js`) | Sí — precache / actualización |
| Polling en primer plano (consultas + pedidos) | Sí — `useLiveRefresh` / host de avisos |
| Aviso sonoro + banner con app abierta y pestaña visible | Sí (bloque A de esta entrega) |
| Service Worker: evento `push` / `notificationclick` | **No** |
| VAPID / suscripción PushManager / almacenamiento de endpoints | **No** |
| Paquete `web-push` o ruta de envío servidor | **No** |
| Notificación con pantalla bloqueada / app cerrada / segundo plano | **No** |
| WhatsApp / SMS / email automáticos al cliente | **No** (farmacia puede abrir WhatsApp manual para recogida) |

Cuando la pestaña está oculta, el polling se pausa. Al volver, hay refresh al foco; no hay cola push.

## Qué faltaría para avisos tipo WhatsApp

1. **Producto/legal:** permiso de notificación, textos sin datos clínicos ni nombres de productos (solo «Nuevo mensaje de tu farmacia» / «Pedido listo para recoger»).
2. **Cliente:** pedir permiso, `PushManager.subscribe(VAPID)`, asociar suscripción a `customer_id` + `pharmacy_id`.
3. **Backend:** claves VAPID en env STAGING; tabla de suscripciones; envío al evento (réplica farmacéutico / `status=ready`).
4. **SW:** `push` → `showNotification`; `notificationclick` → deep link `/e/.../consultas?consult=` o `/pedidos/[id]`.
5. **Ops:** rotación de claves, baja de suscripción, límites anti-spam, privacidad.

## Relación con bloque A

El host global resuelve avisos **con la app en primer plano**. Web Push es capa distinta y **pendiente de diseño + autorización** (no incluida en el código de esta entrega).

## Fuentes

- `public/sw-customer.js`
- `components/customer/customer-pwa-register.tsx`
- `components/customer/customer-incoming-alerts-host.tsx`
- `lib/ui/use-live-refresh.ts`
