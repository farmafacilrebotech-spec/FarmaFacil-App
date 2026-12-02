# Informe de estabilización Fase 1 — FarmaFácil · 02/12/2026

**Autorización:** fase 1 estabilización y preparación de consolidación (sin CIMA, sin Cartera código, sin main/prod).  
**Tronco:** STAGING · rama `feature/assistant-multichannel-dictation`

---

## 1. Verificación de tronco

| Comprobación | Resultado |
|--------------|-----------|
| Worktree | `.worktrees/integration-staging-merge` |
| HEAD al inicio Fase 1 | `86aaea2` (`86aaea25ca3139c3c3709b477906810a46e9dae1`) |
| Deploy READY alias | `dpl_BfNmXNegYkfAVNpCbRKL7g9WFPNP` → https://farmafacil-staging.vercel.app |
| Proyecto Vercel | `farmafacil-staging` (≠ producción FarmaFácil) |
| DB staging | RPCs token QR + columnas `origin_*` **presentes** (mig 122 aplicada) |
| APK 0.2.18 | Código `versionName=0.2.18` / `versionCode=19`; binario Desktop SHA-256 `4ea5c7cbb9…421a9` |
| Correspondencia | Web tip + deploy del 02/12 12:32 CET + migs 122 + APK 0.2.18 alineados en línea staging |

Detalle recuperación: `PUNTO_RECUPERACION_STAGING_2026-12-02.md`.

---

## 2. Regresiones pedidos / origen / notifs

### 2.1 Estado del código (ya en tip `86aaea2`)

| Tema | Estado técnico |
|------|----------------|
| Seguimiento invitado `/o/{token}` | Emisión post-create + UI confirmación (Consultar / Copiar / Compartir) |
| Origen canal/dispositivo/cliente | `origin_surface` / `origin_device_class` + `formatOrderOriginLabel` en listado/detalle |
| Rendimiento detalle | Fetch paralelo + cabecera optimista + skeleton |
| Notifs | Campana ≠ badge pendientes; sonido opt-in; sin beep en prime |

### 2.2 Corrección de estabilización en esta entrega

| Cambio | Motivo |
|--------|--------|
| Texto en campana: distingue **sin leer** vs **pedidos pendientes de atención**; aclara que leer no cambia estado operativo | Cierre explícito incidencia 1.4 (contadores) |

Pendiente de **aceptación manual** (no se marca cerrado hasta checklist): ver `KIT_PRUEBAS_PENDIENTES_ESTABILIZACION_2026-12-02.md`.

### 2.3 Sin cambios de alcance

- No CIMA, no Cartera UI, no nueva APK, no main, no prod.

---

## 3. Inventario de pruebas pendientes

Kit completo: **`KIT_PRUEBAS_PENDIENTES_ESTABILIZACION_2026-12-02.md`**.

Bloques: P (seguimiento), O (origen), R (rendimiento), N (notifs), A (APK), C (PDF/contratos).  
Usuarios y URLs Fase7 preparados en el kit (sin contraseñas).

---

## 4. Plan de integración (documentación)

| Documento | Contenido |
|-----------|-----------|
| `MATRIZ_CONFLICTOS_MIGRACIONES_107_119_CIMA_STAGING_2026-12-02.md` | Conflicto HARD 107/108/119; deps SQL CIMA; renumeración → 123+ |
| `PLAN_INTEGRACION_MAESTRO_PRODUCTOS_Y_CONSOLIDACION_2026-12-02.md` | Plan CIMA conservando datos/permisos; **menú unificado**; **Cartera MVP** definida |
| `AUDITORIA_GLOBAL_CONSOLIDACION_2026-12-02.md` | Inventario global (previo) |

---

## 5. Menú unificado (planificado)

Estética sombreada STAGING + secciones plegables CIMA + hub Maestro + Cartera cuando exista.  
Detalle en plan de integración §B. **No implementado** en esta fase más allá de la estética ya desplegada.

---

## 6. Cartera v1 (definición)

MVP funcional documentado en plan §C (alta, import Excel, contactos, consentimientos, etapas, conversión explícita, sin trial).  
**No implementado.** Reutiliza propuesta 23/11 + plantillas Excel del worktree stub.

---

## 7. Siguiente hito (requiere aceptación vuestra)

1. Ejecutar checklist manual del kit.  
2. Comunicar aceptación → **congelar** tip estable (actualizar `PUNTO_RECUPERACION_*` si hay SHA nuevo post-deploy).  
3. Solo entonces autorizar integración CIMA (renumerada) y/o Cartera código.

**Esperamos vuestra aceptación manual antes de congelar y continuar.**
