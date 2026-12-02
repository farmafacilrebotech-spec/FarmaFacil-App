# Entrega — Bloque 3 · Asistente IA multicanal y dictado (2026-12-01)

**Entorno objetivo:** solo STAGING (`farmafacil-staging`)  
**Base:** tag `farmafacil-staging-consolidado-bloques-1-2-20261201` · commit `e979db0` · rama `fix/qa-cierre-pedidos-material-2026-11-27`  
**Rama de desarrollo:** `feature/assistant-multichannel-dictation`  
**Commit entrega:** `95483bb`  
**Restricciones respetadas:** sin deploy, sin aplicar migraciones remotas, sin compilar APK, sin integrar `feature/catalogo-maestro-cima`, sin llamadas de pago a OpenAI sin autorización.

Documentos de partida revisados:

- `docs/qa/share/AUDITORIA_ASISTENTE_MULTICANAL_DICTADO_2026-11-27.md`
- `docs/qa/PROPUESTA_ASISTENTE_AREA_CLIENTE_2026-11-23.md`
- `docs/qa/share/PLAN_MAESTRO_CONSOLIDACION_FARMAFACIL.md` (§1.9)

---

## 1. Estado inicial y componentes reutilizados

| Pieza | Origen | Uso en Bloque 3 |
|-------|--------|-----------------|
| Motor chat | `lib/kiosk/assistant/*` (safety, prompt, openai, rate-limit, cost, turn-gates, history) | Reutilizado; **sin segundo motor** |
| Cupo mensual | `pharmacy_assistant_usage_monthly.request_count` + entitlement `assistant_ai` | Compartido kiosk + `customer_portal` |
| Settings | `pharmacy_assistant_settings` | Nombre, bienvenida, personalidad por farmacia |
| Catálogo kiosko | `searchAssistantCatalog` / DEMO | Adaptado vía `kioskSessionCatalogPort` |
| Catálogo `/e` | `listPublicCatalog` | Adaptado vía `createPublicQrCatalogPort` |
| Canal enum | mig. 046 (`kiosk` \| `customer_portal`) | Alineado en `lib/assistant/channels.ts` |

Bloques 1 y 2 (pedidos/kiosko + comercial) quedan íntegros en la base `e979db0`; este trabajo solo añade capa asistente/dictado encima.

---

## 2. Funcionalidades implementadas

### Fase A — Asistente multicanal

- UI portal cliente: `CustomerAssistantSheet` en `/e/[publicId]` y `/e/[publicId]/catalogo`.
- Server actions: `app/e/[publicId]/asistente/actions.ts`.
- Turno: `sendCustomerAssistantMessage` → mismo safety/prompt/OpenAI/gates que kiosko.
- Runtime RPC canal `customer_portal` (mig. **119**, pendiente de aplicar).
- Flags: `ASSISTANT_CUSTOMER_WEB` / staging auto-on vía `isCustomerAssistantWebEnabled`.
- Anónimo con rate-limit; consulta a farmacéutico exige cuenta (`requiresAccount`).
- Productos: enlaces al catálogo `/e/.../catalogo` (sin carrito kiosko).
- Si no hay módulo/cupo/config: mensaje **«Acércate al mostrador»**.
- Aislamiento: `pharmacy_id` solo desde `public_id` (RPC); no se acepta del cliente.

### Fase B — Dictado por voz

- Control compartido: `components/assistant/voice-dictation-control.tsx`.
  - Mic → grabar → detener/cancelar → STT → **rellena textarea**; envío **manual**.
  - Sin auto-envío, sin retención de audio, sin TTS.
- STT servidor: `lib/kiosk/assistant/transcribe.ts` (Whisper, buffer en memoria, wipe al final).
- Flag hard-off: `ASSISTANT_VOICE_DICTATION` (`on`/`1`/`true`); sin flag no hay llamadas de pago.
- Kiosko web: mic en `kiosk-assistant-view` + `app/k/asistente/transcribe-action.ts`.
- Android WebView: `RECORD_AUDIO` + `onPermissionRequest` solo `RESOURCE_AUDIO_CAPTURE` si host ∈ `ALLOWED_ORIGIN_HOST` / `PrintOriginPolicy` (staging no concede a hosts de producción).
- Compatibilidad prevista: Chrome, Safari iOS (mp4/aac si webm no soporta), PWA HTTPS, WebView Android con permiso runtime.

