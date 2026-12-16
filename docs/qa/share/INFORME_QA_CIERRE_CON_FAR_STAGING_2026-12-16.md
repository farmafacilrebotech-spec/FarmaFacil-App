# Informe de pruebas — Cierre QA CON/FAR 16/12/2026 (STAGING)

**Entorno:** solo STAGING (`dazfdcj…` / `farmafacil-staging`). Producción intacta.  
**Commit: `6837909` · deploy `dpl_Dn426PLKc4E3BktW3Le364Q9ugwo`.
**Conservado:** CLI-10 (avisos recogida) y CLI-15 (logo farmacia en saludo).

## Resumen

| ID | Resultado | Notas |
|---|---|---|
| CON-05 | Corregido (código) | Sonido en farmacia (soundKey por último mensaje) y cliente (diff unread). Respeta silencio y deduplica. |
| CON-06 | Ya estaba en el código de `6837909` | `ConsultThreadScroller`: abre en el último mensaje; autoscroll al enviar/recibir si está cerca del final; si lee antiguos → «Nuevos mensajes ↓». No se listó en la tabla inicial del informe. |
| CON-07 | Corregido | Badge menú = `OpsNotificationsProvider.pendingConsults` (misma fuente que bandeja/campana). Refresh tras leer/responder/finalizar. |
| CON-08 | Corregido | Mig **145**: finalizar sin exigir mensaje extra. Botón Finalizar independiente; historial + Reabrir. |
| FAR-05 / CON-14 | Corregido | `onSaved` → `refreshList(page)` tras guardar stock/producto; filtros conservados. |
| FAR-07 | Corregido | KPIs reales por farmacia; pendientes ≠ hoy; sin %/gráficos ficticios; «—» vs 0; importe solo canales FarmaFácil. |
| FAR-12 | Corregido | `outputFileTracingIncludes` de `docs/manuales/**`; carga con fallbacks; manuales farmacia/cliente actualizados; kiosko sigue `planned`. |

## Pruebas unitarias

```
node --experimental-strip-types --test \
  lib/customer/consults-live.test.ts \
  lib/customer/orders-live.test.ts \
  lib/customer/account-hub.test.ts
```

13/13 OK (incluye CLI-10 reconcile + CON-05 sound diff).

## Checklist QA manual (STAGING)

### Consultas
1. Cliente envía consulta nueva → farmacia oye aviso (si sonido on / audio desbloqueado).
2. Farmacia responde → cliente oye aviso; banner en otras secciones.
3. Cliente reenvía mensaje → farmacia vuelve a oír (nuevo `soundKey`).
4. Silencio / «Sonido off» → no chime; UI sigue actualizando.
5. Menú lateral y bandeja muestran el **mismo** número de pendientes.
6. Abrir hilo / responder / finalizar → contador baja en menú y bandeja.
7. Finalizar sin escribir texto → OK; historial intacto; Reabrir funciona.

### Catálogo
8. Filtrar + editar stock → guardar → fila actualizada sin F5; filtros iguales.

### Dashboard
9. Pedidos hoy ≠ Pendientes de atención.
10. Sin +0% ni sparklines planos.
11. Clientes / operaciones FarmaFácil: 0 real o «—» no disponible.
12. Actividad reciente solo de la farmacia activa.

### Centro de ayuda
13. `/f/[id]/ayuda` abre Manual farmacia y Manual cliente sin error de carga.
14. Manual kiosko sigue «en preparación» (no terminado).

## Migración

- `145_assistant_resolve_without_extra_reply_v1.sql` aplicada en Supabase STAGING (`dazfdcj…`, 16/12/2026).

## CON-06 y diagnóstico asistente IA (confirmación 16/12)

| Punto | Estado | Detalle |
|---|---|---|
| **CON-06** desplazamiento al último mensaje | **Implementado** (incluido en entrega `6837909` vía `consult-thread-scroller.tsx`; documentado antes en `INFORME_CONSULTAS_PWA_LIVE_UX_STAGING_2026-12-13.md`) | Cliente y farmacia usan el mismo scroller. |
| **Diagnóstico asistente IA (piloto)** | **No forma parte de `6837909`** | Esa entrega cubrió CON-05/07/08 + FAR-05/07/12. Existe auditoría previa (`AUDITORIA_ASISTENTE_MULTICANAL_DICTADO_2026-11-27.md`, bloque 3 01–02/12). **No se ha emitido un diagnóstico nuevo del Asistente IA durante el piloto Aurelia en esa entrega**; queda pendiente si producto lo pide expresamente. |

## Fuera de alcance

- Producción, contratos históricos, nueva facturación COM-12, Maestro/CIMA, APK kiosko físico.
