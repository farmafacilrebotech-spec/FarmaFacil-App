# Fase A.3 — Sincronización CIMA y alertas

**Fecha:** 25 de noviembre de 2026.
**Entorno:** worktree `FarmaFacil-App-catalogo-maestro-cima`, rama `feature/catalogo-maestro-cima`, base `farmafacil_cima_a1` en `127.0.0.1:54540`.
**Estado:** sincronización incremental probada en ese entorno. Las programaciones nacen apagadas. Sin cron en staging ni en producción, sin push, sin merge, sin despliegue y sin pantalla de SuperAdmin.

## 1. Cifras de partida

Antes de aplicar la migración 110, la base coincidía con el cierre de A.2.4:

| Cifra | Valor |
|---|---|
| Medicamentos | 25.551 |
| Presentaciones | 42.096 |
| Sin receta | 2.950 |
| Con receta | 39.146 |
| Sin receta, autorizadas y comercializadas | 1.394 |
| Avisos de suministro activos | 932 |
| FF-GEN | 100 |
| CN duplicados | 0 |
| EAN | 0 |
| Publicaciones y flujos | 0 |
| Tamaño de la base | 419 MB |

Tras la sincronización real de hoy siguen 25.551 medicamentos, 42.096 presentaciones, 2.950 sin receta, 39.146 con receta y 1.394 sin receta autorizadas y comercializadas. Los avisos activos pasan a 929: una captura consistente cerró 3 avisos que ya no venían en el listado. Esas 3 filas siguen guardadas, con `active = false`. No se ha borrado historial.

## 2. Arquitectura

El núcleo no conoce los campos de CIMA. Conoce trabajos (`incremental`, `supply`, `reconcile`), firmas de evento, alertas y una decisión de presencia. CIMA es el único conector activo. Medipim, PharmaDB, BOT PLUS, AECOC, Fedefarma, laboratorios, distribuidores, programas de gestión y Excel quedan declarados como `not_connected`. El maestro sigue siendo uno solo. El Código Nacional sigue siendo la identidad comercial. La prioridad de fuentes de A.1 no cambia.

Cada conector futuro implementa su lectura y devuelve hechos ya normalizados. Las alertas salen de la diferencia entre el hecho anterior y el nuevo, no de una tabla propia de CIMA.

Las tareas programadas no están instaladas. La frecuencia vive en `ff_catalog_sync_schedules` y se puede cambiar con un `update`, sin tocar código. Las tres filas de CIMA tienen `enabled = false`.

| Trabajo | Hora local | Días | Solape | Tope de hueco | Reintentos |
|---|---|---|---|---|---|
| Incremental | 03:00 | todos | 1 día | 3 días | 4 |
| Suministro | 08:00 y 16:00 | todos | 0 | 1 día | 3 |
| Reconciliación | 04:00 | domingo | 0 | 1 día | 2 |

La zona es `Europe/Madrid`. A las 03:00 del 25 de noviembre de 2026 corresponden las 02:00 UTC. A las 03:00 del 25 de julio corresponden las 01:00 UTC. El 29 de marzo de 2026 el reloj salta de las 02:00 a las 03:00, así que las 03:00 existen y quedan en las 01:00 UTC. El 25 de octubre de 2026 las 03:00 se repiten; el cálculo se queda con las 02:00 UTC, ya en hora estándar. La hora se guarda en horario local, no en UTC, para que el cambio de hora no desplace la tarea a las 02:00 o a las 04:00 de Madrid.

Un índice único parcial impide dos ejecuciones `running` o `interrupted` del mismo trabajo y la misma fuente. La fecha `synced_through` solo se escribe cuando la ejecución termina bien. Una interrupción deja el checkpoint de página y no mueve esa fecha.

El worker previsto es el propio `scripts/cima-sync.ts`, lanzado por un temporizador externo que lea la tabla. No cabe en una Edge Function: la reconciliación semanal recorre más de 200 páginas y la de presentaciones de A.2.4 tardó unos 10 minutos. `pg_cron` dentro del proyecto de staging o de producción queda descartado. Tampoco un cron de Vercel del despliegue que usa la otra sesión.

La petición manual de A.4 es `ff_catalog_sync_request`. Exige `platform.pharmacies.write`, encola la petición y la rechaza si ese trabajo ya está abierto. No llama a CIMA desde el navegador.