### Fase C — Staging OpenAI (sin consumo)

| Ítem | Estado |
|------|--------|
| `OPENAI_API_KEY` en código/Git | **No** presente (correcto) |
| Lectura runtime | `getAssistantOpenAiConfig()` — falla limpio si falta clave |
| Dictado | Bloqueado hasta `ASSISTANT_VOICE_DICTATION=on` |
| Chat portal | Requiere clave staging + módulo + mig. 119 |

**Configuración segura (cuando se autorice presupuesto):**

1. Crear clave OpenAI **distinta de producción** (proyecto/cuenta de pruebas).
2. En Vercel → proyecto **farmafacil-staging** → Environment Variables → `OPENAI_API_KEY` (solo Staging).
3. Opcional: `OPENAI_MODEL=gpt-4o-mini`, `OPENAI_TIMEOUT_MS=25000`.
4. Activar chat portal si hace falta: `ASSISTANT_CUSTOMER_WEB=on` (en staging ya auto-on salvo opt-out).
5. Activar dictado solo con techo de gasto: `ASSISTANT_VOICE_DICTATION=on`.
6. Redeploy staging. **No** pegar la clave en `.env` versionado ni en chats/commits.
7. **No** reutilizar automáticamente la clave de producción.

Esta entrega **no** ha ejecutado llamadas de pago.

### Fase D — Catálogo maestro / migraciones

- Puerto estable: `lib/assistant/catalog-port.ts` + adapters `ports/kiosk-session-catalog-port.ts`, `ports/public-qr-catalog-port.ts`.
- Futuro CIMA: nuevo adapter `source: 'cima-v1'` sin tocar el motor de turnos.
- **No** se ha mergeado `feature/catalogo-maestro-cima`.

#### Estrategia de numeración (evitar colisión 107–118)

| Rango | Situación |
|-------|-----------|
| **105–108** | Ya aplicadas / ancladas a bloques 1–2 en staging → **no renumerar ni editar** |
| **109–118** | Reservados a la rama aislada CIMA (`feature/catalogo-maestro-cima`) |
| **119+** | Bloque 3 asistente (esta rama) |

Migración nueva de este bloque: `supabase/migrations/119_assistant_customer_portal_channel_stt_v1.sql`  
(columnas de desglose canal/STT + RPCs `ff_customer_assistant_*`).

**Pendiente opcional:** instrumentar `requests_kiosk` en el begin turn kiosko existente (comentario en 119).

---

## 3. Pruebas y evidencias

Comandos locales (sin red OpenAI):

```bash
npm run test:assistant-multichannel
npm run test:kiosk-assistant
```

Cobertura añadida:

- Canales / feature flags (`lib/assistant/channels.test.ts`) — incluye gate `ASSISTANT_VOICE_DICTATION` off por defecto
- Prompt catálogo sin inventar (`lib/assistant/catalog-port.test.ts`)
- Suite previa del motor kiosko intacta (`test:kiosk-assistant`)
- STT: gate en código (`isAssistantVoiceDictationEnabled`) cubierto en channels.test; sin llamada a proveedor en CI

---

## 4. Commits

- `95483bb` — `feat(assistant): multicanal customer_portal + dictado STT gated`

---

## 5. Migraciones

| Archivo | Aplicar remoto | Notas |
|---------|----------------|-------|
| `119_assistant_customer_portal_channel_stt_v1.sql` | **No** en esta entrega | Requiere autorización explícita en staging |

---

## 6. Configuración pendiente (checklist ops)

- [ ] Autorizar presupuesto de pruebas OpenAI staging
- [ ] `OPENAI_API_KEY` solo en Vercel Staging (clave distinta de prod)
- [ ] `ASSISTANT_VOICE_DICTATION=on` solo tras techo de gasto
- [ ] Aplicar mig. 119 en staging (tras OK)
- [ ] Redeploy staging (cuando se autorice)
- [ ] APK TEST nueva con permiso mic (fuera de este bloque; no compilada aquí)

---

## 7. Checklist de aceptación manual (post-deploy + mig)

### Portal `/e`

