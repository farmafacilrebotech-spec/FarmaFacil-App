# Fase A.2 — Importación CIMA/AEMPS

**Rama:** `feature/catalogo-maestro-cima`  
**Worktree:** `/Users/pilar/Desktop/Proyectos/FarmaFacil-App-catalogo-maestro-cima`  
**Base:** `farmafacil_cima_a1` en `127.0.0.1:54540`, contenedor `ff-cima-catalog-a1`  
**Fecha de las consultas:** 25 de noviembre de 2026  
**Estado:** importación del listado comercializado terminada en la base aislada. El conjunto de presentaciones no comercializadas no está completo. Sin publicación, sin cron, sin cambios de kiosko ni de QR, sin despliegue y sin merge.

## 1. Arquitectura

El importador escribe en la identidad comercial de la fase A.1. No crea otro maestro ni otra pantalla. Cada presentación con Código Nacional válido es una referencia comercial. El número de registro AEMPS sigue siendo el medicamento y puede agrupar varias presentaciones. Un medicamento sin Código Nacional no genera referencia.

El cliente (`lib/cima/client.ts`) llama a `https://cima.aemps.es/cima/rest/` sin credenciales. Cada petición tiene un tiempo máximo de 45 segundos, hasta cuatro intentos y espera de 500, 1.000, 2.000 y 4.000 ms ante 429, 500, 502, 503, 504 o un fallo de red. Un 204 es una página vacía. Un 4xx no se reintenta. Hay una pausa de 150 ms entre inicios y, en fichas y notas, como máximo dos peticiones a la vez. Una señal de cancelación detiene el proceso en el último lote ya confirmado.

La paginación exige que la suma de filas coincida con `totalFilas`. Una página corta antes de ese total aborta la fase. El punto de reanudación es el JSON `checkpoint` de `ff_catalog_import_runs`, confirmado en la misma transacción que el lote.

`ff_catalog_cima_apply` solo lo ejecuta el propietario de la base. `authenticated` y `anon` no tienen permiso. La función no escribe EAN ni GTIN, no asigna `PARAPHARMACY`, no cambia `publication_status` ni `legal_publication_grant`, y no toca `pharmacy_products` ni `ff_master_catalog_products`. El cuerpo original queda en `ff_catalog_source_payloads`.

`receta = false` es OTC. `receta = true` es PRESCRIPTION. Si falta o contradice la ficha del medicamento, la referencia queda UNKNOWN, pendiente, y sin flujo comercial. En esta carga ninguna presentación llegó sin `receta`. Comercializado y autorizado se guardan por separado: un suspendido o revocado puede seguir con `comerc = true`.

## 2. Archivos

Creados:

- `lib/cima/client.ts`
- `lib/cima/map.ts`
- `lib/cima/checkpoint.ts`
- `lib/cima/import.test.ts`
- `scripts/cima-import.ts`
- `supabase/migrations/108_catalog_cima_import_v1.sql`
- `docs/catalog/FASE_A2_IMPORTACION_CIMA.md`

Modificado: `package.json`, con el script `test:cima-import`.

La migración 108 añade a la identidad de A.1 las columnas `receta`, `administration_routes` y `has_safety_notes` del medicamento, y `authorization_status` y `supply_flag` de la referencia. Crea `ff_catalog_import_runs`, `ff_catalog_import_errors` y `ff_catalog_source_payloads`. Se aplicó solo en `farmafacil_cima_a1`.

## 3. Endpoints

| Uso | Ruta |
|---|---|
| Medicamentos autorizados | `medicamentos?autorizados=1` |
| Medicamentos no autorizados | `medicamentos?autorizados=0` |
| Presentaciones comercializadas | `presentaciones?comerc=1` |
| Presentaciones que el filtro `comerc=0` devuelve | `presentaciones?comerc=0` |
| Ficha | `medicamento?nregistro=` |
| Presentación | `presentacion/{cn}` |
| Problemas de suministro | `psuministro` |
| Notas de seguridad | `notas?nregistro=` |
| Laboratorio, sonda | `maestras?maestra=6&nombre=CINFA` (HTTP 200) |
| Formas farmacéuticas, sonda | `maestras?maestra=3` (HTTP 204) |

ATC, vías, cantidades de principio activo, prospecto y ficha técnica salen de la ficha del medicamento. Las formas farmacéuticas no tienen un maestro utilizable en `maestra=3`; el nombre llega en `formaFarmaceutica` de cada ficha. Las fotos se registran como URL, tipo (`materialas` o `formafarmac`) y fecha. No se descargan bytes ni se generan imágenes.

## 4. Cifras de la carga

Ejecución `42ec2720-a860-4649-a165-8e23d1e3f0ba`, del 25 de noviembre de 2026, 06:55:22 a 08:51:50 UTC. Hubo una pausa de cerca de un minuto para corregir fechas anteriores al año 1 y reanudar en la página 14 de presentaciones comercializadas. La base ocupa 323 MiB. Los payloads originales ocupan 141 MiB.

