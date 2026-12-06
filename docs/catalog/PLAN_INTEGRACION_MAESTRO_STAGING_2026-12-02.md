# Plan de integración del Maestro de productos en STAGING

Fecha: 02/12/2026. Diagnóstico de solo lectura. No se ha hecho merge, migración, push ni despliegue. No se ha cambiado de rama en ningún worktree. No se ha consultado ni modificado la base de STAGING ni la de producción.

Actualización del 06/12/2026, también de solo lectura. El catálogo sigue en `298003a504480f61f97666ec414d3007379820d4`. La rama oficial de STAGING sigue en `9f97b0e2b04d29d36feda5b970fdfc3ff3620d8e`, igual que `origin`. La rama `perf/global-optimization-2026-12-02` ya no está en `3b47990`: su punta es `93bb08bfe979a5986f2bf7f3854ffd15baa08a13` (06/12/2026 07:38, `docs(qa): anclar deploy P0 dpl_8dHaNZ2q y mig 126 al informe`). El worktree `integration-staging-merge` está en ese commit y no se ha cambiado de rama. Desde el ancestro `c6b76fd` la distancia pasa a ser 31 commits del catálogo y 57 de esa rama. Esos cinco commits nuevos respecto de `3b47990` incluyen la migración 126 y correcciones de catálogo de cliente, medicamentos y pedidos.

En esa punta, los números 107, 108 y 119 ya pertenecen a otras migraciones (`107_price_pending_closed_orders_corrective_v1`, `108_public_order_returns_on_access_token_v1` y `119_assistant_customer_portal_channel_stt_v1`). La rama oficial de STAGING no las tiene: su último SQL aplicado en el árbol es el 105, con un borrador 106. La numeración del maestro no puede copiarse tal cual sobre la rama de optimización.

La integración **no puede realizarse de manera segura todavía**.

## 1. Estado real

| Pieza | Valor |
| --- | --- |
| Catálogo, rama | `feature/catalogo-maestro-cima` |
| Catálogo, worktree | `/Users/pilar/Desktop/Proyectos/FarmaFacil-App-catalogo-maestro-cima` |
| Catálogo, commit | `298003a504480f61f97666ec414d3007379820d4` (02/12/2026 17:51, `feat(catalog): preparar la resolución automática sin abrir tareas de más.`) |
| Pendiente de commit en el catálogo | Solo `docs/catalog/FASE_B0_FUENTES_ABIERTAS_PARAFARMACIA.md`, ajeno a esta fase, y este informe |
| STAGING, rama oficial | `integration/farmafacil-staging-2026-11-24` |
| STAGING, commit | `9f97b0e2b04d29d36feda5b970fdfc3ff3620d8e` (27/11/2026 09:17, `fix(k02): restaurar tipografía ticket 0186 y URL staging del QR`) |
| STAGING local y `origin` | Coinciden. La rama no está comprobada en ningún worktree |
| Ancestro común | `c6b76fd0b4745f33d9c008ca7f956dc9751cae3d` (25/11/2026, `docs(qa): marcar E2E full verde en entrega staging`) |
| Distancia | El catálogo tiene 31 commits que STAGING no tiene. STAGING tiene 8 commits que el catálogo no tiene |
| Base del catálogo | `farmafacil_cima_a1` en `127.0.0.1:54540`, contenedor `ff-cima-catalog-a1`. Puerto de la aplicación: 3080, en escucha |
| Base de STAGING | Proyecto `dazfdcjscnpfvhcyjddt`. No se ha abierto |
| Base de producción | Proyecto `gsnohwsvjxpjfcsstnfd`. No se ha abierto |

Hay un worktree llamado `integration-staging-merge` en la rama `perf/global-optimization-2026-12-02`. El 02/12/2026 estaba en `3b47990`. El 06/12/2026 está en `93bb08b` y contiene la rama oficial de STAGING más 57 commits desde el ancestro común. No se ha cambiado de rama. Si el despliegue real ya sigue esa línea, integrarse solo contra `9f97b0e` dejaría fuera correcciones posteriores de kiosko, material, pedidos y la migración 126.

Servicios activos comprobados: el proceso de Next en el puerto 3080 y el contenedor local de `farmafacil_cima_a1`. Las tres programaciones de sincronización están desactivadas. `OPENAI_CATALOG_ENABLED` sigue en 0 en la configuración local del catálogo. La automatización general del motor sigue en código desactivado.

