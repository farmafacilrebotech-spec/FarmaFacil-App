# Plantillas de Supabase Auth

Fuente: `lib/email/customer-auth-templates.ts`.

Estos HTML no los envía la aplicación. Supabase Auth los envía con su SMTP. Hay que pegarlos en el panel. No cambian el registro, los permisos, la caducidad ni la URL de retorno: el enlace sigue siendo `{{ .ConfirmationURL }}` y el código de reautenticación `{{ .Token }}`.

| Plantilla en Supabase | Archivo de producción | Asunto de producción |
|---|---|---|
| Confirm signup | `confirm-signup.html` | Confirma tu cuenta FarmaFácil |
| Reset password | `reset-password.html` | Restablece tu contraseña FarmaFácil |
| Change email address | `email-change.html` | Confirma tu nuevo correo FarmaFácil |
| Reauthentication | `reauthentication.html` | Tu código de verificación FarmaFácil |

La carpeta `staging/` es la misma plantilla con la cinta de pruebas. El asunto de STAGING lleva el prefijo `[PRUEBA STAGING]`.

La maqueta es la de la invitación de farmacia. La invitación no se modifica: la envía la aplicación por Resend, no esta plantilla de Supabase.

Pendiente de validación visual. No pegar en el panel hasta entonces. La copia para revisar está en el escritorio, carpeta `FarmaFacil-Plantillas-Auth`, y el respaldo fechado en `~/Backups/farmafacil-production/auth-email-templates-2026-12-17/`.
