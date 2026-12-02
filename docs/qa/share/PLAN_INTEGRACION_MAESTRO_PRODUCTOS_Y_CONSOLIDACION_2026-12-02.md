# Plan de integración — Maestro de productos (CIMA) + menú unificado + Cartera v1

**Fecha:** 2026-12-02 · **Solo planificación**  
**No autorizado aún:** integrar CIMA, aplicar sus migraciones, implementar Cartera, tocar main/prod  
**Prerrequisito:** aceptación manual de estabilización STAGING (Fase 1) y congelado del tip estable

Referencias:  
`AUDITORIA_GLOBAL_CONSOLIDACION_2026-12-02.md` · `MATRIZ_CONFLICTOS_MIGRACIONES_107_119_CIMA_STAGING_2026-12-02.md` · `PROPUESTA_CARTERA_VS_FARMACIAS_2026-11-23.md` · menú §2 auditoría

---

## A. Integrar Maestro de productos (CIMA) conservando datos / funciones / permisos

### A.1 Objetivos

1. Traer el hub «Maestro de productos» (`/catalogo` con secciones) desde tip CIMA `acf56e0` al tronco STAGING.  
2. Conservar en STAGING: taxonomía 089/090 ya presente, catálogo farmacia/QR, permisos `074` / capabilities.  
3. No perder datos de `pharmacy_products` ni pedidos.  
4. No romper RPCs de pedidos (`ff_get_order_by_access_token_v1`, etc.).

### A.2 Fases técnicas (futuras)

| Paso | Acción | Criterio |
|------|--------|----------|
| A0 | Congelar tip STAGING aceptado | SHA + deploy ID en `PUNTO_RECUPERACION_*` |
| A1 | Branch `feat/catalog-cima-onto-staging` desde tronco | Solo desde tip congelado |
| A2 | Renumerar migs CIMA 107–119 → **123–135** (ver matriz) | Diff solo renombre + comentarios; SQL funcional idéntico |
| A3 | Merge/cherry-pick UI CIMA (`components/catalogo/master/*`, nav, actions) | Resolver conflictos con `/catalogo` legacy staging |
| A4 | Unificar entrada menú → «Maestro de productos»; taxonomía/marcas/fuentes/import **dentro del hub** | Sin duplicar ítem «Categorías» hermano |
| A5 | Apply migs 123+ **solo staging** tras backup | Inventario tablas `ff_catalog_%` |
| A6 | Smoke: SA master search/import; Owner catálogo farmacia; QR público; pedidos `/o` | Checklist firmada |
| A7 | Permisos: `ff_catalog_platform_read` / write alineados a SA Total; Soporte sin escritura master | Matriz roles |

### A.3 Conservación de datos

- **No** truncate de `pharmacy_products` / bindings.  
- Bindings CIMA (`ff_pharmacy_catalog_bindings`) se añaden; proyección A/B/C según requisitos 2026-11-25.  
- Deduplicación CN/EAN: conflictos → cola `ff_catalog_conflicts`, sin sobrescritura silenciosa.  
- Import CIMA: jobs auditables; reintentos no duplican hechos protegidos (`119` CIMA → destino 135).

### A.4 Riesgos

| Riesgo | Mitigación |
|--------|------------|
| Colisión 107/108/119 | Renumeración obligatoria |
| Bundle size / cold start | No mezclar con Chromium PDF en mismo cambio |
| Permisos aislados `ff_isolated_staff_*` | Revisar RLS vs membership farmacia |
| UI 3080 vs staging | Paridad funcional, estética menú = STAGING |

---

## B. Menú SuperAdmin unificado (incorporado al plan)

**Estética:** cabeceras mayúsculas, fondo `#E4E9ED` (dark adaptado), activo turquesa — ya en STAGING.  
**Comportamiento:** secciones **plegables** (acordeón CIMA).  
**Estructura objetivo:**

```
Gestión general
  Dashboard · Farmacias

Gestión comercial
  Presupuestos · Tarifas y simulador · Contratos · Cartera(*)

Productos y proveedores
  Maestro de productos   ← hub único
  Proveedores

Operaciones
  Inventario kioskos

Comunicación y análisis
  Clientes · Emails · Promociones

Sistema
  Usuarios · Configuración

[footer] Centro de ayuda · sesión
```

`(*)` Cartera visible solo cuando exista implementación y permiso.  
Sin «Pedidos» como ítem SA de primer nivel.  
Implementación de menú: **después** de congelar estabilización; puede ir en la misma rama que A3/A4 o entrega UI-only previa.

---

## C. Cartera de farmacias — primera versión funcional (definición · no implementar ahora)

### C.1 Alcance MVP (prioridad comercial pre-lanzamiento)

Reutilizar diseño opción B + Excel existentes (`Plantilla_Cartera_Farmacias_FarmaFacil.xlsx`).

| Capacidad MVP | Incluir | Fuera de MVP |
|---------------|---------|--------------|
| Alta manual cuenta Cartera | Sí | — |
| Import Excel con preview + validación + duplicados (CIF) | Sí | Actualización masiva agresiva |
| Contactos (1+ por cuenta) | Sí | — |
| Consentimiento email explícito (nunca default en import) | Sí | Campañas |
| Etapa comercial + próxima acción | Sí | Agenda/Calendly |
| Listado + ficha Cartera | Sí | — |
| Crear presupuesto ligado a cuenta (`portfolio_account_id`) | Sí (fase inmediata post-MVP o MVP+) | — |
| Convertir a farmacia (RPC no-auto-trial) | Sí, acción explícita | Trial automático |
| Historial eventos básico | Sí | Expediente documental completo |
| Emails comerciales reales | No (dry-run / bloqueado sin consent) | Envío masivo |
| SA Soporte acceso | No | — |

### C.2 Artefactos a reutilizar

- `docs/qa/PROPUESTA_CARTERA_VS_FARMACIAS_2026-11-23.md`  
- `.worktrees/cartera-farmacias-import-template/data/cartera/import-template/*.xlsx`  
- Scripts `generate-cartera-import-template.py` / `verify-…` (columnas canónicas)  
- Quotes con `pharmacy_id` nullable ya en staging

### C.3 Entrega futura sugerida (tras autorización)

1. Migración(es) `commercial_portfolio_*` numeradas **tras** CIMA (p. ej. 136+).  
2. Permiso `platform.commercial_portfolio.manage`.  
3. Rutas `/cartera`, `/cartera/[id]`.  
4. Importador server-side con dry-run preview.  
5. Bridge «Preparar presupuesto» desde ficha Cartera.

### C.4 Criterios de aceptación MVP (cuando se implemente)

- No crea tenant ni trial.  
- Email compartido ≠ misma entidad.  
- Import no marca consentimientos.  
- Conversión idempotente a farmacia existente o nueva.  
- SA Comercial (cuando exista rol) ve Cartera; Soporte no.

---

## D. Orden respecto a estabilización

```
[AHORA] Fase 1 estabilización STAGING → aceptación manual Pilar
    → congelar tip + actualizar PUNTO_RECUPERACION
[LUEGO] Menú unificado (UI) y/o CIMA renumerado (A1–A7)
[LUEGO] Cartera MVP (C)
[NO] main / producción / borrar worktrees
```
