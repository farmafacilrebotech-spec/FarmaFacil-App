# Plantillas antiguas de autenticación

Revisión del 20/12/2026. No se han modificado.

El correo de recuperación que envía la aplicación usa `lib/email/password-recovery-email.ts` (Supabase Auth `generateLink` + Resend). Estas plantillas antiguas siguen en el repositorio y no forman parte de ese envío.

| Ubicación | Uso | Estado |
|---|---|---|
| `lib/email/customer-auth-templates.ts` | HTML para pegar en Supabase Authentication → Email Templates. Incluye confirmación de registro y una recuperación antigua con botón «Elegir nueva contraseña» y `{{ .ConfirmationURL }}`. | Sin cambios. No la usa el envío de la aplicación. |
| `lib/email/customer-auth-templates.test.ts` | Comprueba que esas plantillas conservan la variable de Supabase. | Sin cambios. |
| `supabase/email-templates/reset-password.html` | Borrador anterior de Reset Password para el panel de Supabase. Asunto documentado: «Restablece tu contraseña de FarmaFácil». | Sin cambios. |
| `docs/qa/share/OPS_SUPABASE_AUTH_TEMPLATES_STAGING_2026-12-15.md` | Procedimiento de pegado en el proyecto STAGING. | Sin cambios. |

No se han tocado invitaciones, correos comerciales, contratos, presupuestos, confirmación de registro, cambio de correo, SMTP ni las plantillas activas de Supabase.