| Conjunto | Número |
|---|---:|
| Medicamentos | 25.551 |
| Medicamentos autorizados | 20.543 |
| Medicamentos suspendidos | 667 |
| Medicamentos revocados | 4.341 |
| Medicamentos comercializados | 16.142 |
| Medicamentos no comercializados | 9.409 |
| Medicamentos sin receta | 1.627 |
| Medicamentos con receta | 23.924 |
| Medicamentos sin dato de receta | 0 |
| Medicamentos con ATC | 25.551 |
| Presentaciones importadas | 20.651 |
| Referencias nuevas en la ejecución completa | 20.244 |
| Referencias ya existentes, actualizadas | 5 |
| Referencias ya existentes, sin cambio de contenido | 400 |
| Presentaciones sin receta | 1.397 |
| Presentaciones con receta | 19.254 |
| Referencias autorizadas y comercializadas | 20.610 |
| Referencias suspendidas o revocadas | 40 |
| Referencias no comercializadas | 38 |
| Referencias con problema de suministro vinculado | 919 |
| Referencias con fotografía | 6.695 |
| Referencias sin fotografía | 13.956 |
| Fotos de envase (`materialas`) | 12.576 |
| Fotos de forma farmacéutica (`formafarmac`) | 12.636 |
| Referencias con prospecto | 20.408 |
| Referencias con ficha técnica | 19.790 |
| Conflictos abiertos | 73 |
| Errores registrados | 64 |
| FF-GEN | 100 |
| Filas de `pharmacy_products` | 0 |
| EAN o GTIN inventados | 0 |
| Referencias con flujo comercial permitido | 0 |

Los 1.395 de presentaciones comercializadas sin receta que ya estaban contados en A.0 reaparecen aquí como 1.394 autorizadas comercializadas más 1 suspendida comercializada. Las 19.218 con receta son 19.216 autorizadas comercializadas más 2 suspendidas comercializadas. Los tres medicamentos comercializados y no autorizados siguen siendo TUSELIN (47622, suspendido, sin receta), MENINGITEC (69333, suspendido, con receta) y XYREM (05312001, revocado, con receta).

La paginación cuadró en todas las fases recorridas: 20.543, 5.008, 20.613, 36 y 932. La última página de presentaciones comercializadas trajo 13 filas, como correspondía a 20.613.

## 5. Fechas anteriores al año 1

51 fichas traían una fecha que `Date.toISOString` expresa con año negativo. PostgreSQL rechaza ese texto (`time zone displacement out of range`) y, en el primer intento, rechazaba la fila entera. El proceso se detuvo en un checkpoint válido. Al reanudar se volvieron a pedir esas 51 claves. El medicamento o la presentación quedó guardado, la columna de fecha quedó NULL y el epoch original sigue en el payload. El motivo está en `ff_catalog_import_errors`, asociado a la clave. No se sustituyó la fecha por otra inventada.

## 6. Problemas de suministro sin presentación

De 932 avisos, 919 enlazan con una referencia ya importada. 13 códigos no estaban en el conjunto importado. No se creó ninguna referencia para ellos. Los 13 existen en CIMA como `GET presentacion/{cn}` con `comerc = false`. Forman parte del hueco descrito en la sección 7, no de un descarte del validador.

## 7. Por qué hay 20.613 presentaciones comercializadas y solo 36 no comercializadas

No es un filtro accidental del importador ni una pérdida de paginación. El parámetro `comerc=0` no devuelve el complemento de `comerc=1`.

Consultas directas del 25 de noviembre de 2026:

| Consulta | HTTP | `totalFilas` | Páginas | Registros únicos | `comerc` true | `comerc` false |
|---|---:|---:|---:|---:|---:|---:|
| `GET /presentaciones` | 204 | — | — | 0 | — | — |
| `GET /presentaciones?pagina=` | 200 | 42.096 | 211 | 42.096 | 20.613 | 21.483 |
| `GET /presentaciones?comerc=1` | 200 | 20.613 | 104 | 20.613 | 20.613 | 0 |
| `GET /presentaciones?comerc=0` | 200 | 36 | 1 | 36 | 0 | 36 |
| `GET /medicamentos?autorizados=0` | 200 | 5.008 | 26 | 5.008 medicamentos | — | — |

20.613 + 36 = 20.649. El listado paginado sin el parámetro `comerc` tiene 42.096 códigos nacionales distintos, sin página corta y sin código repetido. La diferencia es de 21.447 presentaciones.

Esas 21.447 tienen `comerc = false` en el listado general y no aparecen en `comerc=0`. Las 36 que sí devuelve ese filtro tienen, todas, `estado.aut` vacío y `estado.rev` informado. En el listado general, una presentación no comercializada puede seguir teniendo fecha de autorización. El parámetro y el campo booleano no significan lo mismo.

Se recorrieron las 211 páginas solo para contar. No se importaron.

