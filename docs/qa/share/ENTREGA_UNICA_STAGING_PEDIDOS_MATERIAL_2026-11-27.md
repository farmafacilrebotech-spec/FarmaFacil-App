# Entrega única STAGING — Pedidos + Material (consolidado) — 27/11/2026

**Listo para tus pruebas de aceptación.** Sin producción · sin APK.

| Campo | Valor |
|-------|--------|
| Rama | `fix/qa-cierre-pedidos-material-2026-11-27` |
| Tip | `ec08994` (incluye `c40c24e` + `2f1df06`) |
| URL | https://farmafacil-staging.vercel.app |
| Deploy | `dpl_53o8Q2SwMieVifa75o5yBuZySZF6` · READY · alias staging |
| Supabase | `dazfdcj…` · **106 + 107 aplicadas** (`pending_closed=0`) |

---

## Correcciones incluidas (sin re-desarrollo)

| Ítem | Commit / mig | Verificado en tip / staging |
|------|----------------|------------------------------|
| Buscador catálogo al modificar | `c40c24e` | `order-product-search.tsx` presente |
| Correctiva `price_pending` cerrados | **107** | SQL: `pending_closed=0`, RPCs kiosk/modify OK |
| A5 sin corte/franja + pack 3 págs | `2f1df06` | `a5-access` + margen 5 mm; arte print regenerado |
| Modificar: confirmación permanente, sin «Ver vista previa» | `2f1df06` | Sin botón preview; importes vivos |
| Valoración: subtotal valorado con pendientes | `2f1df06` | `previewValuedSubtotal` en UI kiosko |
| Base pedidos/material (valoración, gates, returns, `/o` poll, pack 4) | `fa0ea11` | Ancestor del tip |

---

## Verificación de despliegue efectivo

- Alias `farmafacil-staging.vercel.app` → `dpl_53o8Q2SwMieVifa75o5yBuZySZF6`.
- `/` → 307 login (app up).
- `/o/[token]` → 200 (ruta pública de seguimiento).
- Redeploy desde tip consolidado (no solo docs sueltas).

---

## Pruebas que te tocan ahora

1. SA/farmacia → Modificar pedido: buscador + importes vivos + Guardar (sin vista previa).  
2. Valoración kiosko: subtotal de líneas conocidas + pendiente si falta precio.  
3. Material: descargar A5 y pack 3 págs; comprobar logo completo y sin franja blanca.  
4. Seguimiento `/o` del QR (poll ~20 s).  
5. Gates: no cobro/listo/entrega con pendientes.

**Muestras A5 locales (referencia):** `~/Desktop/farmafacil-qa-cierre-2026-11-27/aceptacion-a5/`

---

## Fuera de alcance (intactos)

- Producción app · catálogo maestro · APK 0.2.16 · OPENAI staging · SuperAdmin menú / dictado.
