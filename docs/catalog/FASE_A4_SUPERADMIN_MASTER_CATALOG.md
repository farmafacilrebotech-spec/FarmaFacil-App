# Fase A.4 — Maestro de productos en SuperAdmin

**Fecha:** 25 de noviembre de 2026.
**Entorno:** worktree `FarmaFacil-App-catalogo-maestro-cima`, rama `feature/catalogo-maestro-cima`, base `farmafacil_cima_a1` en el contenedor `ff-cima-catalog-a1` (`127.0.0.1:54540`).
**Aplicación:** http://127.0.0.1:3080
**Estado:** pantalla única disponible para la validación visual. Sin push, sin merge, sin despliegue, sin staging y sin producción. Las programaciones siguen apagadas. No se ha iniciado la fase B.0.

## 1. Pantalla única

El maestro vive en `/catalogo`. No hay una segunda pantalla de medicamentos. Fuera de la base aislada, `/catalogo` sigue mostrando el panel anterior de tipos genéricos.

Secciones, en la misma ruta:

| Sección | Ruta |
|---|---|
| Referencias comerciales | `/catalogo` y `/catalogo?seccion=referencias` |
| Tipos genéricos | `/catalogo?seccion=tipos` |
| Taxonomía | `/catalogo?seccion=taxonomia` |
| Marcas y laboratorios | `/catalogo?seccion=marcas` |
| Fuentes de información | `/catalogo?seccion=fuentes` |
| Alertas e incidencias | `/catalogo?seccion=alertas` |
| Importaciones y sincronización | `/catalogo?seccion=sincronizacion` |
| Ficha | `/catalogo/referencias/[id]` |

`/catalogo/taxonomia` redirige a la sección de taxonomía solo cuando la aplicación está en la base aislada. El enlace del menú sigue apuntando a `/catalogo/taxonomia`, así que el modo conectado a Supabase no cambia de ruta.

La ficha vuelve al listado con la consulta, los filtros y el tamaño de página en `volver`.

## 2. Componentes reutilizados

- Cabecera, tarjetas, distintivos, botones, campos y diálogo ya existentes.
- Logo oficial en el acceso y en la barra.
- Panel de taxonomía existente, embebido en la sección. Sigue trabajando con borradores locales.
- Menú lateral actual. La entrada pasa a llamarse «Maestro de productos» y continúa reservada al SuperAdmin.
- Panel de tipos genéricos anterior, que permanece para el entorno que no es esta base aislada.
- Colores y tipografías actuales. No se ha retocado la hoja global.

Los textos de la pantalla están en castellano. Los nombres de tablas, trabajos y estados internos no se muestran: la interfaz dice «Cambios diarios», «Completada», «Sin receta» o «Programación desactivada».

## 3. Migraciones

| Migración | Efecto |
|---|---|
| `111_catalog_master_admin_v1.sql` | Consultas del maestro, medición en bytes, índices de listado, cuentas locales de personal y rol `ff_catalog_app` sin `BYPASSRLS`. Rechaza las bases de staging y producción. |
| `112_catalog_sync_history_v1.sql` | El historial incluye el checkpoint de cada ejecución. No activa programaciones. |

Ambas están aplicadas en `farmafacil_cima_a1`. `current_database()` sigue siendo esa base.

## 4. Consultas

Todas se ejecutan con el rol de aplicación, dentro de una transacción que adopta `authenticated` y fija `request.jwt.claim.sub` al perfil del SuperAdmin.

| Uso | Función |
|---|---|
| Indicadores | `ff_catalog_master_indicators()` |
| Listado, búsqueda y filtros | `ff_catalog_master_search(...)` |
| Ficha | `ff_catalog_master_sheet(uuid)` |
| Alertas e incidencias | `ff_catalog_master_activity()` |
| Fuentes | `ff_catalog_master_sources()` |
| Laboratorios | `ff_catalog_master_laboratories(...)` |
| Tipos FF-GEN | `ff_catalog_master_generic_types()` |
| Almacenamiento | `ff_catalog_storage_bytes()` |
| Sincronización | `ff_catalog_sync_status()` |

La búsqueda construye el filtro solo con los criterios activos. El tamaño de página acepta 25, 50 o 100. La página queda entre 1 y 5.000. El navegador recibe una página, no las 42.096 filas.

La ficha no selecciona el payload original. Las imágenes repetidas por el mismo enlace oficial se muestran una vez.

## 5. Medición de almacenamiento

Criterio `bytes-once`, en `ff_catalog_storage_bytes()`:

- Entran solo las tablas base de `public` cuyo nombre empieza por `ff_catalog`.
- El cuerpo es `pg_relation_size`.
- El auxiliar es `pg_table_size` menos el cuerpo. El TOAST entra ahí una sola vez.
- Los índices son `pg_indexes_size`, una sola vez.
- El catálogo es `pg_total_relation_size`, que ya es cuerpo + auxiliar + índices.
- No se suman otra vez las relaciones de índice ni las de TOAST.
- No se cruza `ff_catalog_source_payloads` con `pg_class`.
- El catálogo tiene que ser igual a la suma de las tres piezas y no puede superar `pg_database_size`.

