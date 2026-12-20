# Inventario funcional de consolidación — 20/12/2026

Fecha de comprobación: 20/12/2026, tarde.

Este inventario no autoriza ningún despliegue, fusión, borrado de ramas ni de worktrees.

## Referencia de producción

La petición tomaba como referencia `8af3ca5`. La producción viva ya no es esa versión.

| Dato | Valor |
|---|---|
| Alias | `https://app.farmafacil.solutions` |
| Despliegue vigente | `dpl_GgZtyH6UuYUUTQKj3kwJ4qnMLzV8` |
| Build info | `production · dpl_GgZt`, publicado `2026-12-20T15:13:28.994Z` |
| Código vigente | `bee3dd697ce1fb49f8fe64b22f4a6b735ea0defb` |
| Ramas de respaldo vigentes | `release/produccion-b54-dictado-20261220` y `fix/b54-dictado-kiosko-20261220`, ambas en origin |
| Código anterior citado | `8af3ca51de708ee29733fdb22ba52f2bc20a2e01` / `dpl_CQ2TFAPZ1mp7DgJYHzxDMoroWhHF` |
| Ramas de respaldo de `8af3ca5` | `release/produccion-sa-historial-b53-20261220` y `fix/sa-historial-b53-kiosko-20261220`, ambas en origin |
| Migraciones de producción | 153, 154, 155 y 157. La 156 no está en el árbol publicado |

El árbol desplegado coincide con `bee3dd6`. El uid de Vercel de `components/assistant/voice-dictation-control.tsx` es `4ccf31ced4623b2ac7f3da504ec4d8110e3abb01`, igual al SHA1 del archivo en `bee3dd6`. `/login`, `/forgot-password`, `/k`, `/k/pair` y `/api/build-info` responden 200.

`origin/main` sigue en `53e0512a516781c496bc52539c87f0655fbc519a`. No comparte ancestro con producción. El `main` local sigue en `d07cc1b`, sucio y 108 commits por detrás de `origin/main`.

## Conteos auditados

La petición citaba 74 ramas y 57 worktrees. Tras B54 había 76 ramas y 58 worktrees. Esta consolidación añade la rama documental y su worktree.

| Elemento | Cantidad |
|---|---|
| Ramas locales | 77, incluida la rama documental |
| Worktrees registrados | 59, incluido el worktree documental |
| Worktrees con cambios sin commit | 31 |
| Ramas remotas `origin` | 47 |
| Ramas locales sin worktree | 18 |
| Directorios `.worktrees` no registrados | 5 |
| Copia hermana | `FarmaFacil-App-BACKUP-20261028T140725` |

Clasificación de las 77 ramas locales: 3 publicadas, 1 pendiente de publicar, 20 incompletas, 5 duplicadas, 46 sustituidas y 2 pendientes de decisión.

## Qué está probado y todavía no publicado

El único desarrollo con prueba técnica documentada en STAGING y todavía fuera de producción es la cartera comercial.

| Rama | Commit | Estado | Qué falta para publicarla |
|---|---|---|---|
| `integration/cartera-staging-2026-12-19` | `ea9d74a` | `pendiente_validacion_usuario` | Validación de Pilar, respaldo en origin, integración propia sobre `bee3dd6`, migración 156 y autorización expresa. No incorporar la web pública en este bloque |

B54 ya está publicado. Queda la validación física en KSK-0001 / Farmacia Integral y en un móvil real.

## Inventario funcional

Una fila por funcionalidad. «Presente en producción» indica si la capacidad está en el árbol `bee3dd6`, aunque la rama histórica no sea ancestro git.

