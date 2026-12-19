# Auditoría global de consolidación FarmaFácil — 02/12/2026

**Tipo:** solo lectura · inventario + planificación  
**Estado:** propuesta · **no autoriza** merge, push, deploy, migraciones, cambios de código, borrado de ramas ni producción  
**Tronco funcional de referencia (STAGING):** worktree `integration-staging-merge` · rama `feature/assistant-multichannel-dictation` · tip `86aaea2`  
**App STAGING:** https://farmafacil-staging.vercel.app · último deploy documentado en sesión: `dpl_BfNmXNegYkfAVNpCbRKL7g9WFPNP`  
**Supabase STAGING:** `dazfdcjscnpfvhcyjddt` (≠ producción)  
**Plan maestro asociado:** `PLAN_MAESTRO_CONSOLIDACION_FARMAFACIL.md` (actualizado con puntero a esta auditoría; sin dar por aceptado lo no probado manualmente)

---

## 0. Resumen ejecutivo

1. **STAGING integrado** es hoy la única línea funcional densa (comercial + pedidos/QR + asistente multicanal + dictado web + menú SA agrupado). Vive en `feature/assistant-multichannel-dictation` (`86aaea2`), **no** en `main` local (`d07cc1b`, 108 commits detrás de `origin/main`).
2. **Maestro de productos avanzado (CIMA / hub / secciones colapsables)** corre en local **:3080** desde `FarmaFacil-App-catalogo-maestro-cima` (`acf56e0`). **No** está mergeado en STAGING. Riesgo crítico: **colisión de números de migración 107–119** (en STAGING esos números son pedidos/returns; en CIMA son catálogo).
3. **Cartera de farmacias** = diseño aprobado + plantilla Excel offline. **Sin UI, sin rutas, sin migraciones de portfolio, sin entorno de prueba**.
4. Hay **~45 worktrees** y decenas de ramas; muchas están **stale** (ancladas a `ab5ab4d` / detrás de main) o ya absorbidas parcialmente. Reabrirlas a ciegas es el principal riesgo de consolidación.
5. **Puerto 3070** (preview prod-estable) **no** escucha ahora. **3080** sí (CIMA).
6. GitHub `gh pr list` **no accesible** en esta sesión (API Forbidden). Inventario de PRs según plan maestro + remotes locales; no se asume estado live de #12/#28.
7. Propuesta de **menú SA unificado** (Fase 2): estética STAGING + acordeón CIMA + «Maestro de productos» como hub; **Cartera** solo cuando exista. **Sin implementar**.
8. Para **pilotos de diciembre**: priorizar estabilización STAGING + PDF presupuesto verificado + contratos borrador + alta farmacia sin trial; Cartera completa y CIMA/v4 firma son **aplazables** o con plan de rebase cuidadoso.

**Siguiente paso:** autorización explícita para ejecutar el plan por entregas (recomendado: congelar tronco STAGING → renumerar/integrar catálogo CIMA → Cartera mínima).

---

## 1. Inventario de desarrollos (Fase 1)

### 1.1 Líneas prioritarias (revisión especial)

#### 1) STAGING integrado

| Campo | Valor |
|-------|--------|
| Objetivo | Entorno único de QA: comercial, pedidos, kiosko/QR, asistente, emails dry-run, panel farmacia |
| Rama | `feature/assistant-multichannel-dictation` |
| Ruta | `/Users/pilar/Desktop/Proyectos/FarmaFacil-App/.worktrees/integration-staging-merge` |
| Tip | `86aaea2` — *fix(build): arrow functions en confirmación de seguimiento QR* |
| Puerto / URL | No hay `next dev` local obligatorio · **https://farmafacil-staging.vercel.app** |
| Estado | **Desplegado en STAGING** · tip limpio (sin cambios sin commit al cerrar auditoría) |
| Migraciones | Hasta **122** en árbol (hueco **109–118**); en DB staging aplicadas al menos las de pedidos/asistente recientes (incl. **122** el 02/12) |
| Ya en STAGING | Bloques 1–2 comercial/SA; Bloque 3/3B asistente+dictado; cierre QA pedidos (token `/o`, origen, PDF API Chromium, contratos vista, menú cabeceras) |
| Exclusivo de la rama | Ahead ~104 vs `origin/main`; contenido **no** está en `main` local |
| Pruebas | Muchas entregas documentadas; **aceptación física** pendiente (PDF Chromium autenticado, sonido notifs, detalle &lt;2s, FF-MARCO-v4 fuente) |
| Dependencias / riesgos | Es el tronco de consolidación; no mezclar CIMA sin renumerar migs; no promover a prod |