## 2. Diferencias

Desde el ancestro, el catálogo aporta 175 archivos y unas 27.646 líneas. Casi todo es aditivo: maestro, CIMA, nomenclátor, importador, motor y la pantalla de enriquecimiento. Los ocho commits exclusivos de la rama oficial de STAGING son de kiosko, material de mostrador, tipografía de ticket y URL del QR. No tocan el esquema del maestro.

Archivos modificados por las dos líneas, respecto del ancestro:

- Contra la rama oficial de STAGING: `.gitignore`, `middleware.ts` y `package.json`.
- Contra `perf/global-optimization-2026-12-02`: esos tres y, además, `components/layout/app-shell.tsx`, `components/layout/sidebar.tsx`, `lib/navigation.ts`, `lib/auth/platform.ts`, `next.config.js` y `package-lock.json`.

Ese segundo solapamiento es el conflicto real de navegación. El menú del catálogo agrupa Dashboard, Farmacias, Inventario de kioskos y Clientes; deja Maestro de productos y Proveedores en Productos; y conserva Pedidos, Promociones, Contratos, Tarifas, Emails, Usuarios, Configuración y Centro de ayuda. La otra línea también ha reescrito `lib/navigation.ts` y el lateral. Un merge automático puede quitar un enlace de kiosko, soporte o material.

STAGING ya tiene, en el ancestro común, el catálogo genérico (`054`), la importación de taxonomía (`089`) y los trabajos de importación de catálogo (`090`). El maestro comercial nuevo no sustituye esas tablas. La migración 107 declara que no altera `ff_master_catalog_products` ni `pharmacy_products`, y solo añade una clave ajena opcional hacia los tipos genéricos.

## 3. Alcance que se puede preparar

Puede incorporarse, después de resolver los bloqueos, el código de:

- Maestro de productos y menú de SuperAdmin, reconciliado con la navegación vigente de STAGING.
- Referencias CIMA, efectos y accesorios, tipos FF-GEN ya existentes, taxonomía, marcas y laboratorios, fuentes, alertas e incidencias.
- Importador universal y gestión de conflictos.
- Motor de reglas, motor híbrido, caché y enriquecimiento.
- Automatización controlada de B.1.4.4, desplegada apagada.

No forma parte de la carga de datos nada de lo excluido en la sección 6.

## 4. Incompatibilidades

| Superficie | Riesgo |
| --- | --- |
| Navegación y roles de SuperAdmin Total, Comercial y Soporte | Alto si la base es `3b47990`. Bajo, y aun así hay que revisarlo, si la base es `9f97b0e`. El maestro está marcado `superAdminOnly`. Soporte sigue viendo Farmacias e inventario. |
| Roles de farmacia | El maestro no se abre a la farmacia. Los permisos nuevos reutilizan `platform.pharmacies.read` y `platform.pharmacies.write`. Hay que comprobar que Comercial y Soporte no ganan escritura del maestro por ese permiso. |
| Taxonomía y FF-GEN | STAGING ya los tiene. No se vacían ni se reemplazan. Los 100 tipos locales solo se conservan si sus identificadores ya existen o se insertan sin colisión. |
| Catálogo personalizado, Excel y CSV | Siguen en `lib/pharmacies/product-import.ts` y en las migraciones 089 y 090. El importador universal es otra entrada y no debe confirmar filas en el catálogo de la farmacia. |
| Proveedores, clientes, pedidos, kioskos, contratos, presupuestos, tarifas, plazas, emails y material | No cambian de esquema en 107–119. El riesgo está en el menú y en `middleware.ts`, no en sus tablas. |
| Pantalla del maestro | Hoy solo arranca si `isolatedCatalogConfigured()` apunta a `127.0.0.1:54540` y a `farmafacil_cima_a1`. En STAGING esa condición es falsa. Copiar el código sin una vía propia dejaría el maestro invisible. Apuntar el flag aislado a STAGING está prohibido por el propio código. |

## 5. Migraciones

Inventario nuevo del catálogo, ausente en STAGING: 107, 108, 109, 110, 111, 112, 113, 114, 115, 116, 117, 118 y las dos 119. STAGING aporta, además, `105_kiosk_order_access_token_v1.sql`, que el catálogo no tiene.

