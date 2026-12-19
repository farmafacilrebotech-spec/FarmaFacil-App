# Informe rendimiento global — STAGING 02/12/2026

**Rama:** `perf/global-optimization-2026-12-02` (desde tip STAGING `1465897`)  
**Base diagnóstica reutilizada:** ENTREGA 1B.1 (`docs/qa/share/ENTREGA_1B1_MEDICION_RENDIMIENTO_2026-11-24.md`) + auditoría 2026-10-21.  
**Alcance:** solo STAGING. Sin prod, sin APK prod, sin CIMA/Cartera, sin IA de pago.

---

## 1. Hallazgos previos (no repetidos)

| Fuente | Conclusión vigente |
|--------|-------------------|
| ENTREGA 1B.1 | Functions Vercel en **iad1** vs Supabase **eu-west-1** → RTT trasatlántico por query |
| 1B.1 | Auth/RBAC repetido; catálogo sin paginación SQL; kiosko force-dynamic |
| Probe 02/12 | Sigue `x-vercel-id: cdg1::iad1::…` en vivo |
| SQL | Farmacia Fase7 tiene **2101** productos — listar todos era prohibitivo |

---

## 2. Medición ANTES (iad1 + tip estabilización)

Fuente: `node scripts/staging-perf-probe.mjs --auth` · Mac ES · 2026-12-02.  
**Nota:** `--set-temp-password` quedó **deshabilitado** (alteraba el kit QA). Auth vía magiclink sobre `perf.probe.074@farmafacil.test`.

| Operación | p50 (ms) | p95 (ms) | Notas |
|-----------|----------|----------|-------|
| GET `/login` | 191 | 298 | Fn **iad1**, cache MISS |
| GET `/k` | 185 | 200 | iad1 |
| GET `/e/…/catalogo` | 532 | 645 | iad1 · SSR catálogo |
| GET `/e/…` home | 380 | 408 | iad1 |
| Auth `signInWithPassword` | 275 | 336 | directo a Supabase EU |
| DB profile | 94 | 175 | Mac→EU |
| DB memberships | 95 | 103 | |
| DB commercial parallel | 168 | 260 | 3 queries en paralelo |
| DB products 500 filas | **2322** | **2391** | evidencia de payload |
| DB orders 80 | 191 | 198 | |

**Floor estimado layout `/f/[id]` (ANTES, secuencial auth+comercial):**  
~ profile + memberships + pharmacy + sub + trial + auth prefs write ≈ **0,7–1,2 s** solo DB desde EU; desde Function iad1 añadir ~80–150 ms/RTT → **1,5–3,5 s** percibidos (alineado 1B.1).

---

## 3. Causas (con evidencia)

1. **Región Vercel iad1 ↔ Supabase eu-west-1** — header `cdg1::iad1` en todas las muestras.  
2. **Catálogo sin límite** sobre 2101 SKUs — timeout percibido / multi-segundo.  
3. **Auth/RBAC/comercial secuenciales y sin `cache()` en resolveAppAccess / membership / commercial gate** — RTTs repetidos en layout+página.  
4. **UPDATE `last_pharmacy_id` en cada navegación** aunque no cambie.  
5. **Sin `loading.tsx`** — sensación de bloqueo aunque el shell podría mostrarse.  
6. **Polling ops 15 s × 2 componentes** (campana + badge).

---

## 4. Correcciones aplicadas

| Cambio | Archivo / config | Riesgo |
|--------|------------------|--------|
| `regions: ["dub1"]` (Dublin, afinidad eu-west-1) | `vercel.json`, `vercel.staging.json` | Bajo · solo staging project |
| `cache()` + Promise.all en acceso app / membership / invites / platform RBAC | `lib/auth/access.ts`, `platform.ts`, `invitations.ts` | Bajo · misma semántica |
| Commercial gate en paralelo + `cache()` | `lib/pharmacies/commercial-access.ts` | Bajo |
| Skip write `last_pharmacy_id` si igual | `lib/pharmacies/tenant.ts` | Bajo |
| Layout tenant: commercial ∥ tenant context | `app/f/[pharmacyId]/layout.tsx` | Bajo |
| Catálogo: limit default 150, sin description en listado | `lib/pharmacies/products.ts` | Medio-bajo · UI debe paginar >150 (pendiente) |
| Orders en paralelo en ficha SA | `app/(app)/farmacias/[id]/page.tsx` | Bajo |
| `loading.tsx` farmacia / SA / `/e` | app/**/loading.tsx | Solo UX inmediata |
| Poll ops 15s → 30s | `ops-notifications-shared.ts` | Bajo |
| Probe reproducible | `scripts/staging-perf-probe.mjs` | — |