Muestra de 20 medicamentos no autorizados, elegidos de la base y contrastados con `GET medicamento?nregistro=`: los 20 responden HTTP 200, todos tienen al menos una presentación y esas presentaciones suman 36. Cada una tiene `comerc = false`, está en las 42.096 y no está almacenada. El detalle del medicamento y el listado `presentaciones?pagina=` coinciden en esa muestra. El listado `comerc=0` no las contiene.

Los 20.651 códigos almacenados están todos dentro de las 42.096. No hay ninguno fuera. El importador no los rechazó en la normalización: la fase de presentaciones solo pidió `comerc=1` y `comerc=0`, y el contador de rechazos no aumentó en esas páginas salvo los tres casos de fecha ya recuperados.

### Propuesta, no aplicada

Añadir una fase `presentaciones?pagina=N`, 211 páginas, sin el parámetro `comerc`. La identidad sigue siendo el Código Nacional, así que las 20.613 comercializadas conservan su UUID y se insertan las presentaciones históricas que faltan. Después se pueden reaplicar los 13 avisos de suministro guardados, que entonces encontrarían su presentación. No se debe tratar `comerc=0` como el censo de no comercializadas. Esta fase no se ha ejecutado.

## 8. Segunda importación

No se repitieron las 25.551 fichas contra CIMA. `scripts/cima-import.ts replay` volvió a aplicar los 80.067 payloads ya guardados. Duración: 5 min 38 s, unas 238 filas por segundo, sin rechazos.

| Resultado | Número |
|---|---:|
| Referencias nuevas | 0 |
| Referencias actualizadas | 3 |
| Referencias sin cambio | 20.658 |
| Medicamentos nuevos | 0 |
| Medicamentos actualizados | 2 |
| Medicamentos sin cambio | 51.054 |
| Hash de Código Nacional y UUID, antes y después | `f3cc5668860d048708543ce61e985145` |

El hash no cambió y no hay códigos nacionales duplicados. Las cinco actualizaciones reescribieron fichas ya existentes porque el hash normalizado no coincidía con el almacenado; no crearon otra referencia. Cuatro de esos payloads nuevos volvieron a entrar en el mismo recorrido porque su UUID de fila quedó por delante del cursor. Por eso el contador de filas vistas es 80.071 y no 80.067.

Prueba adicional en vivo, 20 llamadas reales: 4 medicamentos sin receta, 4 con receta, 2 suspendidos, 2 revocados y 8 presentaciones. Las 12 fichas de medicamento no cambiaron. Las 8 presentaciones se actualizaron porque `GET presentacion/{cn}` trae más campos que la fila del listado. El hash de identidades siguió igual y no hubo referencias nuevas.

## 9. Pruebas

| Prueba | Resultado |
|---|---|
| 100 FF-GEN intactos | PASS |
| Sin CN duplicado | PASS |
| Varias presentaciones del mismo medicamento, identidades distintas | PASS, en la muestra y en el censo |
| UUID estable tras la segunda importación | PASS |
| Suspendidos y revocados sin flujo comercial | PASS |
| Sin receta también sin flujo comercial | PASS |
| Sin EAN inventado | PASS |
| Referencias sin fotografía importadas | PASS, 13.956 |
| Ausencia de `receta` no clasifica como parafarmacia | PASS en test unitario; en la carga real no hubo `receta` ausente |
| Reanudación tras interrupción | PASS, página 14 tras la pausa de fechas |
| Errores registrados | PASS, 51 fechas y 13 suministros |
| RLS y aislamiento: sin bindings, sin grants, sin publicación | PASS |
| `pharmacy_products` sin cambios | PASS, 0 filas |
| Sin credenciales de servicio en el cliente | PASS |
| Todo en `farmafacil_cima_a1` | PASS |
| Tests unitarios `test:cima-import` | 14 PASS |

La prioridad de fichas sin receta no se adelantó a mitad del recorrido: la carga iba bien, con el cursor avanzando, y detenerla para reordenar habría interrumpido un proceso sano. Las 1.627 fichas sin receta quedaron cubiertas al terminar el orden por número de registro, incluidas las que aún no tenían ATC cuando se revisó el avance.

## 10. Git

Worktree independiente. La rama no está en origin y no se ha fusionado. El otro directorio de trabajo no se ha modificado.

## 11. Riesgos y fase A.3

El catálogo de presentaciones no comercializadas está incompleto a propósito hasta aceptar la fase `presentaciones?pagina=`. Mientras tanto, 5.005 medicamentos no autorizados no tienen ninguna referencia comercial, porque sus presentaciones están en ese hueco.

Las fotos y los PDF siguen sin licencia comercial (`not_commercially_cleared`). No hay sincronización programada. Los medicamentos no entran en catálogo público, kiosko, carrito, pedidos, reservas, pagos, promociones ni recomendaciones comerciales.

No se inicia la fase A.3 sin autorización expresa. La pieza pendiente de decidir, antes de ampliar el importador, es si se carga el listado de 42.096 presentaciones.
