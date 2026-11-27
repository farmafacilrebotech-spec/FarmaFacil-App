# Fase B.1.1 — Nomenclátor y recuperación de catálogos existentes

Entorno: worktree `FarmaFacil-App-catalogo-maestro-cima`, rama `feature/catalogo-maestro-cima`, base `farmafacil_cima_a1`, `http://127.0.0.1:3080`.

La fase incorpora 4.675 efectos y accesorios en alta del Nomenclátor de Facturación de noviembre de 2026 al maestro interno. Una referencia identificada no necesita fotografía. Ninguna queda publicada ni ofrecida a clientes. No hay commit, push, fusión ni despliegue. Las programaciones siguen desactivadas. La revisión jurídica definitiva sigue pendiente.

## Estados de una referencia

| Estado | Qué exige | Situación de este lote |
| --- | --- | --- |
| Identificada | Código nacional, nombre oficial, fuente y fecha de la fuente | Las 4.675. `validation_status = pending`, `publication_status = internal`, etapa `identified` en el hecho de origen |
| Validada | Una segunda comprobación, humana o de otra fuente, que confirme la identidad | Ninguna |
| Enriquecida | EAN, marca, categoría de FarmaFácil o fotografía con derechos verificados | Ninguna. Esos datos no se han inventado |
| Publicable | Concesión jurídica y desbloqueo expreso del flujo comercial | Ninguna. La alta en el nomenclátor no autoriza la venta en FarmaFácil |

La fotografía y sus derechos se gestionan aparte. Este lote no descarga imágenes.

## Condiciones de reutilización

Consultadas el 27 de noviembre de 2026. El extracto fechado está en `docs/catalog/b11/condiciones-reutilizacion-2026-11-27.md`.

El aviso legal de https://www.sanidad.gob.es/avisoLegal/ permite la reutilización comercial de la información del sitio, salvo indicación expresa en contrario, si no se desnaturaliza el contenido, se cita la fuente y se indica la fecha de actualización. Los logos y signos del portal quedan fuera. El Ministerio declara respeto a los derechos de terceros.

La página https://www.sanidad.gob.es/profesionales/nomenclator.do publica el fichero de noviembre de 2026 y una exención de responsabilidad: la información es general, puede no ser exhaustiva y solo el texto impreso firmado por la Dirección General de Cartera Común de Servicios del SNS y Farmacia es oficial y auténtico. Esa cláusula no prohíbe la reutilización. Obliga a no presentar la copia interna como el texto auténtico.

No apareció una restricción incompatible con guardar, en el maestro interno, el código nacional, el nombre oficial, el tipo de efecto o accesorio, el laboratorio ofertante, el estado y la fecha de alta. La importación siguió adelante con esa lectura. El dictamen jurídico definitivo no está cerrado.

Quedan fuera del precio de la farmacia la aportación del beneficiario, el PVP con IVA y el precio de referencia. Esos importes se conservan solo dentro del JSON de auditoría, bajo `financing_not_pharmacy_price`. Los nombres pueden contener signos de terceros: se guardan como texto oficial del nomenclátor, sin logotipos y sin tratarlos como autorización del laboratorio.

## Importación

Fichero ya recuperado: `/tmp/ff-b0-nom.xls`, hoja `PRODUCTOS`, 20.655 filas de datos. No se volvió a descargar.

| Clasificación de la fila | Filas | Destino |
| --- | --- | --- |
| Medicamento, con tipo de fármaco informado | 15.880 | Excluidas. Siguen en CIMA cuando ya estaban |
| Efecto o accesorio en alta, con nombre, laboratorio y CN de 6 o 7 dígitos | 4.675 | Incorporadas |
| Accesorio en baja | 1 | Excluida. CN 487231, PRIM CONFORT LIGERA PTL-T 500ML 30U, baja por exclusión de financiación individualizada |
| Fila incompleta, sin nombre o sin laboratorio | 99 | Excluida |
| CN con formato no válido | 0 | — |

La muestra de 50 se cargó primero. Los identificadores, la clase `SNS_ACCESSORY`, la fuente, la ausencia de duplicados y el bloqueo comercial cuadraron. Después se completó el lote solo en `farmafacil_cima_a1`. Una segunda pasada con el mismo fichero dejó 4.675 filas y los mismos UUID.

Cada referencia conserva un UUID interno, un código nacional, el nombre oficial, el nombre genérico del accesorio, el código y el nombre del laboratorio ofertante, el estado ALTA, la fuente `nomenclator_sns`, la edición `2026-11` y el hecho `nomenclator_accessory` con la atribución y la fecha de la consulta legal. No hay EAN, marca, imagen ni categoría de la taxonomía de FarmaFácil. El nombre genérico del nomenclátor se guarda en `family_label` para poder verlo en la ficha; no entra en el filtro de familias.