#### 2) Maestro de productos / catálogo (puerto 3080)

| Campo | Valor |
|-------|--------|
| Objetivo | Hub «Maestro de productos», CIMA, taxonomía/marcas/fuentes/import/enriquecimiento, menú colapsable |
| Rama | `feature/catalogo-maestro-cima` |
| Ruta | `/Users/pilar/Desktop/Proyectos/FarmaFacil-App-catalogo-maestro-cima` |
| Tip | `acf56e0` — *consultar solo atributos pendientes…* |
| Puerto / URL | **http://127.0.0.1:3080** (proceso node PID observado · cwd = este árbol) |
| Estado | Implementación avanzada **local**; no es el menú/deploy de farmafacil-staging |
| Migraciones | Catálogo **107–119** (`107_catalog_commercial_identity` … `119_catalog_attribute_protection`) — **chocan** con 107/108 pedidos y 119–122 asistente de STAGING |
| En STAGING | Taxonomía/import **089/090** y UI `/catalogo` **legacy** parcial; **no** hub CIMA completo |
| Exclusivo | Hub secciones, CIMA import, migs 107–119 catálogo, sidebar acordeón |
| Pruebas | Local 3080; no sustituye aceptación STAGING |
| Riesgos | Numeración mig; divergencia UX menú; posible solape con `feat/catalog-taxonomy-import-b` |

**Línea paralela taxonomía:** worktree `catalog-fase-b` · `feat/catalog-taxonomy-import-b` · `f3543e3` · migs 089–091 · menú **plano** · remoto actualizado. Tratar como ancestro/parcialmente absorbido; no como tronco.

#### 3) Cartera de farmacias

| Campo | Valor |
|-------|--------|
| Objetivo | Relaciones comerciales pre-tenant (opción B aprobada en plan maestro) |
| Rama | `feature/cartera-farmacias-import-template` |
| Ruta | `.worktrees/cartera-farmacias-import-template` |
| Tip | `ab5ab4d` (base antigua, ~91 commits detrás de `origin/main`) |
| Puerto / URL | **Ninguno** |
| Estado | **Stub**: plantilla Excel + scripts verify/generate · **sin app Cartera** |
| Migraciones | Ninguna de portfolio en el stub; el script menciona RPC `ff_create_pharmacy_portfolio_contact_v1` / «070» que **no** coincide con 070 lifecycle en otros árboles |
| En STAGING | Solo docs (`PROPUESTA_CARTERA_VS_FARMACIAS_2026-11-23.md`) + stub email recipients `available: false` |
| Exclusivo | XLSX `Plantilla_Cartera_Farmacias_FarmaFacil.xlsx` (+ PRUEBA) |
| Pruebas | Offline de plantilla; **cero** E2E app |
| Riesgos | Merge ciego desde `ab5ab4d`; confusión Cartera↔Farmacias |

Detalle Fase 3 → §3.

#### 4) Gestión comercial, presupuestos y contratos

