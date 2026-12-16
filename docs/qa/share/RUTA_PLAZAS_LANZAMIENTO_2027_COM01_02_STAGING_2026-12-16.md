# COM-01 / COM-02 — Ruta plazas comerciales Lanzamiento 2027

**Fecha:** 2026-12-16 · STAGING  
**No confundir** con el módulo **Promociones** de productos del panel farmacia (`/f/[id]/promociones`).

## Dónde está

| Paso | Ruta / UI |
|---|---|
| 1 | SuperAdmin → **Farmacias** → abrir la farmacia |
| 2 | URL: `/farmacias/[pharmacyId]` |
| 3 | Pestaña **Comercial y presupuesto** (no «Promociones» del tenant) |
| 4 | Bloque **Lanzamiento 2027** / plazas promocionales (`LaunchPromoPharmacyBlock`) |

Permiso: gestión de plazas = **SuperAdmin Total** (`canManageLaunchSeats`).

## Botones (orden)

1. **Reservar plaza** — elige plan (General / Personalizado / Asistente IA personalizado) y reserva cupo.  
2. **Confirmar plaza** — confirma la reserva (no firma contrato ni genera cobros; en STAGING usa fixture de formalización).  
3. **Liberar plaza** — solo si la plaza está reservada y es liberable (no confirmada con compromiso).

No hay un botón literal «Activar plaza». La **activación del piloto / servicio** es otro flujo:

- `/tarifas?tab=pilotos` → **Activar** (piloto 15 días), distinto de la plaza Lanzamiento 2027.

Atajos desde la misma pestaña Comercial: «+ Nuevo presupuesto», «Preparar piloto comercial», «Tarifas y simulador», «Presupuestos».
