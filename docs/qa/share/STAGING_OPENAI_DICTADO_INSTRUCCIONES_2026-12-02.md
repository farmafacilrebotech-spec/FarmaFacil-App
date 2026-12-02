# Staging · Clave OpenAI exclusiva para asistente y dictado

**Entorno:** solo `farmafacil-staging` (Vercel).  
**No tocar producción.** No reutilizar claves de producción.  
**No realizar llamadas de pago hasta autorización explícita.**

## Estado actual (02/12/2026)

| Variable | Valor esperado | Efecto |
|---|---|---|
| `ASSISTANT_VOICE_DICTATION` | `on` (UI mic) | Muestra micrófono; sin clave no llama a Whisper |
| `OPENAI_API_KEY` | **Ausente** hasta autorización | STT y chat IA no consumen proveedor |
| Clave prod | **Prohibida** en staging | — |

Sin clave, el dictado **sí captura** audio en el dispositivo, pero la transcripción responde con error amigable (`config_missing`). El texto se puede escribir/editar a mano.

## Pasos exactos para la propietaria (cuando autorice gasto)

1. Crear en OpenAI una **clave nueva** solo para FarmaFácil Staging (nombre sugerido: `farmafacil-staging-assistant-stt`).
2. En el proyecto OpenAI, fijar **límites de uso** (techo recomendado de pruebas: **2 €** / mes o hard limit equivalente) y alertas de consumo.
3. En Vercel → proyecto **farmafacil-staging** → **Settings → Environment Variables**:
   - Añadir `OPENAI_API_KEY` = la clave nueva.
   - Scope: **Preview** y/o el entorno que use el deployment de staging (no Production del proyecto de prod).
   - Confirmar que **no** existe la misma clave en el proyecto de producción.
4. Verificar flags:
   - `ASSISTANT_VOICE_DICTATION=on`
   - (Opcional) límites/gates de chat ya existentes del asistente.
5. Redeploy de staging (sin tocar prod).
6. Probar en kiosko y `/e` (Safari/Chrome):
   - Mic → grabar → parar → texto en el campo → **editar** → enviar manualmente.
   - Consulta al farmacéutico (área cliente autenticada): mismo componente de dictado.
7. Si el gasto debe cortarse: borrar o rotar `OPENAI_API_KEY` en staging y redeploy.

## Diagnóstico si no hay texto

| Síntoma | Causa probable |
|---|---|
| Error de permiso del navegador | Micrófono denegado / contexto no seguro |
| «No se ha capturado audio…» | Fallo de captura / MediaRecorder vacío |
| «Dictado no disponible…» / config | Falta `OPENAI_API_KEY` o flag off |
| Error de proveedor / timeout | Transporte o Whisper; no se conserva el audio |

El audio **no se registra ni se guarda** en disco ni en base de datos: solo buffer en memoria para la llamada STT.

## APK

Cambios de dictado/web **no requieren nueva APK**. Solo si hubiera cambios nativos Android posteriores se consolidaría una entrega.