Todas las migraciones 107–119 abortan si la base es la de STAGING o la de producción, y también si el nombre no es `farmafacil_cima_a1`. Aplicarlas tal como están en STAGING fallaría a propósito. No se han ejecutado.

Colisiones de numeración que ya existen en las dos ramas: 056, 065, 076, 077, 078, 079, 080, 081, 082, 083, 089, 090 y 091. No las crea esta integración, pero el orden de Supabase depende del nombre completo del archivo. La colisión nueva está solo en el catálogo: `119_catalog_attribute_protection.sql` y `119_catalog_controlled_automation_v1.sql`.

La 118 inserta ocho marcas sintéticas aprobadas y globales: NUBEL, ORALIN, BEBELIN, NUTRIA, VITANEX, SANIX, CAPILIA y DUSOL, con la evidencia de que no proceden de un catálogo real. También crea la caché y deja `auto_on_authorized` en falso. La 111 crea `ff_isolated_staff_accounts`, pensada para las cuentas locales de prueba.

Orden seguro, solo cuando existan versiones reescritas para STAGING:

1. Incorporar antes el commit de `105` si la base elegida no lo tiene.
2. 107, sin datos y sin cuentas locales.
3. 108, 109 y 110. Las programaciones deben nacer desactivadas, como ya hace 110.
4. 112, 113, 114, 115, 116 y 117.
5. 118 sin el `insert` de marcas sintéticas y sin copiar caché ni propuestas.
6. Una sola 119, con las columnas de protección y los estados `paused`, `automatic` y `recorded`, sin exigir el nombre `farmafacil_cima_a1`.
7. Carga de datos autorizados, fuera de las migraciones.

No hay seeds de Hefame ni de las 4.688 propuestas. Esas filas solo viven en la base local. Las marcas sintéticas sí entrarían por la migración 118 y también están como constantes en `lib/catalog/intelligence/synthetic-set.ts`. Esa constante no puede alimentar un diccionario de STAGING.

## 6. Carga autorizada y volumen

La base local mide 446 MB. Las relaciones del maestro suman 437 MB.

| Contenido | Filas | Tamaño |
| --- | --- | --- |
| Presentaciones CIMA | 42.096. Son 39.146 `PRESCRIPTION` y 2.950 `OTC` | Dentro de `ff_catalog_commercial_refs`, 26 MB |
| Efectos y accesorios | 4.675 `SNS_ACCESSORY` | En la misma tabla. El total de referencias es 46.771 |
| Tipos FF-GEN | 100 | 32 kB. No se sustituyen |
| Publicadas | 0 | |
| Fotografías | 32.626, todas `not_commercially_cleared` | 9 MB de metadatos. Siguen bloqueadas |
| Respuestas originales y hechos | | 182 MB y 175 MB |
| Medicamentos en canal de cliente | 0 referencias con clase de publicación | |

No se ha medido el espacio libre de STAGING: esta fase no abre esa base. Hace falta conocer la cuota antes de cargar los 357 MB de payloads y hechos. La propuesta de carga no es un volcado. Es una copia explícita, por identificador estable, de referencias, identificadores, hechos, payloads, medios y alertas regulatorias, con `on conflict` que no pise filas ya existentes. Los 100 FF-GEN se comprueban antes de crear claves ajenas. Precios y stock de farmacia no van en esta carga.

## 7. Exclusiones

No se trasladan la sesión ni las 8.050 filas de Hefame, las 212 identidades sintéticas, las 4.688 propuestas, las ocho marcas sembradas, las correcciones de prueba, el diccionario experimental, la caché, los trabajos de inteligencia, las credenciales locales, `.env.catalog.local`, las cuentas de `ff_isolated_staff_accounts` ni la configuración del puerto 3080. Los informes de evaluación pueden quedarse como documentación. No son datos operativos.

## 8. Configuración inicial propuesta

Cuando se autorice la integración, STAGING debe quedar con la IA de catálogo apagada, la automatización general apagada, las tres programaciones apagadas, cero publicaciones nuevas, fotografías sin derechos bloqueadas y medicamentos fuera de los canales de cliente. El maestro no usa la clave del asistente de farmacia. El código actual lee `OPENAI_CATALOG_*` y el flag de catálogo sigue en 0. No se crea otra vía con la clave del asistente.

