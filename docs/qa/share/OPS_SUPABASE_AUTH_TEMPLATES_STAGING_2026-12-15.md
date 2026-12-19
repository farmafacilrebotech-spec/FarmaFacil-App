# OPS — Plantillas Auth cliente STAGING (copiar al panel)

Proyecto Supabase: **dazfdcj…** (STAGING). No tocar producción.

## URLs Auth

1. Authentication → URL Configuration  
2. Site URL: `https://farmafacil-staging.vercel.app`  
3. Redirect URLs (añadir):
   - `https://farmafacil-staging.vercel.app/**`
   - `https://farmafacil-staging.vercel.app/auth/callback`
   - `https://farmafacil-staging.vercel.app/auth/recovery`

## Plantillas

Fuente de HTML: `lib/email/customer-auth-templates.ts`

| Template Supabase | Asunto | Función |
|---|---|---|
| Confirm signup | `[PRUEBA STAGING] Confirma tu cuenta FarmaFácil` | `buildCustomerConfirmSignupEmailHtml({ staging: true })` |
| Reset password | `[PRUEBA STAGING] Restablece tu contraseña FarmaFácil` | `buildCustomerResetPasswordEmailHtml({ staging: true })` |

Generar HTML en local:

```bash
node --experimental-strip-types -e "
import { buildCustomerConfirmSignupEmailHtml } from './lib/email/customer-auth-templates.ts';
console.log(buildCustomerConfirmSignupEmailHtml({ staging: true }));
"
```

Pegar el HTML en el editor de plantillas. Conservar `{{ .ConfirmationURL }}`.