**No hecho (requiere más diseño / autorización):** FTS/trigram, paginación UI completa del catálogo SA, unificar poller campana+badge, Chromium PDF cold-start dedicado, APK.

---

## 5. Medición DESPUÉS (deploy `dpl_7pyXcnGxv1cwUycGxpzstKQ74x9N`)

Verificado: `x-vercel-id: cdg1::dub1::…` en 5/5 samples.

| Operación | ANTES p50 | DESPUÉS p50 | Mejora | p95 DESPUÉS | Objetivo |
|-----------|-----------|-------------|--------|-------------|----------|
| GET `/login` | 191 | **176** | **−8 %** | 391 (cold) | ≤3 s E2E |
| GET `/k` | 185 | **119** | **−36 %** | 138 | ≤1 s nav |
| GET `/e/…/catalogo` | 532 | **200** | **−62 %** | 928 (1ª cold) | ≤2 s |
| GET `/e/…` home | 380 | **161** | **−58 %** | 163 | ≤2 s |
| Auth password | 275 | **195** | **−29 %** | 234 | ≤3 s |
| DB commercial ∥ | 168 | 168 | 0 % (Mac→EU) | 260 | — |
| SQL `LIMIT 150` (psql) | — | **22 ms** | — | — | evidencia: cuello no es SQL |

**Nota productos PostgREST desde Mac:** ~2,3 s tanto a 150 como a 500 filas → latencia cliente/RLS/HTTP, no el plan SQL (22 ms en DB). Desde Function `dub1` el RTT a eu-west-1 cae; el HTML `/e/catalogo` ya refleja la mejora (−62 %). Pendiente: índice `(pharmacy_id, name)` (hoy el índice es `lower(name)`) y paginación UI >150.

---

## 6. Objetivos vs realidad

| Objetivo | Estado |
|----------|--------|
| Respuesta visual 100–300 ms | `loading.tsx` + región; medir en browser |
| Navegación ~1 s | Esperada tras dub1 + cache; validar `/f/.../dashboard` |
| Catálogo 2 s | Limit 150 mitiga 2101 SKUs; falta UI paginada para ver el resto |
| Login 3 s | Auth EU ~0,3 s; HTML post-login depende de destino |
| PDF 5 s | Sin cambio Chromium en este bloque |
| Asistente inicio 3 s | Sin OpenAI en staging = FAQ local; no medir IA de pago |

---

## 7. Cómo repetir pruebas

**Mac**

```bash
cd .worktrees/integration-staging-merge
node scripts/staging-perf-probe.mjs
node scripts/staging-perf-probe.mjs --auth
# Browser: login owner lab (E2E_PASSWORD) → dashboard → pedidos → catálogo; DevTools Network/LCP
# Nunca usar --set-temp-password (deshabilitado; rompía kit QA).
```

**iPhone (Safari)**  
Abrir https://farmafacil-staging.vercel.app/e/2mo6cq0yjss6ratr/catalogo · anotar segundos hasta fichas interactuables · pedido invitado · asistente sugeridas.

**Kiosko**  
APK TEST 0.2.18 sin regenerar · emparejar staging · catálogo/pedido smoke · menú diagnóstico perf (5 toques) si disponible.

---

## 8. Commit / deploy

- Rama: `perf/global-optimization-2026-12-02`
- Commit: `ef8d7f4` (+ docs/probe menores si aplican)
- Deploy STAGING: `dpl_7pyXcnGxv1cwUycGxpzstKQ74x9N` · https://farmafacil-staging.vercel.app
- Región viva: **dub1** (confirmado)

## 9. Pendiente / autorización

| Ítem | Motivo | Acción |
|------|--------|--------|
| Índice `(pharmacy_id, name)` | ORDER BY name no usa `lower(name)` | Solicitar OK mig staging |
| Paginación UI catálogo SA | Solo se listan 150 de 2101 | Diseño + UX |
| Unificar poller campana/badge | 2 timers | Refactor menor |
| PDF Chromium cold | Objetivo 5 s | Bloque aparte |
| Medición browser autenticada LCP | Probe HTML público + DB auth | Manual iPhone/Mac DevTools |

## 10. Regresión rápida

- Login owner lab → `/f/…/dashboard` y `/pedidos` cargan  
- Catálogo QR invitados interactuable  
- Pedidos: listado/detalle (migs 123 intactas)  
- Consultas: formularios/permisos sin cambios de RLS  
- Stock no bloqueante / sin claim por teléfono: sin tocar
