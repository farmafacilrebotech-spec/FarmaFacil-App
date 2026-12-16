# Diagnóstico — Asistente IA Farmacia Aurelia (piloto)

**Fecha:** 2026-12-16  
**Entorno:** STAGING. **Solo diagnóstico.** Sin activar credenciales reales, cobros ni cambios de contrato.  
**Caso:** plan «Asistente IA personalizado» en piloto activo → UI en **modo demo**.

## Conclusión

El modo demo **no es un fallo de configuración puntual de Aurelia**: el circuito comercial de **piloto/trial** con SKU `ai_personalized` llama siempre a `activate_demo`, no a `activate_contracted`. Por diseño, el piloto recibe personalización **demo** (límite mensual, `ends_at`) y no el modo contratado (FAQs propias, catálogo real, consultas farmacéutico vía entitlement).

Además, aunque el entitlement estuviera en `contracted`, el chat OpenAI exige `OPENAI_API_KEY` en el runtime de Vercel STAGING; si falta, el turno falla por `config_missing` (independiente del badge Demo).

## Cómo se decide demo vs real

| Camino | Acción entitlement | `config.mode` | Cupo típico | Caducidad |
|---|---|---|---|---|
| Asignar plan de pago `ai_personalized` (mig 083) | `activate_contracted` | **contracted** | ~500 req/mes | Sin `ends_at` comercial |
| Piloto / trial set-plan `ai_personalized` (mig 101) | **`activate_demo`** | **demo** | 100 (set-plan) / 50 (activate clock) | Con `ends_at` del piloto |
| Reloj trial (mig 050) | `activate_demo` | demo | 50 | Fin de piloto |

Tabla: `pharmacy_entitlements` (`assistant_ai`) + `pharmacy_assistant_settings` + uso en `pharmacy_assistant_usage_monthly`.

## Qué implica `mode=demo` (aunque OpenAI responda)

| Capacidad | Demo | Contracted |
|---|---|---|
| Badge / nombre «Demo» | Sí | No |
| FAQs / instrucciones / horarios personalizados | No | Sí |
| Catálogo real de la farmacia | No (demo-catalog) | Sí |
| Consultas al farmacéutico vía entitlement | No (`pharmacist_consult_enabled` efectivo off) | Configurable |
| Llamada OpenAI si hay API key | Sí | Sí |
| Cupo mensual + metering | Sí | Sí |

Fuente runtime: `lib/kiosk/assistant/runtime.ts`, `customer-runtime.ts`, RPCs mig **119**.

## Cómo habilitar «IA real» en piloto (opciones — no ejecutadas)

Hoy **no existe** una acción de producto que combine a la vez:

1. `mode=contracted` (personalización + catálogo + consults),  
2. `status=trial` / cupo limitado,  
3. `ends_at` de caducidad de piloto,  
4. **sin** convertir el vínculo en suscripción de pago corriente.

`activate_contracted` fuerza fin comercial nulo; `activate_demo` fuerza demo.

### Caminos posibles (decisión producto/legal)

| Opción | Qué haría | Riesgo |
|---|---|---|
| **A. Nueva acción RPC** p. ej. `activate_pilot_contracted` | `mode=contracted` + `status=trial` + `ends_at` + `monthly_request_limit` + flag consults | Requiere migración + UI SuperAdmin; es la vía limpia |
| **B. Cambiar mig 101** | Que piloto `ai_personalized` llame contracted en vez de demo | Mezcla pago vs piloto; hay que acotar cupo/ends_at a mano |
| **C. SuperAdmin manual** | `ff_set_pharmacy_assistant_entitlement_v1` con límites + (hoy) demo o contracted | Contracted sin ends_at ≠ piloto caducable |
| **D. Solo API key** | Poner `OPENAI_API_KEY` en Vercel STAGING | Quita `config_missing` pero **sigue** el badge Demo y sin personalización |

Ninguna se aplica en esta entrega.

## Permisos, personalización, consumo, OpenAI

| Pieza | Dónde |
|---|---|
| Entitlement SuperAdmin | `assistant-entitlement-admin-panel` → `assistant-entitlement-actions` → RPC `ff_set_pharmacy_assistant_entitlement_v1` |
| Settings farmacia | `pharmacy_assistant_settings` (FAQs, etc.; ignoradas en demo) |
| Cupo / tokens / coste | `pharmacy_assistant_usage_monthly`; env `ASSISTANT_COST_*` |
| OpenAI | `OPENAI_API_KEY`, `OPENAI_MODEL` (default `gpt-4o-mini`), `OPENAI_TIMEOUT_MS` — `lib/kiosk/assistant/config.ts` |
| Nota STAGING | `STAGING_OPENAI_DICTADO_INSTRUCCIONES_2026-12-02.md`: key ausente hasta autorizar gasto |

## Evidencia DB STAGING (16/12/2026, solo lectura)

Fila Asistente IA de **Farmacia Aurelia** (`pharmacy_entitlements`):

| Campo | Valor observado |
|---|---|
| `status` | `trial` |
| `source` | `addon` |
| `config.mode` | **`demo`** |
| `config.pharmacist_consult_enabled` | **`false`** |
| `limits.monthly_request_limit` | **50** |
| `ends_at` | **2027-01-14** (UTC) |

Coincide con el camino piloto → `activate_demo`. No se ha modificado ningún registro.

## Recomendación (diagnóstico)

1. ~~Confirmar DB~~ — confirmado: demo + trial + cupo 50 + fin 14/01/2027.  
2. Decidir producto: **opción A** (piloto contracted con cupo + caducidad) vs aceptar demo durante piloto.  
3. Si se autoriza gasto STAGING: provisionar `OPENAI_API_KEY` **después** del modelo de entitlement (no al revés).  
4. No tocar contratos históricos ni activar cobros.

## Fuera de alcance de este diagnóstico

- Escribir la migración/RPC nueva.  
- Subir secretos a Vercel.  
- Cambiar el plan comercial de Aurelia.  
- Producción.