| Funcionalidad | Clasificación | Presente en producción | Ramas o worktrees | Qué falta para publicarla |
|---|---|---|---|---|
| Acceso, invitaciones y recuperación de contraseña | publicado | sí, incluye P07 | `fix/p07-recuperacion-correo-20261220`, `release/produccion-b43-p07-20261220` | Nada. Validar de nuevo solo si cambia el correo |
| SuperAdmin de farmacias, usuarios y configuración | publicado | sí | `feature/sa-shell-closure`, `feature/pharmacy-users-kiosk` | Nada para lo publicado. No reincorporar esas ramas antiguas |
| Catálogo de farmacia, catálogo público QR y taxonomía | publicado | sí | `feat/catalog-taxonomy-import-b`, `publish/kiosk-catalog-visual` | Nada para lo publicado. El worktree de taxonomía solo conserva logs de STAGING |
| Historial de cambios de catálogo | publicado | sí, migración 157 | `feat/b43-historial-catalogo-20261219` | Nada. Quedan restos locales `.tmp-b43-*` y un script no publicado |
| Acceso de SuperAdmin al historial y subtotal de línea del kiosko | publicado | sí, ancestro inmediato | `fix/sa-historial-b53-kiosko-20261220`, `release/produccion-sa-historial-b53-20261220` | Nada. El snapshot `8af3ca5` queda sustituido por `bee3dd6` |
| Pedidos de farmacia y consulta SuperAdmin | publicado | sí | `fix/pharmacy-orders-panel-list-detail-nav`, `fix/superadmin-pharmacy-orders-readonly` | Nada para lo publicado |
| Kiosko: emparejamiento, catálogo, carrito y pedidos | publicado | sí | `publish/kiosk-catalog-visual`, `fix/qa-kiosk-acceptance-k02-k07` | Nada para lo publicado |
| Inventario físico de kioskos KSK, compras y reasociación | publicado | sí, migraciones 065 y 152 | `feature/kiosk-physical-inventory`, `feature/kiosk-supplier-purchases` | El commit histórico está sustituido. El worktree de compras tiene 11 cambios locales sin commit: revisarlos antes de cualquier integración |
| QR de farmacia, pedidos vinculados y cuenta cliente | publicado | sí, migraciones 064, 067, 071 y 072 | `feature/customer-account-v1`, `feature/qr-customer-linked-orders`, `feature/dual-role-customer-staff`, `feature/customer-pwa-mis-farmacias` | Lo publicado no falta. Hay cambios locales sin commit en PWA, catálogo móvil y auditoría de pedidos |
| Asistente de kiosko y portal | publicado | sí | `feature/assistant-multichannel-dictation` | Nada para lo publicado. La rama local `1465897` no coincide con origin `aed85a4` |
| Dictado del asistente B54 | publicado | sí | `fix/b54-dictado-kiosko-20261220`, `release/produccion-b54-dictado-20261220` | Validación física en KSK-0001 y en móvil. Las pruebas técnicas 81/81 ya pasaron |
| Presupuestos, contratos, tarifas y plazas | publicado | sí, migración 146 | `feature/commercial-quotes-flow`, `feature/commercial-plans-activation`, `publish/tarifas-simulator-commercial-update` | Lo publicado no falta. Impresión de presupuestos, contratos v1 y carteles de plazas tienen cambios locales sin commit |
| Correo corporativo de SuperAdmin | publicado | sí | `feature/emails-phase-a-composer`, `feature/emails-phase-b-send`, `feature/superadmin-emails-hub` | Nada para lo publicado |
| Centro de ayuda y manuales | publicado | sí, rutas `/ayuda` y manuales en el árbol | `feature/help-center-living-docs`, `docs/manuales-y-pruebas` | Los manuales publicados no faltan. El worktree de manuales tiene 17 cambios locales, incluida `MATRIZ_PRUEBAS.xlsx`, ausente en producción |
| Cierre de cuenta, perfil y búsqueda de catálogo | publicado | sí, migraciones 153, 154 y 155 | `release/produccion-20261219` | Nada |
| Marca circular, logotipo y favicon | publicado | sí | `fix/logo-circular-no-black-corners`, `fix/official-circular-favicon` | Nada |
| Permisos de catálogo por rol | publicado | sí, migración 074 | `fix/catalog-role-permissions-p0` | Nada |
| Cartera comercial CRM | pendiente de publicar | no. No existen `/cartera` ni la migración 156 | `integration/cartera-staging-2026-12-19` | Validación de usuario, push a origin, integración sobre `bee3dd6`, aplicar 156 solo con autorización, y no mezclar con CIMA |
| Plantilla de importación de cartera | incompleto | no | `feature/cartera-farmacias-import-template` | Completar y commitear la plantilla. No sustituye al CRM |
| Plantilla de importación de catálogo | incompleto | no como plantilla nueva | `feature/catalog-import-template` | Completar y commitear los scripts y `data/catalogo/import-template/` |
| Maestro CIMA | incompleto | no. Solo hay documentación de conflicto | `feature/catalogo-maestro-cima`, `integration/cima-staging-2026-12-19` | Resolver colisión de migraciones 107–119, renumerar después de 157, respaldo remoto y bloque propio. 157 ya está ocupada por el historial |
| Ciclo de vida y directorio de farmacias | incompleto | la capacidad publicada sí; el trabajo local no | `feature/pharmacy-lifecycle-directory` | El worktree parte de `ab5ab4d` y tiene 21 cambios funcionales sin commit. Hay que aislar el diff real sobre `bee3dd6` |
| Historial de errores de kiosko | incompleto | no verificado como bloque propio | `feature/kiosk-error-history` | 17 cambios locales sin commit sobre un SHA antiguo. Revisar si producción ya cubre el caso |
| Rediseño móvil del catálogo QR | incompleto | el catálogo QR publicado sí | `feature/qr-catalog-mobile-redesign` | 6 cambios locales sin commit. No integrar el árbol antiguo |
| Auditoría de pedidos, avisos y cuenta | incompleto | pedidos y cuenta publicados sí | `audit/qr-orders-notifications-account` | 18 cambios locales sin commit |
| Cierre cliente e IA del 19/12 | incompleto | parte del cierre ya está en producción | `fix/cierre-cliente-ia-20261219` | 167 cambios sin commit. El commit `61d7deb` está cerca de producción, pero el árbol sucio no es publicable |
| Candidata staging íntegra 16/12 | incompleto | sustituida en lo publicado | `release/produccion-staging-integro-2026-12-16` | 114 cambios sin commit. No usar como base |
| Optimización global | incompleto | producción ya diverge 296 archivos de ese commit | `perf/global-optimization-2026-12-02` | 94 cambios funcionales sin commit. Local va 1 commit por delante de origin |
| Carteles y plazas de lanzamiento | incompleto | plazas publicadas sí | `feature/launch-seats-manage` | 9 cambios locales de carteles sin commit |
| Impresión de presupuestos | incompleto | presupuestos publicados sí | `fix/commercial-quote-print` | 18 cambios locales sin commit sobre `ab5ab4d` |
| Contratos comerciales v1 locales | incompleto | contratos publicados sí | `feature/commercial-contracts-v1` | 13 cambios locales sin commit. El stack Docker `commercial-contracts-v1` no se ha tocado |
| Revisión PR9 / PWA | incompleto | PWA publicada sí | `review/pr9-paso3`, `feature/customer-pwa-publish` | `review/pr9-paso3` tiene `tsconfig.json` local. La otra rama es el mismo SHA `aa8f252` |
| Cierre técnico de entrega 1 | incompleto | no como CI | `fix/entrega1-cierre-tecnico-fase0` | Cambios locales en workflow e2e |
| Propuesta posterior a proveedores | incompleto | proveedores publicados sí | `feature/sa-proveedores-kiosk` | Documento local `docs/post23-improvements-proposal.md` |
| Política de despliegue incremental | pendiente de decisión | no está en el árbol `bee3dd6` | `policy/desarrollo-despliegue-incremental` | Decidir si se incorpora solo el documento a la futura rama principal |
| Rama `main` / `origin/main` | pendiente de decisión | no describe producción | `main` | Ver `PROPUESTA_RAMA_PRINCIPAL.md`. No fusionar con producción |
| Instantáneas antiguas de funcionalidad ya publicada | sustituido | sí, en forma evolucionada | ramas de noviembre y primeros de diciembre listadas en el anexo | No reintegrar. Conservar como historial |
| Snapshots anteriores de producción | sustituido | su contenido útil sigue en `bee3dd6` | `db60329`, `d299b07`, `8af3ca5` y sus releases | Conservar como recuperación. No republicar |
| Punteros duplicados al mismo SHA | duplicado | según el SHA | `ab5ab4d`, `774bcf3`, `76aff2d`, `aa8f252` | No usar el puntero duplicado como desarrollo independiente |
| Copias locales no registradas del 19/12 | sustituido | no coinciden con `bee3dd6` | `candidato-prod-bloque-*`, `catalogo-profesional-20261219`, `cierre-staging-cuenta-20261219` | Conservar. No son worktrees ni base de integración |
| Unlink P0 de kiosko de noviembre | sustituido | producción usa reasociación 152 y revocación posterior | `fix/kiosk-unlink-lifecycle` | No reintroducir `app/k/session/reset` sin una revisión propia sobre `bee3dd6` |

