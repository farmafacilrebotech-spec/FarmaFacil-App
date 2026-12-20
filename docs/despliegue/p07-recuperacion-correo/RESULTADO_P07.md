# P07 — Unificación corporativa del correo de recuperación

Fecha: 20/12/2026. Rama: `fix/p07-recuperacion-correo-20261220`. Base: `db60329`.

## Qué cambia

Solo la presentación y el remitente visible del correo de recuperación que envía la aplicación.

- Plantilla: la definitiva del 18/12, con las variables de Supabase ya sustituidas por el enlace y el email generados por la aplicación.
- Remitente visible: `FarmaFácil | Seguridad`. La dirección sigue saliendo de `EMAIL_FROM` de cada entorno.
- Asunto: `Restablece tu contraseña`. En STAGING se conserva el prefijo `[PRUEBA STAGING]`.

## Qué no cambia

`generateLink`, el enlace de un solo uso, la caducidad, las redirecciones, el contexto de farmacia, la recuperación desde otro navegador y la respuesta que no revela si la cuenta existe.

Los tres circuitos siguen llamando a la misma función: cliente, profesional y restablecimiento desde usuarios de farmacia. Cada solicitud produce un único envío.

No se han modificado invitaciones, correos comerciales, contratos, presupuestos, confirmación de registro, cambio de correo, SMTP ni las plantillas activas de Supabase. Las plantillas antiguas quedan documentadas en `PLANTILLAS_AUTH_ANTIGUAS.md`.

## Pruebas

Vista previa con datos ficticios: `previsualizacion-nueva.html`. Capturas: `captura-escritorio.png` y `captura-movil.png`. Comparativa anterior: `captura-anterior-escritorio.png`.

- Logo circular visible.
- Botón «Establecer nueva contraseña» apunta al enlace de prueba.
- Sin variables `{{ }}`.
- La salida de producción no incluye enlaces ni marcas de STAGING.
- Envío simulado: un único POST a Resend, remitente `FarmaFácil | Seguridad <contacto@farmafacil.solutions>`, asunto `Restablece tu contraseña`.
- Pruebas de recuperación, plantillas antiguas y allowlist: correctas.

No se ha enviado ningún correo real. No hay migraciones. No se ha hecho push, merge ni deploy.
