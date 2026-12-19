# Configuración no sensible de producción

Fecha: 19/12/2026.
Despliegue: `dpl_E4gaf7gymeMdyztEs3NwziV9tFmP`
Alias: `https://app.farmafacil.solutions`

Este documento recoge nombres y valores no secretos. Las claves, tokens y cadenas de conexión permanecen solo en el entorno de Vercel y no se versionan.

## Flags del asistente

| Variable | Valor en producción |
|---|---|
| `ASSISTANT_CUSTOMER_WEB` | `on` |
| `ASSISTANT_VOICE_DICTATION` | `on` |
| `OPENAI_MODEL` | `gpt-4o-mini` |

La clave `OPENAI_API_KEY` está presente en producción y no se copia aquí.

El dictado usa Whisper `whisper-1` en código (`lib/kiosk/assistant/transcribe.ts`).

## Región y proyecto

- Región de funciones: `dub1` (`vercel.json`)
- Proyecto: `farmafacil-app`
- `vercel.staging.json` no se usa en este proyecto de producción

## Variables presentes, sin valores secretos

Nombres configurados en producción:

- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_ANON_KEY`
- `NEXT_PUBLIC_APP_URL`
- `SUPABASE_SERVICE_ROLE_KEY`
- `RESEND_API_KEY`
- `EMAIL_FROM`
- `OPENAI_API_KEY`
- `OPENAI_MODEL`
- `ASSISTANT_CUSTOMER_WEB`
- `ASSISTANT_VOICE_DICTATION`
- `FF_CORPORATE_EMAIL_ALLOWED_FROM_KEYS`
- `FF_CORPORATE_EMAIL_TEST_RECIPIENTS`
- `FF_CORPORATE_EMAIL_DRY_RUN`
- `FF_CORPORATE_EMAIL_SEND_ENABLED`

Los archivos `.env*` no forman parte de este respaldo.