## B54 en paralelo

B54 ya estaba corregido y publicado sobre `8af3ca5` cuando empezó esta consolidación. En esta pasada:

- Producción viva: `bee3dd6` / `dpl_GgZt`.
- El archivo desplegado de dictado coincide con el código local.
- `npm run test:kiosk-assistant`: 81/81.
- No se ha abierto un desarrollo funcional nuevo.

Queda pendiente dictar en el kiosko físico KSK-0001 de Farmacia Integral y en un móvil real: silencio, «Muéstrame todos los productos de Vichy» y marcas Avène, ISDIN y La Roche-Posay. El texto debe seguir editable y no enviarse solo.

## Divergencia con origin/main

| Comparación | Resultado |
|---|---|
| `origin/main` | `53e0512`, 13/11/2026, PR #25 |
| Producción | `bee3dd6` |
| Ancestro común | ninguno |
| Commits alcanzables | producción 9; `origin/main` 147 |
| Diff de archivos | 1246 archivos, +141158 / −6092 |
| Migraciones | `origin/main` hasta 088; producción 153–155 y 157 |

Fusionar `origin/main` o el `main` local sobre producción reescribiría funcionalidad publicada.

## Anexos

- [Clasificación de las 77 ramas](./ANEXO_RAMAS.md)
- [Clasificación de los 59 worktrees](./ANEXO_WORKTREES.md)
- [Propuesta de rama principal](./PROPUESTA_RAMA_PRINCIPAL.md)

## Recuperación

1. Reasignar el alias de producción a `dpl_CQ2TFAPZ1mp7DgJYHzxDMoroWhHF` (`8af3ca5`) solo con autorización expresa.
2. No desplegar `main`, `origin/main`, cartera, migración 156 ni Maestro CIMA para recuperar este estado.
3. Esta consolidación no aplica migraciones ni publica código de aplicación.