| Campo | Valor |
|-------|--------|
| Objetivo | Simulador, quotes, PDF, aceptación, contratos borrador FF-MARCO |
| Ramas históricas | `feature/commercial-quotes-flow`, `commercial-contracts-v1`, `commercial-plans-activation`, `fix/commercial-quote-print`, `launch-seats-manage`, … |
| Estado en STAGING | **Integrado** en tip staging: `/presupuestos`, `/tarifas`, `/contratos`, `/contratos/vista`, API `/api/commercial/quote-pdf` |
| Migraciones | 083/084 planes, 096/097 quotes/contratos, 101–104 guards/emisor (en árbol staging) |
| Pendiente aceptación | Descarga PDF Chromium en STAGING con sesión; plantilla **v4** (archivo fuente **no localizado**); firma OFF |
| Worktrees stale | Varios anclados a `ab5ab4d` con cambios locales — **no re-merge completo** |

#### 5) Asistente multicanal y dictado

| Campo | Valor |
|-------|--------|
| Objetivo | Canal `/e` + kiosko, FAQs, STT web, captación |
| Rama | Misma que STAGING (`feature/assistant-multichannel-dictation`) |
| Tip | Incluye `bfa7ba0` (3B) + cierres posteriores hasta `86aaea2` |
| Migraciones | **119–122** (assistant portal/STT/FAQs/consults/QR origin) — **distintas** de 119 CIMA |
| Estado | Código + deploy STAGING; kit aceptación `KIT_ACEPTACION_BLOQUE3_ASISTENTE_2026-12-02.md` |
| Pruebas | Documentadas; consumo OpenAI/STT sujeto a autorización; mic nativo APK ≥0.2.16 según plan |
| Riesgos | Coste API; no mezclar con migs CIMA 119 |

#### 6) Consultas al farmacéutico

| Campo | Valor |
|-------|--------|
| Objetivo | Derivación consultas desde asistente; panel farmacia |
| Estado | En STAGING (migs consults + UI panel); aislamiento multifarmacia documentado |
| Pendiente | Aceptación física / privacidad para uso sanitario real |

#### 7) Avisos de recogida y vinculación de pedidos

| Campo | Valor |
|-------|--------|
| Objetivo | Campana ops, tokens `/o`, origen invitado/registrado, claim seguro |
| Estado STAGING | Campana + sonido opcional; token kiosko (105+) y **public_qr (122)**; claim-por-teléfono **P0 off** |
| Pendiente | Push / avisos recogida E2 completo; aceptación sonido físico; claim atómico autenticado (plan E2) |

#### 8) Android kiosko

| Campo | Valor |
|-------|--------|
| Objetivo | WebView kiosko TEST staging |
| Ruta canónica | `integration-staging-merge/android-kiosk/` · `versionName` código **0.2.18** |
| Root repo | `android-kiosk/` desfasado (**0.2.14**) — no usar como tip |
| APK en disco | `~/Desktop/FarmaFacil-APK-TEST/`: 0.2.15 … **0.2.18-staging.apk** |
| Estado | Alineado al árbol staging; instalación USB = aceptación física |
| Riesgo | Confundir APK entregada vs `versionName` en código |

#### 9) Sistema documental / Centro de ayuda

| Campo | Valor |
|-------|--------|
| Centro de ayuda in-app | **Parcial en STAGING** (`/ayuda`, catálogo `lib/help`) |
| Expediente documental único | **Solo diseño** (plan §1.2); sin tablas polimórficas |
| Rama histórica | `feature/help-center-living-docs` `1bda76d` (parcialmente absorbida) |
| FF-MARCO-v4 | Mencionado en plan; **sin archivo** en `Referencias_Corporativas` |

#### 10) Otros desarrollos independientes detectados