## 3. Endpoints y prueba real del registro de cambios

`GET /registroCambios` sin fecha responde 204. Con `fecha=DD/MM/YYYY` devuelve los cambios desde ese día, incluido, en páginas de 200 y con `totalFilas`, `pagina` y `tamanioPagina`. La página posterior a la última responde total 0. La fecha de la consulta es un día civil. Cada fila trae `fecha` en milisegundos.

El 25 de noviembre de 2026, `fecha=25/11/2026` declaró 2.191 filas en 11 páginas. La última traía 191. El total no cambió entre páginas. `fecha=24/11/2026` declaró 4.340 y `fecha=18/11/2026` declaró 13.307: el parámetro acumula desde esa fecha, no lista solo ese día.

Tipos vistos hoy: 7 de tipo 1 y 2.184 de tipo 3. No apareció el tipo 2. El importador trata el tipo 1 como alta, el tipo 2 como baja confirmada y el tipo 3 como modificación. Una baja solo queda confirmada si la ficha responde 204. Si la ficha sigue existiendo, no se retira la referencia.

Códigos de cambio vistos: `matinf` (2.015 filas solo con ese código), `prosp`, `ft`, `fotos`, `estado`, `comerc`, `otros`, `psum` y 7 filas sin código, que coinciden con los tipos 1. El listado identifica medicamentos por `nregistro`. No trae una fila por Código Nacional. Los cambios de presentación se leen de la ficha del medicamento que sí ha cambiado.

`matinf` solo no descarga la ficha. `psum` solo tampoco: lo recoge el trabajo de suministro. El resto pide `GET medicamento?nregistro=`. Las presentaciones embebidas no traen `receta`; heredan la del medicamento para no quedar clasificadas como desconocidas. Si la propia presentación trae otra receta, la clase queda UNKNOWN y se abre el conflicto que ya existía en A.2.

La sincronización real de las 11:59 UTC leyó las 2.191 filas, descargó 176 fichas y dejó pasar 2.015 materiales informativos. Duró 36 segundos. Insertó 0 medicamentos y 0 presentaciones. Actualizó 340 presentaciones porque la ficha trae una forma distinta de la fila del listado general. Los 176 medicamentos ya tenían el mismo hash. Los UUID no se multiplicaron: siguen 42.096 códigos y 0 duplicados.

La repetición inmediata, ya con los eventos guardados, volvió a leer el listado en 9 segundos y no descargó ninguna ficha. Alertas nuevas: 0.

## 4. Checkpoints y reconciliación

El checkpoint de la incremental guarda la fecha consultada, la página siguiente y el total declarado. Se confirma al terminar la página, después de aplicar y de registrar los eventos. `synced_through` quedó en 2026-11-25 solo al cerrar bien. La ventana de solape es de 1 día: la siguiente ejecución vuelve a pedir ese día y descarta por firma lo ya visto. Si el hueco supera `max_days`, el trabajo se detiene y no avanza la fecha. Ese tope se cambia en la tabla.

La reconciliación semanal usa `GET /presentaciones?pagina=N` y los dos listados de medicamentos por `autorizados`. No usa `comerc=0`. No borra una referencia que falte en la respuesta. Si el recorrido termina con el mismo total y los mismos códigos únicos, la ausencia queda como `absent_pending`. Una baja confirmada solo sale del tipo 2 con ficha 204 y se anota como `withdrawn`. Una paginación rota anota `sync_error` y no marca ausencias.

La prueba de una página leyó 200 filas de un total declarado de 42.096 y dejó `absenceMarked = false`. No se recorrieron las 211 páginas otra vez: el censo completo se había cerrado esta misma mañana y repetirlo no aporta una ausencia nueva. El trabajo completo está en `scripts/cima-sync.ts reconcile` y solo marca ausencias cuando `fetched` coincide con el total.

## 5. Alertas

Quedan en `ff_catalog_regulatory_alerts`, visibles para una lectura de plataforma y sin envío a clientes ni a farmacias.

| Alerta | Filas de hoy |
|---|---|
| Material informativo de seguridad | 2.020 |
| Prospecto | 97 |
| Ficha técnica | 45 |
| Fotografía | 3 |

