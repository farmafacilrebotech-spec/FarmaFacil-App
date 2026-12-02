# Segunda entrega — cierre de rendimiento (STAGING)

**Fecha:** 02/12/2026  
**Rama:** `perf/global-optimization-2026-12-02`  
**Base:** informe 1 (`INFORME_RENDIMIENTO_GLOBAL_2026-12-02.md`) + ENTREGA 1B.1  
**Sin:** prod, APK prod, rotación de passwords QA, CIMA/Cartera, IA de pago.

---

## 1. Catálogo — paginación servidor

| Requisito | Implementación |
|-----------|----------------|
| Paginación real | `listPharmacyProducts` con `count: 'exact'`, `page`/`pageSize` (default 50, max 100) |
| Búsqueda sobre catálogo completo | Filtros `q`/`category`/`status` en PostgREST antes del `range` |
| Total visible | UI: «N resultados (catálogo completo) · página X / Y» |
| Acceso a todos | Navegación Anterior/Siguiente + búsqueda; import usa `listPharmacyProductIdentities` (páginas de 1000) |
| Stock no bloqueante | Sin cambios de política |
| Catálogo maestro | Sin tocar rama/maestro; solo listado farmacia |

Archivos: `lib/pharmacies/products.ts`, `pharmacy-catalog-view.tsx`, `catalogo/actions.ts` (`searchPharmacyCatalogAction`).

---

## 2. Índice `(pharmacy_id, name)`

| Plan | Antes | Después (mig 125) |
|------|-------|-------------------|
| EXPLAIN `ORDER BY name LIMIT 50` | Seq Scan + sort **2.67 ms** | **Index Scan** `pharmacy_products_pharmacy_name_sort_idx` **0.08 ms** |
| Índice `lower(name)` | No usable para `ORDER BY name` | Conservado |

Migración aplicada en DB staging: `125_pharmacy_products_name_sort_idx_v1.sql`.  
No se eliminó ningún índice.

---

## 3. Polling unificado

- `OpsNotificationsProvider`: **una** llamada a `getPharmacyOpsNotificationSnapshotAction`.
- Campana + badge consumen el mismo snapshot.
- Poll solo con `document.visibilityState === 'visible'`.
- Refresh inmediato en `focus` y al volver a visible.
- Intervalo: 30 s (entrega 1).

---

## 4. PDF frío

- Reuso de Chromium en `globalThis.__ffPdfBrowserSlot` dentro del mismo isolate (Fluid/warm).
- Relanzamiento único si el browser reutilizado falla.
- Plantillas/permisos/legales: sin cambio de contenido.
- **Límite:** el primer hit en isolate frío sigue pagando launch; siguientes en el mismo isolate bajan.

---

## 5. Mediciones (sin rotar passwords)

Probe: `node scripts/staging-perf-ux-probe.mjs` (magiclink admin → sesión; cookies Next vía action_link cuando aplica).

### 5.1 ANTES (referencia entrega 1 · iad1 / tip estabilización)

| Operación | p50 (ms) | p95 (ms) | Fuente |
|-----------|----------|----------|--------|
| GET `/login` | 191 | 298 | informe 1 |
| GET `/e/…/catalogo` | 532 | 645 | informe 1 |
| DB products 500 filas | 2322 | 2391 | informe 1 |
| DB orders 80 | 191 | 198 | informe 1 |
| Catálogo UI | truncado a 150 | — | pérdida de acceso |

### 5.2 DESPUÉS (cierre 2 · dub1 + paginación + poll + PDF reuse)

| Operación | p50 | p95 | Notas |
|-----------|-----|-----|-------|
| _(rellenar tras probe post-deploy)_ | | | |

HTML autenticado `/f/…` y PDF presupuesto: probe intenta cookies magiclink; completar LCP en browser si status≠200.

---

## 6. Preparación despliegue progresivo (no prod aún)

| Bloque | Contenido | Independiente de features | Dependencias | Riesgo | Pruebas regresión | Rollback |
|--------|-----------|---------------------------|--------------|--------|-------------------|----------|
| **A · Región** | `vercel.json` `regions: ["dub1"]` | Sí | Proyecto Vercel EU | Bajo | `/login`, `/e/catalogo` header `::dub1::` | Quitar regions / redeploy iad1 |
| **B · Código perf** | cache/auth, loading, poll unificado, PDF reuse, paginación UI | Sí (tras A) | Ninguna mig nueva | Medio-bajo | Login→dashboard, catálogo pág 2+, campana/badge, PDF presupuesto | Redeploy tip previo |
| **C · Migraciones** | `123`–`124` (fixes), `125` (índice sort) | `125` sí; 123/124 son funcionales | Backup / ventana corta | Bajo–medio | Pedidos SELECT, guest token, consultas digest, EXPLAIN Index Scan | No drop index sin OK; revert código + redeploy |

**Orden recomendado a prod (cuando se autorice):** A → B → C(125) → validar → resto funcional.

**Qué NO mezclar en el mismo bloque prod:** CIMA/Cartera, catálogo maestro, APK, cambios legales PDF, rotación credenciales QA.

---

## 7. Commit / deploy

- Commits: _(rellenar)_  
- Deploy STAGING: _(rellenar)_  
- Pendientes reales:
  - LCP browser autenticado (Mac/iPhone) si magiclink cookies no bastan
  - PDF cold/warm medido en isolate Vercel (opcional warm-up cron)
  - FTS/trigram si ILIKE degrada >10k SKUs
  - Autorización prod por bloques A→B→C