| Línea | Tip / ruta | Nota |
|-------|------------|------|
| Dual-role | `FarmaFacil-App-dual-role` `cb79cb5` | Opt-in staff↔customer; parcial en staging |
| Emails phase A/B/postprod | worktrees emails-* | Mayoría absorbida; postprod ahead 1 vs main |
| SA shell / subscription / proveedores | sa-* worktrees | Parcialmente en staging; docs GO/NO-GO |
| QR catalog grid / mobile / publish | varios | Ilustraciones/UX; verificar vs staging |
| Customer PWA / Mis farmacias | publish-customer-pwa / prod-stable-3070 | 3070 **no** activo ahora |
| Pharmacy lifecycle directory | `ab5ab4d` + mods | Choque potencial con Cartera |
| Docs manuales | `docs/manuales-y-pruebas` | Docs; bajo impacto |
| Integration release / fix QA block1 | worktrees integration-* / fix-qa-* | Histórico PR #28 / entrega 1 |
| `main` local | `d07cc1b` + **muchos** untracked/modificados | **No** es tronco consolidación; dirty working tree |

### 1.2 Servidores locales y puertos (observado 02/12/2026)

| Puerto | Estado | Origen |
|--------|--------|--------|
| **3080** | LISTEN | `FarmaFacil-App-catalogo-maestro-cima` (CIMA) |
| **3070** | No escucha | Daemon prod-stable documentado pero parado |
| Staging Vercel | Activo | farmafacil-staging |

### 1.3 Remotes y PRs

