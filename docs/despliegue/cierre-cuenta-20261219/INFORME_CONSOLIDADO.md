# Informe consolidado — cierre de cuenta cliente y preparación de producción

Fecha: 19/12/2026.
Producción no publicada. Flags de producción no activados. OpenAI de producción no consumido.

## URLs

- STAGING: https://farmafacil-staging.vercel.app · `dpl_CKAJFqNrRTGxyao5HVhRe7MBNqQi`
- Recuperación profesional: https://farmafacil-staging.vercel.app/forgot-password
- Recuperación cliente Lumea: https://farmafacil-staging.vercel.app/forgot-password?next=/e/9txnacl2rutvj092/cuenta
- Recovery open: https://farmafacil-staging.vercel.app/auth/recovery-open
- Catálogo Lumea: https://farmafacil-staging.vercel.app/e/9txnacl2rutvj092/catalogo
- Catálogo piloto: https://farmafacil-staging.vercel.app/e/8132f4yiijl5igfr/catalogo
- Login cliente Lumea: https://farmafacil-staging.vercel.app/e/9txnacl2rutvj092/cuenta/entrar
- Producción: https://app.farmafacil.solutions · `dpl_8CKAzQCvfWZV8b93Khugro5Uu4UD`

## Bloque 1 — catálogo, dashboard e IA

Resultados técnicos de STAGING aceptados, pendientes de validación visual manual.
Candidato A conserva imágenes de producción (`tubo.svg` 534129 bytes) y excluye ilustraciones rechazadas.

## Bloque 2 — autenticación y cliente, publicado en STAGING

Recuperado de `fix/cierre-cliente-ia-20261219` sin desplegar ese worktree mixto.

Validado:

- Recuperación profesional: pantalla usable, sin envío de correo en esta validación.
- Recuperación cliente: `next` vuelve a `/e/9txnacl2rutvj092/cuenta/entrar`.
- Enlace inválido: `/auth/recovery-open` no consume el GET; Continuar con token falso vuelve a solicitud con `next` y sin bucle.
- `/reset-password` sin sesión redirige a solicitud y conserva `next`.
- Migración 153 aplicada solo en STAGING.
- Asistente Lumea: nombre personalizado, dictado visible, horario determinista, consumo 0.

Pendiente de validación manual con sesión real:

- Guardado de perfil en interfaz.
- Edición de direcciones en interfaz.
- Botón Instalar FarmaFácil en iPhone y Android.

## Permisos 153

Tras 153 en STAGING:

- authenticated UPDATE: `first_name`, `last_name`, `full_name`, `phone`, `marketing_consent_at`, `privacy_accepted_at`, `last_pharmacy_id`, `updated_at`
- denegado: `email`, `account_kind`, `is_active`, `id`
- anon sin UPDATE
- RLS: cada usuario solo su fila; plataforma conserva `profiles_update_platform` sobre columnas autorizadas
- prueba rollback: un cliente actualiza su perfil, no el de otro, no cambia email ni `account_kind`

Direcciones: RLS `profile_id = auth.uid()`. Prueba rollback: no lee, no actualiza y no borra direcciones ajenas.

## 154 y trial_personalized

Aceptación funcional en STAGING: Lumea `trial_personalized` vigente.
Parche aplicado solo en STAGING: piloto personalizado vencido o cancelado → `trial_expired`, sin consumo.
Entitlement contratado independiente sigue `contracted`.
Demo genérica no se convierte en pérdida total si nunca hubo piloto `ai_personalized`.

Producción: solo Integral tiene `assistant_ai`. Aurelia no gana acceso con 154.

## Candidatos de producción

- A: `.worktrees/candidato-prod-bloque-a-20261219`
- B: `.worktrees/candidato-prod-bloque-b-20261219`

Ver `PROCEDIMIENTO_PUBLICACION_Y_REVERSION.md`.
