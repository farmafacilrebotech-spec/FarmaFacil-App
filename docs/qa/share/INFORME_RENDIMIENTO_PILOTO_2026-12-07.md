# INFORME — Optimización de rendimiento (piloto 15/12)

**Fecha:** 07/12/2026  
**Entorno:** STAGING únicamente (`dazfdcjscnpfvhcyjddt` / `farmafacil-staging`)  
**Rama:** `perf/global-optimization-2026-12-02`  
**Región:** `dub1` (conservada; `x-vercel-id: cdg1::dub1::…`)  
**APK:** no regenerada (impresora = bridge Android; no Chromium PDF)

## Causas raíz (antes)

| # | Causa | Impacto |
|---|--------|---------|
| 1 | Middleware `getUser()` en cada hit `/k/*` | +Auth RTT en WebView fría |
| 2 | Validate sesión + `last_seen` en cada navegación | Escrituras DB innecesarias |
| 3 | Home context + resolve entrypoint secuenciales | +1 RTT en arranque |
| 4 | Iconos PNG bienvenida ~1,3 MB | LCP / hidratación lenta |
| 5 | Búsqueda kiosko sin `offset`/`has_more` | Primera página corta sin “Más” |
| 6 | Ticket: create + `getOrder` | +1 RPC en checkout |
| 7 | Poll consultas secuencial + badge duplicado | Carga panel/asistente |
| 8 | PDF comercial regenerado siempre | Cold Chromium en cada descarga |

## Correcciones (prioridad → impacto)

| Prio | Commit | Qué |
|------|--------|-----|
| P0 | `b5bd958` | Skip Auth en `/k` `/q` `/o`; `React.cache` sesión/home; `last_seen` solo en bienvenida |
| P0 | `59c6ab7` | Iconos WebP (~5–18 KB) + PNG 256px; priority solo 1ª fila |
| P0 | `9d71389` | Mig **130** `p_offset`/`has_more` + trigram; UI «Más resultados» (sin tope 150) |
| P1 | `1d15f61` | PDF storage hit + launch mutex; poll paralelo + visibility; checkout sin getOrder; badge sin doble poll |

**Mig 130** aplicada en STAGING (`ff_kiosk_search_products_v1(text,text,int,int)`).

**Conservado:** catálogo público sin precios; filtros medicamentos 126; auth/RLS/multifarmacia; reglas precios/pedidos/devoluciones/impresión; sin CIMA/Cartera/main/prod.

## Deploy STAGING

- Preview: `https://farmafacil-staging-p7zp6n0v6-pilars-projects-4b376277.vercel.app`
- Alias: `https://farmafacil-staging.vercel.app` → `dpl_E28RZ55MrHypqyiZgD8MyjYb2v8v`
- Rama remota: `origin/perf/global-optimization-2026-12-02`

## Tiempos ANTES / DESPUÉS

Probe `staging-perf-probe.mjs` (n=5, sin cookie kiosko) + curls. Región verificada `cdg1::dub1`.  
ANTES = baseline informe 02/12 (pre-ola). DESPUÉS = 07/12 post-alias.  
WebView física e impresora: checklist manual (impresión ≠ servidor).

| Operación | ANTES p50 | DESPUÉS p50 | DESPUÉS p95 | Notas |
|-----------|-----------|-------------|-------------|--------|
| Región | dub1 | **dub1** | — | Conservada |
| GET `/login` | 191 ms | **177 ms** | 1252 (cold) | Estable |
| GET `/k` (sin sesión) | 185 ms | **240 ms** | 271 | HTML “no vinculada”; sin Auth getUser |
| GET `/e/…/catalogo` | 532 ms | **187 ms** | 443 | Público sin precios |
| GET `/e/…` home | 380 ms | **151 ms** | 160 | |
| Assets bienvenida | ~1,3 MB PNG | **~48 KB WebP** | — | 200 OK en staging |
| Búsqueda kiosko | 40 fijas | **40 + has_more** | — | Mig 130; sin tope 150 |
| Checkout ticket | 2 RPC | **1 RPC** | — | create + carrito local |
| PDF comercial warm | Chromium | **storage hit** | — | `X-Pdf-Cache` |
| Poll asistente | secuencial | **paralelo + hidden** | — | |
| Badge consultas | doble poll | **1 en /consultas** | — | |

**Kiosko físico / impresión:** no medido en este bloque (requiere tablet). Latencia de impresora no se atribuye al servidor.

**Nota:** TTFB `/k` sin cookie es comparable al baseline; la ganancia principal en WebView es assets (−1,2 MB), menos escrituras `last_seen`, menos Auth RTT en rutas emparejadas y −1 RPC en checkout. Validar E2E en tablet con checklist.

## Tests

- `node --test lib/kiosk/kiosk-catalog-migration-130.test.ts` (PASS)
- Regresión estática mig 126 (PASS)
- Manual: checklist abajo

## Checklist manual reducido (Pilar)

1. Staging `https://farmafacil-staging.vercel.app` — región `dub1` en headers.
2. Kiosko web: bienvenida carga iconos WebP; navegar catálogo → carrito → pedido → ticket (sin APK).
3. Búsqueda «Sesderma» / marca larga: resultados más allá de 40 vía «Más resultados»; sin medicamentos.
4. Catálogo público `/e/.../catalogo`: **sin precios**.
5. Pedido ordinario vs presupuesto expreso (sin regresión 128/129).
6. `/o/[token]` poll ~4 s; precios orientativos coherentes.
7. PDF presupuesto comercial: 2ª descarga rápida (`X-Pdf-Cache: hit`).
8. Asistente: abrir consulta; pestaña oculta no dispara poll agresivo.
9. Panel farmacia/SuperAdmin: login y listados OK (sin debilitar permisos).
10. Kiosko físico (si disponible): medir arranque/impresión; **no** atribuir latencia de impresora al servidor.

## Fuera de alcance

Maestro CIMA, Cartera, main, producción, nueva APK.