- `origin/main` tip remoto observado: `53e0512` (merge PR #25 emails-phase-b) — **distinto** del tip staging.
- `gh pr list`: **Forbidden** en esta sesión → no inventariar PRs live; usar remotes + plan maestro histórico (#12 docs, #28 QA).
- Remotos relevantes aún presentes: `origin/feat/catalog-taxonomy-import-b`, `origin/feature/catalogo-maestro-sa-move`, `origin/feature/assistant-multichannel-dictation`, etc.

### 1.4 Conflictos de migración (mapa crítico)

| Nº | STAGING (pedidos/comercial/asistente) | CIMA (catálogo) |
|----|----------------------------------------|-----------------|
| 107–108 | Pedidos valuation / returns | Identidad comercial / CIMA import |
| 109–118 | **Ausentes** (hueco) | Sync, master admin, nomenclátor, intelligence… |
| 119 | Assistant portal channel/STT | Attribute protection |
| 120–122 | FAQs / consults / QR origin | — |

**Regla de consolidación:** al integrar CIMA, **renumerar** migs catálogo a hueco libre (p. ej. 123+) o squash controlado; **nunca** aplicar 107–119 CIMA sobre DB staging tal cual.

---

## 2. Unificación del menú SuperAdmin (Fase 2 — solo propuesta)

### 2.1 Referencia STAGING (estética a conservar)

- Cabeceras de grupo: `uppercase`, fondo `#E4E9ED`, texto gris oscuro, padding/radio, separación vertical.
- Activo: turquesa corporativo (`sidebar-accent` / `primary`).
- Grupos actuales: Gestión general · Gestión comercial · Productos y proveedores · Operaciones · Comunicación y análisis · Sistema.
- Footer: Centro de ayuda + sesión.
- **Sin** acordeón (grupos siempre expandidos).
- «Pedidos» **no** es entrada SA de primer nivel.

### 2.2 Referencia 3080 / CIMA (comportamiento a conservar)

- Secciones **plegables** (acordeón por grupo).
- Entrada primaria **«Maestro de productos»** → `/catalogo` con hub interno (`?seccion=`): taxonomía, marcas, fuentes, importaciones, enriquecimiento, etc.
- Evitar duplicar «Taxonomía» como hermano suelto del maestro.

### 2.3 Menú común propuesto (no implementar aún)

```
Gestión general                    [plegable]
  Dashboard                        /dashboard
  Farmacias                        /farmacias

Gestión comercial                  [plegable]
  Presupuestos                     /presupuestos
  Tarifas y simulador              /tarifas
  Contratos                        /contratos
  Cartera                          /cartera          ← solo cuando exista implementación

Productos y proveedores            [plegable]
  Maestro de productos             /catalogo         ← hub; NO listar taxonomía/marcas/fuentes/import como ítems hermanos
  Proveedores                      /proveedores

Operaciones                        [plegable]
  Inventario kioskos               /inventario-kioskos

Comunicación y análisis            [plegable]
  Clientes                         /clientes
  Emails                           /emails
  Promociones                      /promociones

Sistema                            [plegable]
  Usuarios                         /usuarios
  Configuración                    /configuracion

── zona inferior ──
  Centro de ayuda                  /ayuda
  [avatar / cerrar sesión]
```

**Permisos (diseño):** SA Total = todo; SA Comercial = comercial + Cartera (cuando exista) sin PII operativo de clientes finales; SA Soporte = farmacias/inventario técnicos sin Cartera ni PII comercial sensible. Hoy el código distingue sobre todo `PLATFORM_SUPERADMIN` / support flags — el rol «SA Comercial» como entidad distinta **sigue pendiente**.

**Fuera del menú SA:** Pedidos agregados → Dashboard; pedidos puntuales solo por deep-link autorizado.

---

## 3. Cartera de farmacias (Fase 3)

### 3.1 Qué hay implementado

| Elemento | ¿Existe? |
|----------|----------|
| Plantilla Excel + scripts generate/verify | Sí (worktree stub `ab5ab4d`) |
| Documentación opción B | Sí (`PROPUESTA_CARTERA_VS_FARMACIAS_2026-11-23.md`, plan §1.1) |
| Ruta `/cartera` / UI | **No** |
| Tablas `commercial_portfolio_*` | **No** en staging |
| Importador app (preview/validación/duplicados) | **No** |
| Alta manual, contactos, consentimientos, historial | **No** (solo modelo en docs) |
| Vínculo presupuestos `portfolio_account_id` | **No** |
| Conversión a farmacia cliente | **No** |
| Permisos Cartera | **No** (permiso `platform.commercial_portfolio.manage` ausente) |
| Prevención duplicados | Solo validaciones en hoja Excel |

### 3.2 Cómo probar hoy

- **No hay entorno funcional de Cartera.**
- Para comercial actual en STAGING: SuperAdmin `emails.sa.075-emails-stage@farmafacil.test` · Owner farmacia Fase7 `catalog.owner.074@farmafacil.test` (contraseñas en secretos QA locales; **no** reproducidas aquí). Ver kit Bloque 3.

### 3.3 Recomendación

Rehacer Cartera **desde el tronco STAGING** (no desde `ab5ab4d`); reutilizar la plantilla XLSX como especificación de columnas.

---

## 4. Plan de consolidación (Fase 4)

### 4.1 Matriz de integración (orden recomendado)

| Orden | Entrega | Depende de | Migraciones | Regresión mínima | Criterio de aceptación |
|------:|---------|------------|-------------|------------------|------------------------|
| 0 | Congelar tronco = tip STAGING documentado | — | No nuevas | Smoke login + farmacias + presupuestos | Tip SHA + deploy ID fijados |
| 1 | Cerrar aceptación física STAGING (PDF, notifs, `/o`, contratos vista) | 0 | — | Kits Bloque 2/3 | Checklist firmada por Pilar |
| 2 | Resolver generador PDF canónico (API Chromium vs fallback) | 1 | — | Quote mens/anual ±kiosko dry-run | PDF servidor OK en STAGING |
| 3 | Integrar Maestro CIMA **renumerando** migs → 123+ | 0–2 | Nuevas 123+ | Catálogo SA + farmacia catálogo QR | Hub 3080 paridad en STAGING sin romper pedidos |
| 4 | Menú SA unificado (estética + acordeón + hub) | 3 (o en paralelo UI-only tras 0) | No | Navegación SA Total/Soporte | Propuesta §2.3 en código + permisos |
| 5 | Cartera mínima (schema + alta + import controlado) | 0–2 | Nuevas post-catálogo | Quotes sin romper | Opción B; sin trial auto |
| 6 | Enlace quotes ↔ Cartera | 5 | Alter quotes | Presupuesto→borrador contrato | Sin segunda economía |
| 7 | Expediente documental (metadatos) | 5–6 | Nuevas | Contratos/emails | Sin firma definitiva |
| 8 | Dual-role / PWA remanentes | 0 | Revisar | Auth | Sin regresión staff |
| 9 | Promote integration → main | 1–8 go/no-go | — | Suite e2e staging | Autorización lanzamiento |
| 10 | Producción | 9 | — | Runbook | **Solo con OK explícito** |

### 4.2 Imprescindible pilotos diciembre vs aplazable

**Imprescindible (o con workaround documentado)**

- STAGING estable + QA física de lo ya desplegado.
- Alta/gestión farmacia piloto **sin** trial automático.
- Presupuesto + PDF usable en demo.
- Contrato **borrador** (v1 OK; firma OFF).
- Emails dry-run / allowlist / `[PRUEBA STAGING]`.
- Pedidos QR/kiosko + token seguimiento.
- APK TEST instalable (0.2.17/0.2.18 según kit).

**Aplazable / posterior a pilotos**

- Cartera completa + consentimientos + historial.
- Menú SA reorg “IA §1.8” completa + rentabilidad.
- Integración total CIMA (si no cabe el rebase antes de demos).
- FF-MARCO-v4 firmable + ReBoTech real.
- Expediente satélites, fianza/tesorería, justificantes.
- Push recogida / claim atómico E2 completo.
- Asistente con consultas sanitarias reales post-privacidad.

### 4.3 Pruebas de regresión transversales (antes de cada merge grande)

1. Login SA / Owner / Soporte / Cliente.  
2. `/farmacias` alta sin trial.  
3. Presupuesto → PDF → email dry-run.  
4. Contrato borrador → vista / PDF no firmable.  
5. Catálogo QR invitado → `/o/{token}`.  
6. Pedido kiosko ticket.  
7. Campana notifs (sin beep histórico).  
8. Asistente `/e` texto (gates).  
9. Inventario kioskos lectura soporte.  
10. Aislamiento multifarmacia.

### 4.4 Worktrees a archivar mentalmente (no borrar sin autorización)

Stale en `ab5ab4d` o ya absorbidos: `commercial-contracts-v1` (tip viejo), `catalog-import-template`, `fix-quote-print` (salvo spike PDF), `pharmacy-lifecycle-directory`, muchos QR/SA antiguos. Conservar como referencia; cherry-pick selectivo desde tronco.

---

## 5. Actualización de planificación (sin aceptación inventada)

Respecto a `PLAN_MAESTRO_CONSOLIDACION_FARMAFACIL.md` (24–27/11):

| Afirmación antigua | Estado 02/12 |
|--------------------|--------------|
| Última mig INT = 104; no aplicar 105 | **Obsoleto** — tip staging tiene 105–108 y 119–122 |
| Asistente multicanal «no implementado» (§1.9) | **Código+deploy STAGING** — **aceptación manual no cerrada** → no dar por OK piloto |
| Menú SA reorg no implementado | Agrupación+estética parcial **sí**; acordeón+hub CIMA+Cartera **no** |
| PDF Chromium timeouts | Mitigación API `/api/commercial/quote-pdf` desplegada — **pendiente prueba autenticada** |
| Tronco = integration/farmafacil-release + #28 | De facto el tip operativo es **assistant-multichannel-dictation / staging Vercel** |

**No se marca como aceptado:** PDF, sonido, CIMA, Cartera, v4 jurídica, ni promoción a producción.

---

## 6. Restricciones reafirmadas

Esta auditoría **no autoriza**: merge, push, deploy, migraciones, modificación de código de producto, eliminación de ramas, cambios en producción, consumo de APIs de pago, ni alteración de datos QA.

**Esperar autorización** para la siguiente entrega de consolidación.