No hubo altas de medicamento ni de presentación fuera del censo de esta mañana, ni cambios de receta, ni suspensiones, ni revocaciones, ni cambios de comercialización en los hechos ya almacenados. Las pruebas de esos casos se hicieron con fichas sintéticas dentro de una transacción que terminó en `rollback`. Los 51 errores de fechas antiguas siguen abiertos. No se ha inventado ninguna fecha.

## 6. Problemas de suministro

El trabajo lee `psuministro` hasta tres veces si el total cambia entre páginas. Guarda lo recibido. Solo cierra avisos cuando una pasada es estable: mismo total en todas las páginas y recuento igual al total. Cerrar pone `active = false` y conserva la fila, la nota, el inicio y la fecha prevista. No toca la comercialización ni el stock de `pharmacy_products`.

Hoy la primera pasada ya fue estable: 929 avisos y el total 929 en las cinco páginas. Se vincularon por Código Nacional exacto. Se cerraron 3 que ya no estaban. Quedan 929 activos y 3 históricos. No hubo códigos sin presentación. La prueba sintética de una paginación incoherente cerró 0 avisos y retuvo el cierre. Un código sin ficha quedó como incidencia pendiente y no creó referencia.

## 7. Almacenamiento y coste

| Pieza | Tamaño |
|---|---|
| Base completa | 441.678.871 bytes (421 MiB) |
| Payloads, índices incluidos | 182 MB, de ellos 30 MB de índices |
| Hechos normalizados | 174 MB, de ellos 23 MB de índices |
| Medicamentos y presentaciones | 15 MB y 14 MB |
| Alertas regulatorias nuevas | 1 MB |
| Eventos de sincronización | 624 KB |

Hay 101.892 payloads y 0 copias del mismo hash. La clave única es fuente, tipo, clave y hash. Insertar otra vez un payload ya guardado choca con esa clave y el recuento no cambia. La consulta que multiplicaba cada payload por cada tabla no forma parte del código: `ff_catalog_superadmin_stats()` calcula el tamaño y el recuento en subconsultas separadas. El catálogo ocupa 432.005.120 bytes (412 MiB) y la base 441.678.871 bytes (421 MiB). El catálogo queda dentro de la base. La cifra de 432 MB mezclaba megabytes decimales del catálogo con mebibytes de la base. La fase A.4 separa cuerpo, almacenamiento auxiliar e índices, y los suma una sola vez. Una prueba de regresión rechaza el resultado falso de 40 TB y de 3.464.328 payloads.

No se ha borrado ni comprimido nada. La conservación propuesta, para una autorización posterior, es mantener el último payload de cada hash, conservar los eventos y las alertas, y archivar los logs de ejecución de más de un año. Los hechos y los errores de importación se quedan.

Crecimiento anual estimado, sin borrar lo que ya hay:

| Escenario | Supuesto | Crecimiento |
|---|---|---|
| Diario como el de hoy, con deduplicación | Unos 2.200 eventos y el mismo número de alertas, fichas ya conocidas | Unos 0,6 GB al año en eventos y alertas |
| Cambios de ficha reales | 40 fichas nuevas al día, a 1,7 KB | Unos 25 MB al año de payloads |
| Reconciliación semanal sin deduplicar | 42.096 presentaciones por semana, a 1,4 KB | Unos 3,2 GB al año |
| Reconciliación semanal con el hash actual | Solo se guarda lo que cambia | El escenario diario |

Un proyecto Supabase de catálogo no sale gratis: el plan Pro publica 8 GB de base incluidos y factura el exceso por GB, además del cómputo. 421 MB caben en esos 8 GB. El escenario sin deduplicar es el que acercaría el exceso. El worker no está alojado en Supabase en esta fase.

## 8. Presentaciones sin receta autorizadas y comercializadas

Sobre las 1.394. Una fotografía disponible es una URL oficial guardada. Una fotografía autorizada para publicación tiene licencia `commercial_cleared`. Hoy no hay ninguna: el candado de medios lo impide y el recuento es 0.

| Dato | Número |
|---|---|
| Con fotografía disponible | 525 |
| Sin fotografía disponible | 869 |
| Con foto de envase disponible | 513 |
| Con foto de forma farmacéutica disponible | 520 |
| Autorizadas para publicación | 0 |
| Con prospecto | 1.356 |
| Con ficha técnica | 1.301 |
| Con ATC | 1.394 |
| Con principios activos | 1.394 |
| Con problema de suministro activo | 26 |
| Laboratorios | 186 |