Si un código nacional ya pertenece a un medicamento o a otra clase, la función `ff_catalog_register_nomenclator_accessory` rechaza la fila y no reescribe la referencia.

El medicamento CN 765835, OPENVAS PLUS 40 mg/25 mg, presente en el fichero y ausente del maestro CIMA, no forma parte de este lote. Es un hueco de sincronización de medicamentos, no un accesorio.

## Maestro SuperAdmin

El menú lateral no cambia. Las referencias aparecen en el maestro existente.

- El filtro Tipo incluye «Efecto y accesorio».
- El indicador separa 42.096 presentaciones CIMA y 4.675 efectos y accesorios, identificados y sin publicar.
- La fuente CIMA/AEMPS y la fuente Nomenclátor del Ministerio de Sanidad se muestran por separado, ambas como incorporadas y con uso interno pendiente de revisión de derechos.
- La búsqueda, el resto de filtros, la ordenación y la paginación siguen en la misma pantalla.
- Open Beauty Facts, Open Food Facts, AESAN, EUDAMED y Fedefarma siguen sin conexión y sin datos cargados.

Capturas en `docs/catalog/b11/`:

- `indicadores-cima-y-accesorios.png`
- `filtro-tipo-efecto-accesorio.png`
- `listado-efectos-accesorios.png`
- `fuentes-cima-y-nomenclator.png`
- `ficha-bloqueo-comercial.png`

## Catálogos Excel y CSV localizados

Búsqueda de solo lectura. No se ha modificado, movido, eliminado ni importado ningún archivo. En Descargas, hasta dos niveles, no hay `.xlsx`, `.xls` ni `.csv`. Los CSV de diagnósticos y de copias de staging no son catálogos comerciales y no se han abierto como tales.

| Archivo | Ruta representativa | Fecha | Filas | Columnas | CN | EAN | Marcas | Procedencia | Derechos |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Catálogo maestro genérico | `data/catalogo/Catalogo_Maestro_FarmaFacil_100.xlsx` | 25/11/2026 | 100 tipos | Identificador, categoría, subcategoría, tipo genérico, marca, precio y campos de solicitud | No | No | Vacías. El propio título dice que no hay marcas ni referencias comerciales | Artefacto interno de los 100 FF-GEN | Propio de FarmaFácil. Ya está en el maestro |
| Plantilla QA de parafarmacia | `docs/qa/PLANTILLA_IMPORT_CATALOGO_PARAFARMACIA_QA.xlsx` y el CSV homónimo | 25/11/2026 | 27 | Producto, EAN, SKU, PVP, stock, categoría, marca, descripción | No | Sí, serie inventada 2920000000 | QA Labs y otras de prueba | Fichero ficticio de QA | No reutilizable como catálogo real |
| Plantilla de importación vacía | `.worktrees/catalog-import-template/data/catalogo/import-template/Plantilla_Catalogo_FarmaFacil.xlsx` | 02/11/2026 | 0 | Plantilla de mapeo, sin filas de producto | No | No | No | Plantilla de desarrollo | No es un catálogo |
| Plantilla de prueba de importación | El mismo directorio, `Plantilla_Catalogo_FarmaFacil_PRUEBA.xlsx` | 01/11/2026 | 10 | CodBarras, existencias, familia, referencia interna, descripción, laboratorio, precio | No | Códigos de ejemplo | Genérico, CleanLab y similares, de ejemplo | Datos de prueba | Pendientes y, por el contenido, no comerciales |
| Plantillas de cartera | `.worktrees/cartera-farmacias-import-template/data/cartera/import-template/` | 01/11/2026 | 0 y 11 | NIF, farmacia, dirección y contacto | No | No | No aplica | Farmacias de demostración | No es un catálogo de productos |
| Muestra antigua | `/Users/pilar/Desktop/Proyectos/Revisar/FarmaFacil_old/project_mezcla/samples/products.csv` | 23/09/2025 | 12 | Categoría, SKU, nombre, precio, imagen de picsum, stock | No | No | No | Demostración antigua, con nombres de medicamentos | No reutilizable |

Las copias del Excel de 100 tipos que aparecen en otros worktrees son el mismo artefacto. No se han tocado.