Medición de esta fase, después de los índices del listado:

| Pieza | Bytes |
|---|---|
| Base completa | 444.857.367 |
| Cuerpo de las tablas | 359.686.144 |
| Almacenamiento auxiliar | 1.204.224 |
| Índices | 74.194.944 |
| Catálogo, una sola vez | 435.085.312 |
| Respuestas guardadas | 101.892 |
| Duplicados de hash | 0 |

359.686.144 + 1.204.224 + 74.194.944 = 435.085.312. El catálogo queda 9.772.055 bytes por debajo de la base. Esa diferencia es el resto de la base, no una segunda cuenta del catálogo.

La discrepancia anterior mezclaba unidades. 432.005.120 bytes son 412 MiB y se habían leído como «432 MB». 441.678.871 bytes son 421 MiB y se habían leído como «421 MB». En bytes, el catálogo ya cabía dentro de la base. El informe A.3 deja ahora esas dos cifras en bytes y en MiB.

## 6. Indicadores

La función y las consultas independientes devolvieron las mismas cifras. Medicamentos, presentaciones y tipos genéricos se muestran en grupos distintos.

| Indicador | Valor |
|---|---|
| Referencias comerciales | 42.096 |
| Medicamentos | 25.551 |
| Presentaciones | 42.096 |
| Parafarmacia | 0 |
| Medicamentos sin receta | 1.627 |
| Medicamentos con receta | 23.924 |
| Presentaciones sin receta | 2.950 |
| Presentaciones con receta | 39.146 |
| Pendientes de clasificación | 0 |
| Con fotografía | 10.442 |
| Sin fotografía | 31.654 |
| Fotografías autorizadas para publicación | 0 |
| Comercializadas | 20.613 |
| No comercializadas | 21.483 |
| Suspensiones | 1.145 |
| Revocaciones | 7.335 |
| Avisos activos de suministro | 929 |
| Tipos genéricos FF-GEN | 100 |
| Códigos nacionales repetidos | 0 |
| Referencias publicadas o con permiso | 0 |
| Programaciones activas | 0 |

10.442 + 31.654 = 42.096. 2.950 + 39.146 = 42.096. 20.613 + 21.483 = 42.096. 1.627 + 23.924 = 25.551.

## 7. Pruebas

| Prueba | Resultado |
|---|---|
| Acceso con SuperAdmin Total | PASS. La sesión entra en el maestro. |
| Denegación a otro rol | PASS. La cuenta de farmacia ve «Acceso no autorizado». |
| Indicadores frente a consultas independientes | PASS. Coinciden con la tabla anterior. |
| Búsqueda por Código Nacional `600000` | PASS. 5 referencias en 208 ms. |
| Búsqueda por nombre `paracetamol` | PASS. 867 referencias en 128 ms. |
| Búsqueda por principio activo `tramadol` | PASS. 434 referencias en 119 ms. Incluye VELYNTRA, cuyo nombre comercial no contiene esa palabra. |
| Filtros combinados | PASS. Paracetamol, sin receta, autorizado, comercializado y con fotografía: 63 referencias. |
| Paginación | PASS. Página 2 de 3, 25 fichas, con Anterior y Siguiente. Tamaños 25, 50 y 100. |
| Ficha completa | PASS. Apartados comercial, regulatorio, farmacéutico, documentación, imágenes, alertas y trazabilidad. |
| Enlaces oficiales | PASS. Prospecto y ficha técnica en `https://cima.aemps.es/`. |
| Imágenes no autorizadas | PASS. Dos enlaces oficiales, cero imágenes de CIMA incrustadas. El texto indica que la fotografía no se muestra. |
| Alertas | PASS. Cambios recientes, avisos activos y cero incidencias abiertas. |
| Historial de importaciones | PASS. Duración, procesados, altas, actualizaciones, errores y checkpoint. |
| Sincronización manual | PASS. Confirmación, ejecución `e807a94c-d1d3-4678-81c4-cd37b3e4b666`, 2.191 eventos, 9 s, sin errores. Las programaciones siguieron en 0. |
| 100 FF-GEN | PASS. La sección los lista y dice que no son presentaciones. |
| Duplicados de Código Nacional | PASS. 0. |
| Bloqueo comercial | PASS. 0 referencias publicadas o con permiso. La ficha lo dice de forma visible. |
| Regresiones del entorno no aislado | PASS de revisión. `/catalogo` conserva el panel anterior si la base aislada no está configurada. El enlace de taxonomía no cambia. |
| Rendimiento con 42.096 referencias | PASS. Página sin filtro: 12 ms y 25 filas. Indicadores: 144 ms. |
| Aislamiento | PASS. `current_database()` es `farmafacil_cima_a1`. Sin cookie, RLS devuelve 0 referencias. El arranque rechaza otra base, el puerto 54322 y los proyectos de staging y producción. |
| Pruebas de unidad | PASS. 7 de 7 en `npm run test:cima-master`. |