## 9. Estrategia recomendada

Crear, más adelante y con autorización, una rama temporal desde la punta de STAGING que se decida. No desde `main`, que está muy por detrás. Integrar ahí el catálogo con un merge, no con commits sueltos: los 31 commits son una cadena de esquema y de pantalla. Resolver a mano navegación, middleware y `package.json`. Reescribir las migraciones 107–119 para que puedan aplicarse al proyecto de STAGING, sin el seed sintético y sin cuentas locales. Ensayarlas en una base vacía restaurada desde una copia de STAGING. Cargar después solo los datos autorizados. Probar con la matriz de abajo. Publicar solo si esa matriz pasa.

Se recomienda el merge sobre la punta real de STAGING, y no un rebase del catálogo, porque la historia del maestro ya está publicada en su rama y un rebase reescribiría migraciones ya aplicadas en local. No se recomienda copiar la base local ni desplegar el worktree aislado.

Antes de crear esa rama hay que decidir si la punta es `9f97b0e` o `3b47990`.

## 10. Matriz de aceptación

Se ejecutará después de la integración. Hoy no tiene resultados.

| Prueba | Criterio |
| --- | --- |
| Acceso a STAGING | La URL de STAGING abre con sus usuarios actuales |
| Roles | Total, Comercial, Soporte y farmacia conservan su alcance |
| Navegación | Kioskos, material, emails, contratos, tarifas y proveedores siguen visibles para quien ya los veía |
| Maestro | Referencias, indicadores, búsqueda, filtros y ordenación |
| Importaciones y conflictos | Una importación de prueba no confirma sola y no toca Hefame |
| Enriquecimiento y ficha lateral | Abren sobre datos reales, sin filas sintéticas |
| Protección | Un dato protegido no se sustituye |
| Farmacia | Precio y stock de una farmacia no aparecen en otra |
| Catálogo genérico y personalizado | Los 100 FF-GEN y los catálogos ya cargados siguen |
| Pedidos, clientes, contratos, presupuestos, emails y kioskos | Un recorrido de cada uno conserva el comportamiento anterior |
| Rendimiento | El listado del maestro pagina y no carga los 182 MB de payloads |
| Datos sintéticos | Cero marcas NUBEL, DUSOL, BEBELIN, CAPILIA, NUTRIA, ORALIN, SANIX y VITANEX sembradas por la migración |
| Publicación | Cero referencias nuevas publicadas y fotografías sin derechos bloqueadas |

## 11. Rollback

1. Conservar una copia lógica de STAGING tomada antes de la primera migración nueva.
2. Conservar el commit de STAGING del que parte la rama temporal.
3. Si falla el código, retirar el despliegue y volver a ese commit. No hace falta tocar los datos si las migraciones no llegaron a aplicarse.
4. Si una migración reescrita llegó a aplicarse, restaurar la copia. No improvisar un `down` sobre tablas que ya tengan datos de farmacia.
5. La carga autorizada debe poder borrarse por `source_id` de CIMA y del nomenclátor sin borrar `pharmacy_products`, pedidos ni FF-GEN.

## 12. Bloqueos previos

1. Elegir la punta real de STAGING: `9f97b0e` o, desde el 06/12/2026, `93bb08b` en `perf/global-optimization-2026-12-02`. El commit `3b47990` ya no es la punta.
2. Reescribir 107–119 para el proyecto de STAGING. Hoy se niegan a ejecutarse allí.
3. Quitar de 118 el alta de las ocho marcas sintéticas y no ejecutar 111 en STAGING.
4. Unificar las dos migraciones 119.
5. Definir la vía de configuración del maestro en STAGING sin reutilizar el flag ni el puerto 3080.
6. Medir el espacio libre de STAGING antes de cargar unos 357 MB de payloads y hechos.
7. Comprobar que los identificadores FF-GEN de STAGING coinciden con los 100 locales antes de crear claves ajenas.
8. Revisar el diff de navegación con la punta elegida para no perder Soporte, kiosko ni material.

## 13. Git

Rama del informe: `feature/catalogo-maestro-cima`, commit de código `298003a`. Este documento queda pendiente de commit. No hay push, merge ni despliegue. El puerto 3080 sigue en escucha. B.2 no ha empezado.