- [ ] FAB «Asistente» visible solo si módulo/entitlement OK; si no → «Acércate al mostrador»
- [ ] Bienvenida / nombre según settings de la farmacia
- [ ] Anónimo puede chatear con rate-limit; no inventa productos fuera del catálogo autorizado
- [ ] «Consultar al farmacéutico» sin sesión → pide cuenta
- [ ] Cupo mensual compartido con kiosko (sube `request_count`)
- [ ] Dictado (si flag on): transcribe al textarea; envío solo al pulsar enviar
- [ ] Safari iPhone / PWA / Chrome: mic o mensaje de fallback sin romper UI

### Kiosko web `/k/asistente`

- [ ] Mic rellena draft; sin auto-envío
- [ ] Mismo cupo / settings

### Android WebView

- [ ] Permiso mic solo al usar dictado; denegado si origen no autorizado
- [ ] Staging no concede a host de producción

### Seguridad

- [ ] Sin audio persistido en storage/DB
- [ ] Sin TTS
- [ ] Sin filtrar datos clínicos inventados; safety de emergencia/farmacéutico intacto

---

## 8. Compatibilidad prevista con catálogo maestro

1. Mantener `AssistantCatalogPort.searchForAssistant(...)`.
2. Implementar adapter CIMA cuando la rama se integre (tras resolver numeración 109–118).
3. En modo `contracted` + `catalogAccess`, el port público/CIMA sustituye DEMO sin cambiar prompts de seguridad.
4. Precio/stock siguen opcionales (`null` = no inventar / no bloquear).

---

## 9. Fuera de alcance (explícito)

- Deploy Vercel / apply mig remota / build APK
- Integración CIMA / renumerar migraciones aplicadas
- Reutilizar clave OpenAI de producción
- Llamadas de pago sin presupuesto autorizado
- Reproducción de voz (TTS) y retención de grabaciones

---

## 10. Mejora panel farmacia — datos públicos + FAQs (2026-12-02)

Auditoría SoT: [Explore pharmacy public data](4eb70b34-312a-4d5e-b4e5-401b7b55667d) (worktree).

### Implementado

- Contexto público dinámico (`lib/assistant/pharmacy-public-context.ts`) desde `pharmacies` + `pharmacy_settings` (+ `services_info` / consult flag).
- Defaults idempotentes nombre/bienvenida (`lib/assistant/default-settings.ts` + RPC `ff_ensure_pharmacy_assistant_defaults_v1`).
- 10 FAQs automáticas deterministas sin OpenAI (`lib/assistant/auto-faqs.ts`); personalizadas separadas en UI.
- Prompt kiosko + `/e` inyectan bloque público + FAQs auto; mismo contenido en ambos canales.
- Panel «Asistente virtual»: estado/canales, cupo del mes (sin tokens/coste/modelo), personalización, sync, FAQs auto/custom, guardar.
- Eliminado editor duplicado de horarios (`hours_info`); horario = `pharmacy_settings.schedule`.
- Nav tenant: «Asistente virtual».
- Fix prep. mig. 119: `visible_name` desde `pharmacy_settings` (columna no está en `pharmacies`).

### Migraciones adicionales

| Archivo | Estado |
|---------|--------|
| `119_…` (ajuste visible_name) | Pendiente apply |
| `120_assistant_public_context_defaults_faqs_v1.sql` | Pendiente apply — RPC contexto + ensure defaults |

### Campos / modelos inexistentes (documentados)

| Necesidad | Estado |
|-----------|--------|
| Promociones vigentes | Placeholder UI; **sin tabla**. El asistente indica que no hay promociones publicadas. |
| Servicios estructurados | Solo `services_info` (texto). Panel lo edita como SoT provisional. |
| Política pedidos/recogida configurable | Copy fijo `CLIENT_AVAILABILITY_COPY` (stock-policy). |
| Editor tenant de horario/teléfono/email | RLS permite; **UI Configuración** limitada; identidad SA-only. Enlaces a Configuración/Catálogo desde el panel. |

### Checklist panel (manual)

- [ ] Farmacia nueva / existente sin settings → nombre «Asistente de {nombre}» + bienvenida plantilla
- [ ] Personalización existente no se sobrescribe
- [ ] Cambiar horario/teléfono en ficha → FAQ/prompt reflejan el cambio (sin redeploy)
- [ ] «¿Cuál es vuestro horario?» sin consumo OpenAI
- [ ] Sin tokens/coste/modelo en panel farmacia
- [ ] Módulo no contratado → mensaje claro; sin upsell agresivo
