# Diagnóstico — Caducidad de consultas (C-0004)

**Fecha:** 2026-12-16  
**Entorno:** STAGING. **Sin cambio de política** en esta entrega.  
**Caso:** C-0004 creada 09/12/2026 → Caducada 16/12/2026 (≈ 7 días).

## Plazo real

| Canal | Caducidad (`expires_at`) | Retención listados (`retain_until`) |
|---|---|---|
| Portal cliente (`customer_portal`) | **7 días** desde la **creación** | **30 días** desde la creación |
| Kiosko | **2 horas** desde la creación | **7 días** desde la creación |

C-0004 (portal) encaja con TTL de **7 días desde creación** (09/12 → 16/12).

## Base del cálculo

- Se fija en el **alta** de la consulta (`created_at` + intervalo).
- **No** se prorroga por última actividad / mensajes posteriores.
- Solo **Reabrir** (desde `resolved`) puede alargar `expires_at` a `max(expires_at, now()+7d)`.

## Estados afectados

Caducidad automática solo si:

1. `status = 'pending'`
2. `expires_at <= now()`
3. (listado portal) **sin** mensaje del farmacéutico aún

`answered` y `resolved` **no** pasan a `expired` por el barrido.  
Pasado `retain_until`, la consulta deja de listarse / no admite escritura (`retained_expired`).

## Mecanismo

**No hay cron.** Es un UPDATE perezoso dentro de RPCs al listar/contar/operar:

- `ff_customer_assistant_list_consults_v1` (portal)
- `ff_pharmacy_assistant_pending_consult_count_v1`
- reply/poll kiosko pueden tratar pending+vencido como expired

## Reabrir e historial

| Acción | ¿Posible? |
|---|---|
| Reabrir desde **Finalizada** (`resolved`) | Sí → `pending` o `answered` según último autor |
| Reabrir desde **Caducada** (`expired`) | **No** en UI/RPC actuales |
| Historial de mensajes | Conservado en `pharmacy_assistant_consult_messages` mientras no se purge por retención |

## Avisos al caducar

**Ninguno** (ni cliente ni farmacéutico): ni push, ni email, ni WhatsApp, ni campana específica de caducidad. Solo se ve el estado «Caducada» en listados.

## Fuentes

- `supabase/migrations/141_assistant_consult_thread_messages_v1.sql`
- `supabase/migrations/046_assistant_pharmacist_consults_v1.sql`
- `lib/kiosk/assistant/consults/types.ts` (`CONSULT_PORTAL_TTL_MS`)
