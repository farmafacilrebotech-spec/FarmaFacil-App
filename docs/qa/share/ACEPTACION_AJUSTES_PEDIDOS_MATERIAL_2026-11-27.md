# Aceptación — Ajustes finales Pedidos + Material (A5 / modificar / valoración) — 27/11/2026

**Rama:** `fix/qa-cierre-pedidos-material-2026-11-27`  
**Consolidado con:** buscador catálogo (`c40c24e`) + correctiva **107** (staging).  
**Producción:** no · **APK:** no.

---

## 1. Cartel A5

| Criterio | Resultado |
|----------|-----------|
| Causa | Arte print incluía franja blanca (~MediaBox offset); logo al borde superior del CropBox |
| Arte | Regenerado desde `Cartel_01_Acceso_QR_A5.pdf` (CropBox), sin blanco inferior |
| Composición | `backgroundFit: 'a5-access'`: margen superior **5 mm**, proporción intacta, fondo oscuro extendido |
| Página | 148 × 210 mm |
| Render | `top40 white% = 0`, `bot40 white% = 0`; anillo logo tras margen (~43 px @3×) |
| Pack | 3 páginas; página 1 = mismo A5 |

**Muestras:** `~/Desktop/farmafacil-qa-cierre-2026-11-27/aceptacion-a5/`  
- `Cartel_Acceso_A5-corregido.pdf` / `.png`  
- `Pack_Bienvenida_3pag-corregido.pdf`  
Flyer A6 y cartel A4/A3: **sin cambios de diseño**.

---

## 2. Modificar pedido (UX)

- Sin paso «Ver vista previa».
- Al abrir: líneas, buscador, importe anterior / nuevo / diferencia, confirmación, Guardar, Cancelar.
- Importes vivos; confirmación se desmarca al editar.
- Guardar deshabilitado sin cambios válidos + confirmación.
- Dry-run servidor interno antes de confirmar; anti doble envío (`savingRef`).

---

## 3. Valoración

- Subtotal de líneas con precio conocido desde el primer momento.
- Con pendientes: «Subtotal valorado» + «Importe definitivo pendiente…».
- Vacío = pendiente; «Gratis» (0) = gratuidad expresa.

---

## 4. Pruebas

| Suite | Resultado |
|-------|-----------|
| `test:order-lines-106` | 72/72 |
| `test:pharmacy-qr` | 77/77 |
| Render PDF A5 | 148×210; sin blanco top/bot medido |
| 107 staging | Ya aplicada (pending_closed=0) |

---

## 5. Commits / deploy

| Artefacto | Notas |
|-----------|-------|
| Commit de este ajuste | `2f1df06` (+ docs `a47b195`/`37bd632`) |
| Previos | `fa0ea11` … `c40c24e` + 106/107 |
| Deploy STAGING | `dpl_6Fu3N9oSq8NxVXk83eVpSepspY9y` → https://farmafacil-staging.vercel.app |

---

## 6. Incidencias pendientes

1. Aceptación **física** del A5 (impresión) — confirmar logo/margen en papel.  
2. Captura UI «Modificar pedido» en navegador tras redeploy.  
3. APK 0.2.16 — bloqueado hasta OK visual ticket.  
4. Catálogo sin columna imagen → buscador muestra «Sin img».  
5. Producción: aplicar 106 (repo) + 107 cuando se autorice.
