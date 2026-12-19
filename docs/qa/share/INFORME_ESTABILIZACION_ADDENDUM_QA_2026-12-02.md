# Informe estabilización — Addendum QA físico 02/12/2026

**Tronco:** `feature/assistant-multichannel-dictation` (worktree `integration-staging-merge`)  
**Alcance:** solo STAGING. Sin CIMA, sin Cartera, sin main, sin producción, sin nueva APK.  
**Migraciones aplicadas en DB staging:** `123`, `124` (estabilización; no son migraciones CIMA).

---

## Causas raíz y correcciones

### P0 — Listado de pedidos («No se han podido cargar los pedidos»)

| | |
|---|---|
| **Causa** | Falta de `GRANT SELECT` sobre `pharmacy_orders` (y tablas hermanas) para rol `authenticated`. El dashboard/campana podían seguir vía RPCs `SECURITY DEFINER`; el listado directo fallaba. |
| **Evidencia** | Logs Vercel: `permission denied for table pharmacy_orders`. Pedido `#0202` existía en SQL. |
| **Fix** | Migración `123_orders_select_grant_public_qr_token_entrypoint_fix_v1.sql` — `GRANT SELECT` + verificación `has_table_privilege(...)=true`. |
| **Datos** | No se eliminó el pedido. Se rellenó origen vacío de `#0202` (`qr_catalog` / `mobile`) tras fallar el RPC de origen. |

### P0 — Seguimiento invitado sin enlace

| | |
|---|---|
| **Causa** | RPC `ff_public_qr_issue_order_access_token_v1` (y set origin) filtraban `public_entrypoints.revoked_at`, columna inexistente → error SQL; el pedido se creaba pero sin token. |
| **Fix** | Misma mig. `123` (+ parche preventivo en fuente `122`): filtro `is_active IS TRUE` y `expires_at`. |
| **QA #0202** | Se emitió un token de recuperación en sesión de estabilización (no versionado en Git). Para aceptación: crear un **pedido invitado nuevo** y comprobar botón «Seguir mi pedido» + `/o/{token}`. |

### P1 — Consultas al farmacéutico (móvil)

| | |
|---|---|
| **Causa** | `ff_customer_assistant_create_consult_v1` con `search_path = pg_catalog, public` llamaba a `digest()` que vive en schema `extensions` → `function digest(text, unknown) does not exist` → UI genérica. |
| **Fix** | Migración `124_customer_portal_consult_digest_extensions_v1.sql`: `extensions.digest(...::bytea, 'sha256')`. Verificado con `auth.uid` de cliente de prueba → `status=ok` (rollback en prueba). |
| **UX** | El formulario de consulta **solo** se abre con sesión cliente. Sin cuenta: mensaje + enlace a Mi cuenta (no se relajan permisos). Kiosko sigue en «Acércate al mostrador». |
| **Farmacia QA** | `TEST Fase7 QR Requests 20261021` / publicId `2mo6cq0yjss6ratr` — `ff_pharmacy_assistant_consults_enabled = true`. Cliente staging: `cliente.test3070@farmafacil.test` (credenciales fuera de Git). |

### P1 — FarmaBot (mensajes sin respuesta + sugeridas)

| | |
|---|---|
| **Causa** | Sin `OPENAI_API_KEY` en staging, tras fallar match FAQ el turno devolvía `ok:false` → el chat dejaba el mensaje de usuario **sin burbuja de respuesta**. |
| **Fix** | Fallback determinista `ok:true` con alternativas (`buildAssistantNoMatchFallback`). Preguntas sugeridas pulsables (kiosko tarjetas / móvil chips). Ampliación de sinónimos FAQ (`hours`, `services`, `promotions`, `how_farmafacil`, etc.). |
| **IA** | Staging sin clave OpenAI = modo básico (FAQ + sugeridas). No se activó servicio de pago. |

### P1 — Dictado

| | |
|---|---|
| **Estado** | Control sigue gated por `ASSISTANT_VOICE_DICTATION=on` **y** `OPENAI_API_KEY`. Sin ambos: no STT de pago. |
| **Mejoras** | Preferencia `audio/mp4` en Safari/iOS; mensajes claros de permiso/mic vacío; audio no se retiene tras transcribir. |
| **Aceptación** | Si se autoriza STT en staging, activar flag + clave **de staging** (nunca prod) y revalidar micrófono en WebView Android y Safari iPhone. |

---

## Correspondencia entorno

| Pieza | Estado |
|---|---|
| Commit | `784198b` |
| Deploy STAGING | `dpl_93uu7q51GrnaziCHBFm5voHk24nj` → https://farmafacil-staging.vercel.app |
| DB staging | Migs `123`–`124` aplicadas en `dazfdcjscnpfvhcyjddt` |
| APK TEST 0.2.18 | Sin cambio (no se generó otra APK) |
| Producción / main / CIMA | Sin tocar |

---

## Checklist aceptación manual (reducido)

1. **Pedidos farmacia** (propietario Fase7): listado carga; filtros; detalle `#0202` o nuevo; origen móvil/QR; tiempo de apertura del detalle.  
2. **Campana**: aviso de pedido → navegación al detalle.  
3. **Invitado Safari**: pedido nuevo → «Seguir mi pedido» + copiar enlace `/o/…` → estados sin login.  
4. **Consultas**: sin sesión no hay formulario; con `cliente.test3070@…` envío «Hola» → aparece en panel farmacia (código C-…).  
5. **FarmaBot kiosko + móvil**: sugeridas visibles; «¿A qué hora cerráis?» / «¿Abrís los sábados?» / «¿Qué servicios…?» responden; pregunta absurda → alternativas, nunca silencio.  
6. **Dictado**: si flag off, ausente o mensaje claro; si se autoriza STT, grabar → editar texto → enviar.  
7. **Regresión**: kiosko + móvil auth; no bloqueo por stock; aislamiento multifarmacia.

**Esperar aceptación manual antes de congelar versión estable o integrar CIMA.**