No se han descargado imágenes. La foto disponible cuenta si está enlazada a la presentación o al medicamento. ATC, principios activos y ficha técnica salen de la ficha del medicamento. El laboratorio es el nombre distinto guardado en la presentación.

## 9. Preparación de A.4

`ff_catalog_sync_status()` devuelve programaciones, última fecha exitosa, último intento, ejecuciones abiertas, las doce últimas ejecuciones con duración y cifras, alertas por tipo, incidencias pendientes, errores de importación abiertos y bytes de base, payloads y catálogo. `ff_catalog_superadmin_stats()` añade el recuento de payloads, los duplicados y la cobertura de las presentaciones sin receta autorizadas y comercializadas, separando fotos disponibles de fotos autorizadas para publicación. `syncBoard` añade la próxima hora prevista de cada franja, también cuando la tarea sigue apagada. Hoy, con las tareas apagadas, la próxima incremental cae el 26 de noviembre a las 03:00 de Madrid, el suministro a las 16:00 de hoy y a las 08:00 de mañana, y la reconciliación el domingo 29 a las 04:00.

No hay pantalla nueva.

## 10. Pruebas

| Prueba | Resultado |
|---|---|
| Alta de medicamento y presentación | PASS, transacción revertida |
| Modificación de un medicamento | PASS, revertida |
| Cambio de necesidad de receta | PASS, revertido |
| Suspensión y revocación | PASS, revertidas |
| Cambio de comercialización | PASS, revertido |
| Alta y cierre de suministro | PASS; el cierre real de 3 avisos conservó la fila |
| Paginación incoherente | PASS, 0 cierres |
| Interrupción y checkpoint | PASS en el diseño: la fecha definitiva solo se escribe al completar; la prueba de una página no marcó ausencias |
| Recuperación | PASS, el comando `resume` continúa la página guardada |
| Ejecuciones simultáneas | PASS, el segundo insert viola el índice único |
| Reintentos agotados | PASS, el máximo guardado es 4 y `canRetry(4, 4)` es falso |
| Idempotencia | PASS, 0 alertas y 0 fichas en la repetición |
| UUID | PASS, el código real probado conservó su UUID y el censo sigue en 42.096 |
| Sin duplicados | PASS |
| 100 FF-GEN | PASS |
| Bloqueos comerciales | PASS, 0 flujos y 0 publicaciones |
| Aislamiento | PASS, 0 filas en `pharmacy_products` y base `farmafacil_cima_a1` |
| Payloads idénticos | PASS, 0 duplicados y el segundo insert del mismo hash es rechazado |
| Consulta de estadísticas sin producto cartesiano | PASS, 101.892 payloads y catálogo de 432 MB, no 40 TB |
| Fotos disponibles frente a fotos publicables | PASS, 525 disponibles y 0 autorizadas |
| ATC, principios activos, ficha técnica y laboratorios | PASS, 1.394, 1.394, 1.301 y 186 |
| Tareas automáticas | PASS, 0 programaciones activas y sin `pg_cron` en la base aislada; no se ha tocado staging ni producción |
| Catálogos existentes | PASS |
| Sincronización real | PASS, 2.191 eventos, 176 fichas, 36 segundos |
| Tests `test:cima-sync` | 15 PASS |
| Tests `test:cima-import` | 15 PASS |

## 11. Riesgos

La reconciliación semanal completa no se ha ejecutado hoy. El simulacro de una página demuestra que una respuesta parcial no declara ausencias. El tipo 2 no ha aparecido en el día de la prueba. El listado de cambios no detalla por Código Nacional: una presentación puede cambiar sin que el medicamento entre en el registro hasta la reconciliación semanal. Los 2.015 `matinf` de un solo día pueden repetirse cada jornada y son el crecimiento principal si no se archivan los eventos. Las tres programaciones siguen con `enabled = false`. No hay extensión `pg_cron` en la base aislada y no se ha activado ninguna tarea en staging ni en producción.

No se inicia la fase A.4.

## 12. Git

Worktree independiente. Sin push, sin merge y sin despliegue. Migración `110_catalog_sync_v1.sql`. El código de la fase está en `dece99e`, el cierre de las estadísticas en `6874133` y el informe en `37aff23`.