El Excel comercial de unas 2.000 filas, el de la importación del 24 de noviembre de 2026 en la farmacia de prueba de staging, no está en la documentación, en las carpetas de proyecto ni en Descargas. El resumen de aquella importación cita marcas reales y no guarda EAN ni código nacional. No se ha consultado staging. El porcentaje de coincidencia no se puede calcular. Hace falta que se aporte ese archivo.

## Consulta independiente de fuentes abiertas

AESAN, Open Beauty Facts y Open Food Facts no se importan.

La consulta posterior, si se autoriza, debe partir de un identificador que FarmaFácil ya tenga, código nacional o EAN exacto. Una coincidencia de nombre no identifica una referencia. El resultado se guarda como evidencia de contraste, con su licencia, y no se copia a la fila propietaria del maestro. Separar tablas no cumple por sí solo la ODbL ni la CC-BY-SA de las fotografías. No se descargan imágenes en esa consulta. El dictamen jurídico sigue siendo previo a cualquier almacenamiento de esos contenidos.

## Pruebas

| Prueba | Resultado |
| --- | --- |
| Base aislada | PASS. `current_database()` es `farmafacil_cima_a1`. El puerto 3080 sigue en escucha |
| 42.096 presentaciones CIMA | PASS. 2.950 sin receta y 39.146 con receta. El indicador y el filtro Sin receta muestran 2.950 |
| 100 FF-GEN | PASS. `ff_master_catalog_products` tiene 100 filas y el indicador muestra 100 |
| 4.675 accesorios | PASS. Clase `SNS_ACCESSORY`, filtro y fuente coinciden en 4.675. El listado completo suma 46.771 |
| Duplicados de CN | PASS. 0 |
| UUID | PASS. La segunda carga del mismo fichero conservó los UUID. La ficha del CN 400011 responde con el mismo identificador interno |
| Trazabilidad | PASS. 4.675 hechos `nomenclator_accessory`, fuente Nomenclátor del Ministerio de Sanidad, edición 2026-11 y consulta legal del 27/11/2026 |
| Formato de CN | PASS. Los 4.675 códigos de accesorio tienen 6 dígitos |
| Búsqueda | PASS. `400011` devuelve 1 referencia |
| Ordenación | PASS. Código nacional ascendente empieza en 400011. Nombre descendente empieza en VOLUMATIC |
| Paginación | PASS. 4.675 referencias, 187 páginas de 25 |
| Filtro de familias | PASS. Sigue ofreciendo las familias de FarmaFácil. Los tipos genéricos del nomenclátor no se añadieron |
| Bloqueos comerciales | PASS. Publicadas 0, concesión jurídica 0, parafarmacia 0, flujo comercial 0, visibilidad a cliente 0, EAN 0, fotografías de accesorio 0, programaciones activas 0. La ficha mantiene el aviso de bloqueo |
| Fotografías CIMA | PASS. El censo sigue en 10.442 con fotografía y 31.654 sin fotografía. Los accesorios no lo alteran |
| Pruebas unitarias | PASS. 23 de 23, incluidas las dos reglas del nomenclátor |
| Aislamiento | PASS. No se ha escrito en staging, producción ni en otros worktrees |

## Conflictos y decisiones pendientes

- El dictamen jurídico definitivo del nomenclátor sigue abierto. Hasta entonces el uso es interno y con atribución.
- Los precios de financiación permanecen solo en la auditoría. No son precios de farmacia.
- El nombre genérico oficial se ve en la ficha como familia. No es una categoría de FarmaFácil. Si más adelante hace falta un campo propio, se decide aparte.
- La baja CN 487231 queda fuera a propósito.
- El hueco CIMA del CN 765835 no se cubre en esta fase.
- El Excel comercial de unas 2.000 filas no se ha localizado. Hay que aportarlo para medir coincidencias.
- AESAN, Open Beauty Facts y Open Food Facts esperan una consulta por identificador exacto y el dictamen de licencia.

## Archivos de esta fase

- `supabase/migrations/114_catalog_nomenclator_accessories_v1.sql`, aplicada solo en `farmafacil_cima_a1`
- `lib/catalog/nomenclator-accessory.ts` y su prueba
- `lib/catalog/commercial-identity.ts`, `master-labels.ts`, `master-admin.ts`
- `components/catalogo/master/master-screen.tsx`
- `scripts/catalog-a1-isolated/read-nomenclator-xls.py`
- `scripts/catalog-a1-isolated/import-nomenclator-accessories.ts`
- `docs/catalog/b11/condiciones-reutilizacion-2026-11-27.md` y las capturas de esta carpeta

El informe de la fase B.0 sigue sin commit. Esta fase tampoco se ha confirmado en git.

La fase B.1.1 se detiene aquí y espera autorización expresa para continuar.
