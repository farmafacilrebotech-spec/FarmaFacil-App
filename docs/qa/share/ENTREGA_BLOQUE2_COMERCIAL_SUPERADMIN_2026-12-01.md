# Entrega — Bloque 2 · Gestión comercial y SuperAdmin (2026-12-01)

**Entorno:** solo STAGING (`farmafacil-staging` / Supabase `dazfdcj…`)  
**Rama:** `fix/qa-cierre-pedidos-material-2026-11-27`  
**Commit:** `a997a20`  
**Deploy:** `dpl_2UPs7i7ETUgyK4dUgKfaEJbb8LeV` → https://farmafacil-staging.vercel.app  
**Inspector:** https://vercel.com/pilars-projects-4b376277/farmafacil-staging/2UPs7i7ETUgyK4dUgKfaEJbb8LeV  
**Restricciones:** sin producción, sin APK, sin tocar bloque pedidos/kiosko 0192.

---

## Causas raíz (P1)

| Operación | Causa raíz verificada | Corrección |
|-----------|----------------------|------------|
| **Descargar PDF** | Vercel Fluid Compute + `@sparticuz/chromium@131`: no extraía libs AL2023 → `/tmp/chromium: libnss3.so` (runtime errors en `/tarifas`, último `dpl_BFyLH85…`) | Upgrade a `@sparticuz/chromium@158` + `puppeteer-core@24`; `setGraphicsMode(false)`; env `AWS_LAMBDA_JS_RUNTIME=nodejs22.x` en proyecto staging |
| **Enviar email** | Misma generación PDF previa a Resend; dry-run/allowlist ya correctos | Mismo fix PDF; dry-run staging conservado (`FF_COMMERCIAL_QUOTE_EMAIL_DRY_RUN` / corporativo) |
| **Imprimir** | `window.open('', …, 'noopener')` → `null` en navegadores modernos; no se podía escribir el HTML | Blob URL + ventana sin `noopener` |
| **Aceptar** | Matriz: `draft → accepted` **prohibido**; presupuestos nuevos quedan en `draft` | Permitir `draft → accepted`; acción `acceptCommercialQuoteAction` con confirmación |
| **Contrato bloqueado** | Dependía de `accepted` | Tras aceptación → «Preparar contrato» a `/contratos?quoteId=` |

No se asumió Resend: claves y dry-run estaban presentes; el fallo E2E era Chromium.

---

## Entregables funcionales

### P1 — Operaciones de presupuesto
- PDF / email con manejo de error legible (`formatHtmlToPdfError`).
- Impresión restaurada.
- Aceptación explícita desde borrador o enviado.

### P2 — Ficha independiente
- `/presupuestos` listado (filtros + paginación).
- `/presupuestos/[quoteId]` ficha: volver con query, resumen, preview HTML corporativo, PDF/imprimir/email, aceptación, historial/envíos, enlace a borrador contractual.
- Tarifas: listado enlaza a la ficha (sin detalle embebido bajo la tabla).

### P3 — Menú SuperAdmin + alta
- Navegación agrupada (Gestión general / Comercial / Productos / Operaciones / Comunicación / Sistema).
- **Presupuestos** independiente de Tarifas.
- Sin Pedidos en menú SA; sin enlaces a Cartera (no implementada).
- Alta farmacia: solo Piloto creable; resto «Próximamente»; sin jerga RPC/readiness/membership.

### P4 — Cartera
- **Estado:** propuesta opción B aprobada en plan maestro; **sin tablas/rutas en código**.
- Entrega de Cartera = **separada** (modelo `commercial_portfolio_accounts` + permisos + import). No se simula.

### Flujo contrato
- Snapshot económico inmutable en `commercial_quotes.snapshot`.
- Borrador en `/contratos` (pdf-lib, plantilla v1 existente).
- Firma / emisión jurídica: **sigue bloqueada** (plan maestro §1.4).

---

## Evidencias

- Muestra PDF local (mismo motor Chromium): `docs/qa/share/bloque2-presupuestos/presupuesto-FF-PRE-20261201-0QLX-muestra.pdf`
- Tras deploy: validar en UI con `FF-PRE-20261201-0QLX` / `GVFH` → Descargar / Imprimir / Enviar (dry-run) / Aceptar / Preparar contrato.
- Tests: onboarding, quote transitions, `html-to-pdf` local.

## Pendiente / fuera de alcance de este bloque
- Módulo Cartera (modelo + UI).
- Agenda/Calendly, facturas, bancos, rentabilidad SA.
- Firma digital de contratos.
- Activación automática de contratación directa post-aceptación (sigue asignación explícita en Contratación).
