# Plan de cierre QA y lanzamiento piloto — 15/12/2026

**Fecha documento:** 06/12/2026  
**Objetivo inamovible:** 15/12/2026 inicio piloto farmacia real  
**Checklist QA:** [QA-01…QA-150 (Google Sheet)](https://docs.google.com/spreadsheets/d/12SgU5n9gbd1zLdyD6W_YbdNwnSf_hh1AQfy9tAi9EbY/edit#gid=91842023) · pestaña «QA — Segunda ronda»  
**Restricciones:** sin prod sin autorización · sin migs en prod · sin CIMA integrado · sin OpenAI de pago · sin emails/WhatsApp/cobros reales · firma contractual bloqueada · APK solo si justificado

> **Nota Sheet:** la exportación CSV del Sheet requiere sesión Google; la clasificación de este documento se basa en el Sheet enlazado + kits/informes locales + comprobaciones técnicas ejecutadas. Pilar puede marcar casillas en el Sheet al validar.

---

## 1. Estado real de entornos

### 1.1 STAGING (activo)

| Campo | Valor |
|-------|-------|
| App | https://farmafacil-staging.vercel.app |
| Proyecto Vercel | `farmafacil-staging` (`prj_lKBTzanBx9CVrzqQTvWhRXg2wYCj`) |
| Rama worktree | `perf/global-optimization-2026-12-02` |
| HEAD worktree (09/12) | `c810d6c` — historial pedidos + Mis compras (mig **132**) |
| Deploy READY notificaciones 09/12 | `dpl_6Sf5Gma7DeRBDo6QeSHp4BNrWATi` · SHA `b132550` · mig **131** |
| Deploy READY historial 09/12 | `dpl_6LgH2VLtFFY9N8Vd4UNwqK5nuXyR` · SHA `c810d6c` · mig **132** → https://farmafacil-staging.vercel.app |
| Deploy READY con fixes bloque 1 | `dpl_FhpzqFuxbYZRq6Jco17d27USZkVa` (histórico) |
| Deploy READY P0 catálogo/pedidos 06/12 | `dpl_8dHaNZ2qKSK8szrPVZo21TwqMUDv` · SHA `7649a09` · mig **126** aplicada |
| Deploy READY P0 precios/nav/poll 07/12 | `dpl_7DExZLCFMHWJko95Rk9o6dQ8CLr7` · SHA `9d7fecd` · mig **127** aplicada |
| Deploy rendimiento 2 (previo) | `dpl_tsZof7uvWbqmX5MNKH3mYQNcVLKs` (`2fe6406`) |
| Región | `dub1` (`vercel.json`) |
| Supabase | `dazfdcjscnpfvhcyjddt` (≠ producción) |
| Protección | Deployment Protection puede devolver 403 sin bypass Vercel |

**Migraciones en tip (archivos ≥105):** `105`–`108`, `119`–`132` (+ notes).  
**Aplicadas en DB staging:** `123`–`132` (+ cadena pedidos/asistente; **132** detalle + Mis compras).  
**Pendiente / no aplicar aquí:** paquete CIMA 107–119 del worktree maestro (colisión HARD; ver matriz).

### 1.2 Producción

| Campo | Valor |
|-------|-------|
| Proyecto Vercel principal | `farmafacil-app` (`prj_ezYhkMp2xjm2S5NJs1NO5z5mfMLB`) |
| Alias | https://app.farmafacil.solutions · `farmafacil-app.vercel.app` |
| Último deploy prod READY | `dpl_CEYfKhTqibaKiQBXsq7ZT3kTduj1` · SHA `53e0512a` · *Emails Fase B* (PR #25) · región **`iad1`** |
| `origin/main` | coincide con prod (`53e0512`); tip local `main` puede ir detrás |
| Despliegues piloto | **No autorizados** aquí · ventana 13–14/12 solo con OK por bloque |

Prod incluye emails Fase B, logos listado, docs PR26. **No** paridad con STAGING (123/124, dub1, paginación, poll unificado, PDF reuse, deep-link pedidos, labels cliente).  
`HISTORIAL_VERSIONES.md` puede marcar Emails #25 como no publicado: **desactualizado** frente a Vercel prod.

### 1.3 CIMA local (aislado)

| Campo | Valor |
|-------|-------|
| Worktree | `FarmaFacil-App-catalogo-maestro-cima` · rama `feature/catalogo-maestro-cima` |
| URL | http://127.0.0.1:3080 |
| DB | `farmafacil_cima_a1` · contenedor `ff-cima-catalog-a1` · puerto `54540` |
| Login SA | `superadmin.cima.a4@farmafacil.local` (no `cima.a4@…`) |

**Separación confirmada:** STAGING ≠ prod ≠ CIMA:3080.

### 1.4 Funcionalidades STAGING que no deben perderse

- Pedidos invitados + token `/o/{token}` (migs 122/123)  
- Consultas portal + digest extensions (124)  
- FarmaBot FAQ / sugeridas  
- Región dub1 + cache auth/tenant  
- Paginación servidor catálogo + total + búsqueda global  
- Poll ops unificado + focus/visibility  
- PDF Chromium reuse  
- Stock no bloqueante · sin claim teléfono  

---

## 2. Clasificación QA (segunda ronda / bloque prioritario)

Leyenda: **S** superada con evidencia · **PM** pendiente manual · **PA** pendiente automatizable · **F** fallo confirmado · **B** bloqueada · **A** aplazable post-piloto

### 2.1 Prioridad 6–7/12 — QA-118…QA-124 + QA-150 (cliente / pedidos / seguimiento)

| ID | Tema | Clasificación | Evidencia / acción |
|----|------|---------------|-------------------|
| QA-118 | Catálogo móvil / búsqueda / precios coherentes | **PM** (fix 06–08/12) | Búsqueda servidor + exclusión Rx (126). Precios orientativos vs confirmados + precarga panel (127, 07/12). **08/12 OG cerrado:** títulos dinámicos + miniatura circular v2 (sin og:image WA elimina preview). Informes `INFORME_P0_PRECIOS_NAV_POLL_2026-12-07.md`, `INFORME_OG_WHATSAPP_O_Q_2026-12-08.md`, `INFORME_OG_WHATSAPP_CIERRE_2026-12-08.md` |
| QA-119 | Asistente chips / botones visibles | **PM** (fix parcial) | Chips mobile wrap sin truncate; validar visual |
| QA-120 | Pedidos panel: apertura, nav listado, estados | **PM** (fix 07/12) | Cabecera inmediata; menú Pedidos/`?order=` vuelve al listado; texto preparing sin 2ª aceptación; poll `/o` 4 s. Validar detalle→listado y latencia estado. |
| QA-121 | Estados técnicos no visibles al cliente | **S** (unit) / **PM** (UI) | `orderStatusLabel('request_pending')` → «Pendiente de confirmar»; tests 13+ |
| QA-122 | Precios desconocidos ≠ Gratis/0 € | **S** (unit) / **PM** | `price-display` + `public_qr-display`: 0 sin confirmación = pendiente |
| QA-123 | Seguimiento QR invitado `/o` | **PM** | Flujo implementado; smoke manual P1–P7 kit estabilización |
| QA-124 | QR / Mis pedidos se actualizan tras cambios | **S** / **PM** | `/o` + Mis pedidos poll 4s; avisos listo/expreso (mig 131); deploy `dpl_6Sf5Gma7…`. Validar PWA visible |
| QA-139 | Campana farmacia + sonido nuevos pedidos | **S** / **PM** | Causa: sonido off + Autoplay. Fix on+resume+Probar+anti-dupe; `dpl_6Sf5Gma7…`. Validar #0214 |
| QA-149 | Vercel Toolbar en STAGING | **S** | `VERCEL_PREVIEW_FEEDBACK_ENABLED=0` en farmafacil-staging (prod+preview+dev). Sin CSS. Prod sin flag/toolbar |
| QA-150 | Aislamiento multifarmacia carrito/catálogo/pedidos | **PM** | Dos farmacias activas preparadas (§5) |
| QA-151 | Pedidos históricos: detalle autenticado | **S** / **PM** | Tarjetas → `/cuenta/pedidos/[id]`; RPC `ff_get_my_customer_order_v1` (auth.uid, sin token `/o` ni teléfono). Mig **132**. Validar nov/antiguos |
| QA-152 | Mis compras (historial global) | **S** / **PM** | `/cuenta/compras` entre pedidos y consultas; delivered+paid/waived/refunded; filtros (periodo **Todo**); netos; tarjetas unificadas. Mig **132**+**133** |
| QA-153 | Chrome unificado área cliente | **S** / **PM** | `CustomerAppShell` + nav inferior en catálogo/cuenta/farmacias/pedidos/compras/consultas/perfil/direcciones; `/o` `/q` solo visual. Informe unificación 09/12 |
| QA-154 | Volver a solicitar (compra recurrente) | **S** / **PM** | Mis compras → elegibilidad RPC + carrito público; sin cobro/pedido/precio histórico; conflicto multifarmacia; mig **133** |

### 2.2 Resto QA-01…QA-150 (resumen operativo)

| Grupo | Clasificación inicial | Notas |
|-------|----------------------|-------|
| Históricas reagrupadas ya OK en kits estabilización/perf | **S** o **no repetir** si evidencia en Sheet | Marcar en Sheet; no rehacer login genérico / grants SELECT si ya PASS |
| Roles / RLS / multifarmacia | **PM** + **PA** | Día 8/12 |
| Asistente / consultas / dictado | **PM** | Día 9/12 · sin OpenAI de pago |
| Catálogo paginación / PDF comercial | **S** parcial + **PM** | Día 10/12 |
| Kiosko físico / tickets / material | **PM** / **A** | Día 11/12 · APK 0.2.18 existente |
| Firma contractual / cobros / WhatsApp real | **A** / bloqueado | Política vigente |

**No se marca PASS manual solo por código.**

---

## 3. Comprobaciones técnicas ejecutadas (06/12)

| Comprobación | Resultado |
|--------------|-----------|
| Kit QA login (7 usuarios E2E, sin rotar passwords) | **OK** todos |
| Unit `public-order-view` + `public-qr-display` (+ related) | **33 pass / 0 fail** |
| Deep-link notificaciones `?order=` | **Fix aplicado** en panel pedidos |
| Labels cliente `request_pending` | **Fix aplicado** |
| Overflow `/e` + chips asistente | **Fix aplicado** |
| Build tsc completo / Playwright E2E suite | **Pendiente** en ventana 6–7 (PA) |
| Sheet CSV automatizado | **No** (401 Google) — clasificación vía Sheet manual + kits |
| Staging HTTP público | 403 con Deployment Protection (usar login Vercel / sesión) |

### 3.1 Incidencias bloque 1 — estado

| Incidencia | Estado |
|------------|--------|
| Desbordamiento horizontal iPhone | **Mitigado en código** · falta PASS Safari manual |
| Botones asistente cortados | **Mitigado en código** · falta PASS visual |
| Lentitud abrir pedidos | **Parcial** (UX inmediata) · medir en STAGING caliente |
| `request_pending` visible al cliente | **Corregido** (unit + UI) |
| Gratis / 0 € indebido | **Reglas unit OK** · validar ticket/confirmación manual |
| Seguimiento QR invitados | **Implementado** · kit P1–P7 pendiente Pilar |
| Actualización QR post entrega/devolución | **Poll unit OK** · validar en `/o` |
| Notificación → pedido concreto | **Corregido** deep-link |
| Aislamiento multifarmacia | **Pendiente prueba manual** con 2 farmacias |

---

## 4. Pruebas manuales reducidas para Pilar (bloque 6–7/12)

Contraseñas: kit habitual (`.env.e2e.local`) · **no** listadas aquí.

### Farmacias

| Alias | Nombre | pharmacy_id | publicId | Catálogo QR |
|-------|--------|-------------|----------|-------------|
| **A · Fase7** | TEST Fase7 QR Requests 20261021 | `98ea2742-5b57-4271-8448-b132cae70598` | `2mo6cq0yjss6ratr` | `/e/2mo6cq0yjss6ratr/catalogo` |
| **B · Piloto** | Farmacia Piloto Integral | `f55f94af-2d0f-424b-81d3-a4f687abd495` | `8132f4yiijl5igfr` | `/e/8132f4yiijl5igfr/catalogo` |

Ambas `active`. Staging 1 queda `pending_setup` (dual); no usar como piloto visual.

### Matriz de pruebas (resultado esperado)

| # | Usuario | Enlace | Instrucciones | Esperado |
|---|---------|--------|---------------|----------|
| M1 | Anónimo Safari iPhone | https://farmafacil-staging.vercel.app/e/2mo6cq0yjss6ratr/catalogo | Abrir sin pinch-zoom forzado; recorrer categorías | Sin scroll horizontal de página; chips usables |
| M2 | Anónimo | mismo | Añadir 2 productos precio 0/consultar; enviar solicitud | Confirmación: estado **no** snake_case; importe «pendiente…» **no** «Gratis» |
| M3 | Anónimo | botón Consultar mi pedido / enlace `/o/…` | Abrir seguimiento; dejar pestaña 30 s | Estado legible; tras cambio en panel, refresco ≤20 s |
| M4 | Owner `catalog.owner.074@…` | `/f/…98ea…/pedidos` | Crear pedido M2; abrir campana → aviso | Clic abre **ese** pedido (detalle), no solo listado |
| M5 | Owner | detalle pedido M2 | Valorar líneas → preparing → ready → delivered; mirar `/o` | `/o` refleja estados; post-delivered sigue actualizando si hay devolución |
| M6 | Anónimo | catálogo **B** Piloto | Añadir al carrito; **sin** enviar, abrir catálogo **A** en otra pestaña | Carritos/catálogos no se mezclan |
| M7 | Dual `catalog.dual.074@…` | login → selector farmacia | Entrar Fase7 vs Staging1 | Roles distintos; sin datos cruzados |
| M8 | Cliente `cliente.test3070@…` | Mis pedidos / consultas | Ver etiquetas estado | Sin códigos técnicos |
| M9 | Owner | Asistente móvil/sheet sugeridas | Leer chips FAQ | Textos completos, no cortados |
| M10 | Owner | Abrir 5 pedidos seguidos | Cronómetro percibido | Cabecera inmediata; detalle &lt; ~2 s en caliente |

### No repetir (si ya PASS en Sheet / estabilización)

- Login genérico kit (reverificado 06/12 OK)  
- GRANT SELECT pedidos / guest token is_active (123)  
- Digest consultas extensions (124)  
- Región dub1 header  
- Paginación catálogo total 2101 (probe)  
- PDF warm &lt;1 s (probe)  

---

## 5. Calendario (sin cambios)

| Fechas | Foco |
|--------|------|
| 6–7/12 | Cliente, pedidos, seguimiento, móvil ← **en curso** |
| 8/12 | Roles, permisos, seguridad |
| 9/12 | Asistente, consultas, dictado |
| 10/12 | Catálogo, rendimiento, docs comerciales |
| 11/12 | Kiosko físico, tickets, material, alta piloto |
| 12/12 | Cierre técnico / go-no-go |
| 13–14/12 | Despliegues progresivos **solo con autorización** |
| 15/12 | Piloto |

---

## 6. Próximos pasos inmediatos (Cursor)

1. Commit + deploy STAGING de fixes bloque 1 (§3.1).  
2. Playwright smoke `/e` + `/o` + deep-link pedidos (PA).  
3. Tras PASS manual M1–M10, marcar QA-118…124/150 en Sheet.  
4. Día 8: batería RLS/roles automatizable + kit manual Pilar.

---

## 7. Decisiones explícitas

- **No** prod / **no** migs prod / **no** CIMA merge / **no** OpenAI pago / **no** envíos reales.  
- CIMA:3080 permanece intacto y separado.  
- Passwords kit QA **no** rotadas en esta sesión.
