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

Fuente: `node scripts/staging-perf-probe.mjs --auth --set-temp-password` · Mac ES · 2026-12-02.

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

## 5. Medición DESPUÉS

Rellenar tras deploy `dub1` con el mismo probe:

```bash
node scripts/staging-perf-probe.mjs --auth --set-temp-password | tee /tmp/ff-perf-after.jsonl
```

Verificar `region":"dub1"` en muestras públicas.

| Operación | ANTES p50 | DESPUÉS p50 | Mejora % | Objetivo |
|-----------|-----------|-------------|----------|----------|
| `/login` | 191 | _TBD_ | | ≤3 s login E2E |
| `/e/catalogo` | 532 | _TBD_ | | ≤2 s |
| Auth password | 275 | _TBD_ | | ≤3 s |
| products ≤150 | 2322@500 | _TBD@150_ | | ≤2 s catálogo |
| commercial parallel | 168 | _TBD_ | | — |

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
node scripts/staging-perf-probe.mjs --auth --set-temp-password
# Browser: login owner lab → dashboard → pedidos → catálogo; DevTools Network/LCP
```

**iPhone (Safari)**  
Abrir https://farmafacil-staging.vercel.app/e/2mo6cq0yjss6ratr/catalogo · anotar segundos hasta fichas interactuables · pedido invitado · asistente sugeridas.

**Kiosko**  
APK TEST 0.2.18 sin regenerar · emparejar staging · catálogo/pedido smoke · menú diagnóstico perf (5 toques) si disponible.

---

## 8. Commit / deploy

- Commit: _(rellenar)_  
- Deploy STAGING: _(rellenar)_ · alias https://farmafacil-staging.vercel.app  
- Esperar `x-vercel-id: …::dub1::…`
