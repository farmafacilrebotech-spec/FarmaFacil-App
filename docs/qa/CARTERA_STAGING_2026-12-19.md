# Cartera comercial en STAGING — 19/12/2026

Estado: `pendiente_validacion_usuario`. No publicado en producción.

## Origen

- El formulario público vive en la web `https://farmafacil.solutions/contacto` y en el formulario comercial de la landing.
- Hoy esas solicitudes se registran en la hoja de contacto y, si Resend está configurado, disparan correo. No entran en la aplicación.
- La rama `feature/cartera-farmacias-import-template` (`ab5ab4d`) solo aporta la plantilla de importación. El CRM no estaba implementado.
- El diseño de referencia es `docs/qa/PROPUESTA_CARTERA_VS_FARMACIAS_2026-11-23.md`.

## Qué queda en STAGING

- `/cartera` y `/cartera/[id]` para seguimiento, estado, notas e historial.
- La solicitud conserva formulario, origen, campaña y consentimiento.
- El contacto general no concede consentimiento promocional.
- Una solicitud no crea una farmacia operativa.
- `POST /api/cartera/solicitudes` acepta el mismo contrato del formulario público, solo en STAGING y con secreto. La web pública no se ha modificado ni desplegado.

## Permisos

En STAGING no existe un rol separado de SuperAdmin Comercial. El permiso nuevo se concede a `PLATFORM_SUPERADMIN`. `PLATFORM_SUPPORT` no lo recibe y no ve la entrada de menú.

## Validación manual

1. Entrar en `https://farmafacil-staging.vercel.app/cartera` con SuperAdmin.
2. Registrar dos veces la misma farmacia y el mismo email. Debe quedar una oportunidad y un contacto, con dos solicitudes si el mensaje o el instante cambian.
3. Repetir el mismo email con otro nombre de farmacia. Deben quedar dos oportunidades.
4. Cambiar estado y notas. El historial debe registrar ambos cambios.
5. Comprobar en Farmacias que el número de farmacias operativas no aumenta.
6. Un usuario de soporte no debe abrir `/cartera`.