La sincronización manual consultó el registro de cambios del día. No repitió el censo ni la importación completa. Abrir la pantalla no lanza ninguna importación.

## 8. Rendimiento

| Consulta | Tiempo | Filas |
|---|---|---|
| Página sin filtro, 25 registros | 12 ms | 42.096 en total |
| Código Nacional `600000` | 208 ms | 5 |
| Nombre `paracetamol` | 128 ms | 867 |
| Principio activo `tramadol` | 119 ms | 434 |
| Indicadores | 144 ms | una fila de cifras |

Índices añadidos en la migración 111: orden por actualización, filtros de la referencia, fotografías por referencia y por medicamento, y avisos activos.

## 9. Capturas

- `docs/catalog/a4/referencias-pagina-2.png` — cabecera del listado.
- `docs/catalog/a4/ficha.png` — ficha con el bloqueo comercial.
- `docs/catalog/a4/tipos-genericos.png` — los 100 tipos, separados de las presentaciones.
- `docs/catalog/a4/fuentes.png` — CIMA/AEMPS como fuente incorporada.

## 10. Acceso local

La aplicación ya está en marcha:

```text
http://127.0.0.1:3080
```

Si hubiera que volver a arrancarla, desde el worktree y sin detener otros servidores:

```bash
npx next dev -H 127.0.0.1 -p 3080
```

Usa `.env.local`, que no se versiona. La URL de base tiene que ser `127.0.0.1:54540/farmafacil_cima_a1`. La autenticación permanece activa: cookie `ff_cima_session`, ocho horas, HttpOnly. No hay usuario anónimo.

Las cuentas de prueba ya existen. Los correos son `superadmin.cima.a4@farmafacil.local` y `farmacia.cima.a4@farmafacil.local`. Las contraseñas están solo en `.env.cima-a4.local`, también fuera de Git. La primera entra al maestro. La segunda queda en la pantalla de acceso denegado.

El rol de base `ff_catalog_app` no tiene `BYPASSRLS`. Las consultas del maestro exigen el perfil SuperAdmin. No hay botones para publicar, activar medicamentos a clientes ni editar el dato regulatorio oficial.

## 11. Git

Rama `feature/catalogo-maestro-cima`. Sin push y sin merge.

| Commit | Contenido |
|---|---|
| `813ca0d` | Maestro, acceso local, consultas, migraciones 111 y 112. |
| El commit de este informe | Informe A.4, capturas y la aclaración de bytes en A.3. |

`feature/catalogo-maestro-sa-move` (`0e41782`, «Move SuperAdmin master catalog from Tarifas to /catalogo») no es ancestro de esta rama. Solo trasladó el panel antiguo. No se ha fusionado. Las dos ramas tocan `/catalogo`; un merge posterior hay que resolverlo a mano para conservar una sola pantalla.

## 12. Limitaciones

- Esta base no tiene GoTrue ni API de Supabase. El acceso local firma la sesión en la aplicación y sigue pasando por RLS.
- El resto de rutas del menú, salvo el maestro, intenta crear un cliente de Supabase y no forma parte de esta prueba. El listado de farmacias del marco se captura y no tumba el maestro.
- Los 100 FF-GEN están en una tabla reducida a identificador y nombre. No hay farmacias en esta base, así que no se proyectan a ningún catálogo de farmacia.
- Las presentaciones de CIMA todavía no tienen familia ni marca. Un filtro de familia vacío es el resultado correcto. Los laboratorios sí están: la primera página muestra Normon, Cinfa, Stada, Kern, Sandoz, Teva, Aurovitas y Tarbis.
- La taxonomía reutilizada guarda borradores en el navegador. Su persistencia sigue siendo la prevista en la migración 089.
- La miga de pan de la ficha muestra la palabra «referencias» y el identificador.
- Las fotografías de CIMA no se descargan ni se pintan. Solo hay enlace oficial.
- Open Beauty Facts, Open Food Facts, AESAN, EUDAMED y Fedefarma aparecen como pendientes y sin datos. No hay filas fingidas en la base: el catálogo de fuentes no admite todavía esos códigos.
- Los checkpoints de suministro y de reconciliación quedan en cero al cerrar; el historial muestra la fecha consultada y los registros procesados salen de las estadísticas de la ejecución.
- La sincronización manual de esta prueba duró 9 segundos. No se lanzó una segunda a la vez. El botón se desactiva mientras hay una ejecución abierta y el índice único parcial impide dos ejecuciones abiertas del mismo trabajo.

## 13. Fuera de esta fase

No se ha modificado staging ni producción. No se han tocado otros worktrees. No hay cron activado. No se han publicado medicamentos. No hay importación de parafarmacia. Kiosko, catálogo QR, carrito, pedidos, promociones y pagos no se han modificado. La fase B.0 no ha empezado.
