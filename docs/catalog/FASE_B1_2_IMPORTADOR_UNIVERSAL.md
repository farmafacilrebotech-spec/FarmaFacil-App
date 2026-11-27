# Fase B.1.2 — Importador universal de catálogos comerciales

Fecha: 27/11/2026.

Entorno: rama `feature/catalogo-maestro-cima`, base `farmafacil_cima_a1`, aplicación en `http://127.0.0.1:3080`.

La fase B.1.1 queda aprobada y consolidada en `190c292`. Esta fase añade el asistente y deja sus cambios sin commit, a la espera de revisión. No se inicia la fase B.1.3.

No se ha importado ningún catálogo comercial real.

## Conservación del maestro

| Elemento | Estado tras B.1.2 |
|---|---|
| Presentaciones CIMA | 42.096 |
| Efectos y accesorios | 4.675 |
| Tipos genéricos FF-GEN | 100 |
| Referencias comerciales | 46.771, todas `internal` y con `legal_publication_grant = false` |
| Referencias sintéticas en el maestro | 0 |
| Menú lateral | Sin cambios |
| Ordenación y filtros del maestro | Sin cambios |

La sesión sintética cancelada permanece solo en el área de revisión (`ff_catalog_universal_imports`, estado `cancelled`). No es una referencia del maestro.

## Funcionalidades reutilizadas

El importador de productos de farmacia sigue siendo el de `lib/pharmacies/product-import.ts`, `product-import-validate.ts`, `product-import-batch.ts` y `components/pharmacy-catalog/product-import-dialog.tsx`. Sus alias de columnas no se han modificado: allí «fabricante» sigue equivaliendo a laboratorio.

Se reutiliza el motor común:

- Límite de 8 MB y 20.000 filas, y el lector CSV de `lib/import/spreadsheet.ts`.
- `read-excel-file` en `lib/import/parse-file.ts`, ahora también para elegir hoja.
- Celdas vacías, nombres inválidos, filas de subtotal, forma del código nacional y conservación de ceros en `lib/pharmacies/product-import-validate.ts`.
- Botón, tarjeta, campo y enlace ya usados en el maestro.
- Fuente `excel` y los cinco derechos de reutilización ya definidos.
- La escritura sigue exigiendo `platform.pharmacies.write`. Una farmacia no lee el área de revisión.

Se añade `autoMapColumnsPrecise` porque el mapeo por subcadenas asignaba «subfamilia» a «familia». El mapeo antiguo de farmacia no cambia de comportamiento. El CSV admite ahora coma, punto y coma, tabulador y barra vertical; el caso habitual con coma se mantiene.

## Arquitectura

1. `lib/catalog/universal-import.ts` decide sin base de datos: mapeo, identificadores, duplicados, conflictos y grupos.
2. `lib/catalog/universal-import-store.ts` guarda la sesión y las filas de revisión.
3. `app/(app)/catalogo/importar-acciones.ts` exige SuperAdmin de la base aislada.
4. `components/catalogo/master/catalog-import-wizard.tsx` presenta el asistente.
5. La migración `115_catalog_universal_import_v1.sql`, aplicada solo a `farmafacil_cima_a1`, crea el mapeo reutilizable, la sesión, las filas de revisión y las funciones de confirmación y cancelación.

Reglas de incorporación:

- Solo `commercial_cleared` y `tenant_owned` pueden entrar en el maestro compartido.
- `tenant_supplied`, `unreviewed` e `internal_only_attribution_required` quedan en el área de revisión, aunque se aprueben.
- Una referencia nueva entra como `UNKNOWN`, `internal`, `pending` y sin autorización de publicación.
- Declarar «parafarmacia» en el archivo no clasifica el producto como parafarmacia.
- Coincidir solo por nombre deja la fila en revisión. No se fusiona ni se crea otra referencia.
- Un medicamento CIMA o un accesorio del nomenclátor solo recibe un hecho de avistamiento. No se reescribe su nombre ni sus datos oficiales.
- En una coincidencia exacta de un producto no oficial, solo se rellenan marca, laboratorio o formato si estaban vacíos. El UUID y la publicación no cambian.
- Precio, stock y URL de fotografía se guardan en la fila de revisión y la confirmación no los copia. No se descargan fotografías ni se crean filas de medios.
- No se inventan códigos. Un CN que no tenga 6 o 7 dígitos, o un GTIN con dígito de control incorrecto, rechaza la fila. Los ceros iniciales se conservan cuando la celda es texto.
- Una fórmula (`=`, `@`, DDE) neutraliza la celda y rechaza la fila. Se rechazan `.xlsm`, `.xlsb`, `.xltm` y un libro que contenga `vbaProject`. El `.xls` antiguo sigue rechazado.
- Confirmar dos veces la misma sesión devuelve el resultado guardado y no inserta de nuevo.
- Cancelar solo es posible mientras la sesión está validada. No modifica el maestro.

La referencia de proveedor usa el esquema ya existente: `distributor_ref`, `pms_ref` o `manufacturer_ref`, y solo se graba al crear.

## Pantallas

El botón «Importar catálogo» está junto a «Sincronizar cambios», en Importaciones y sincronización. Abre `/catalogo?seccion=sincronizacion&asistente=importar`.

Pasos: Archivo, Hoja, Fuente, Mapeo, Previsualización y confirmación, Resultado.

- Archivo: XLSX o CSV. Muestra hojas, columnas y filas, y permite elegir la hoja de productos.
- Fuente: nombre, tipo de proveedor, fecha, procedencia, derechos y restricciones. El texto indica que disponer del archivo no autoriza su reutilización en todas las farmacias.
- Mapeo: propuesta automática, revisión manual y configuraciones guardadas por proveedor.
- Previsualización: totales, informe CSV, aprobación por grupos y por fila, y confirmación expresa.
- Resultado: procesados, altas, actualizaciones, vinculaciones, rechazos, errores, conflictos, retenidos, omitidos, identificador, fecha y autor.

Capturas:

- `docs/catalog/b12/asistente-paso-archivo.png`
- `docs/catalog/b12/importacion-cancelada.png`

La segunda muestra la sesión `Laboratorio sintético B.1.2`, archivo `sintetico-b12.csv`, estado Cancelada, autor SuperAdmin de pruebas, 27/11/2026 07:54.

El selector de archivo del navegador automatizado no admite elegir un fichero del disco. El asistente se comprobó en pantalla y el recorrido de validación y cancelación se ejecutó con el mismo almacén que usa la acción de servidor.

## Pruebas

| Prueba | Resultado |
|---|---|
| Motor universal, 8 casos: GTIN y ceros, CSV con coma, punto y coma y tabulador, mapeo preciso, medicamento, accesorio, alta, duplicado, conflicto CN/EAN, fila vacía, fórmula, variantes, coincidencia solo por nombre, CN inválido, precio fuera del maestro, derechos sin autorización, confirmación vacía, importación repetida, rechazo individual, macros y migración | PASS |
| Validación compartida del importador de farmacia, 6 casos | PASS |
| SQL con `ROLLBACK`: `tenant_supplied` retiene y no crea; `commercial_cleared` vincula un OTC real sin cambiar su nombre y crea `FF-SINTETICO-NO-MEZCLAR` como `UNKNOWN` e `internal`; sin medios; el hecho no contiene precio ni stock; la segunda confirmación no duplica | PASS |
| Tras el `ROLLBACK`: 42.096 CIMA, 4.675 accesorios, 0 sintéticos | PASS |
| Almacén real: validar CN 400011 como accesorio y `FF-SINTETICO-SESION` como pendiente, con derechos `unreviewed`, y cancelar | PASS |
| Maestro después de cancelar: 42.096 + 4.675 y 0 referencias sintéticas | PASS |
| 100 FF-GEN y 46.771 referencias sin publicar | PASS |
| Asistente e historial visibles en el puerto 3080 | PASS |
| Selección automática de un archivo desde el navegador | No ejecutada: el campo de archivo no admite esa automatización |

La plantilla de prueba `lib/catalog/fixtures/universal-sintetico.xlsx` tiene las hojas Portada y Productos. Su EAN `08470001234567` conserva los ceros y falla el dígito de control, así que una validación real de esa fila la rechaza. No se ha cargado en el maestro.

## Instrucciones de utilización

1. Entrar como SuperAdmin en `http://127.0.0.1:3080/catalogo?seccion=sincronizacion`.
2. Pulsar «Importar catálogo».
3. Elegir un XLSX o CSV de hasta 8 MB y 20.000 filas, y pulsar «Leer archivo».
4. Elegir la hoja de productos.
5. Registrar la fuente. Si los derechos no son «Reutilización comercial autorizada» o «Propiedad de la organización», la confirmación deja las filas en el área de revisión.
6. Revisar el mapeo. «Guardar mapeo» lo deja disponible para el mismo proveedor y tipo.
7. Revisar los totales, descargar el informe si hace falta y aprobar grupos o filas.
8. Pulsar «Confirmar importación» o «Cancelar sin confirmar».

Precio y stock no pasan al maestro. La URL de fotografía tampoco se descarga ni se guarda como medio.

## Plantilla Excel recomendada

`docs/catalog/b12/Plantilla_Importador_Universal_FarmaFacil.xlsx`

Hoja `Productos`, solo cabeceras, celdas de texto:

Código Nacional, EAN/GTIN, Nombre comercial, Marca, Fabricante, Laboratorio, Formato, Familia, Subfamilia, Descripción, URL de fotografía, Referencia del proveedor, Precio, Stock, Clasificación.

Conviene guardar el EAN como texto para no perder los ceros iniciales. Familia y subfamilia se conservan como etiquetas de la fuente; no crean categorías de FarmaFácil.

## Conflictos pendientes

- La revisión jurídica de las fuentes abiertas sigue abierta. Esta fase no la cierra.
- Un archivo en posesión no autoriza por sí mismo el maestro compartido.
- La ausencia en CIMA no clasifica un producto como parafarmacia.
- La similitud de nombre no fusiona referencias.
- Un EAN guardado por Excel como número pierde los ceros iniciales antes de llegar al importador.
- El formato `.xls` antiguo no está admitido.
- La selección de archivo no pudo automatizarse en el navegador. El recorrido de datos sí quedó cubierto por el almacén y por la prueba SQL con `ROLLBACK`.
- Queda una sesión sintética cancelada en el área de revisión. No está en el maestro.
- `docs/catalog/FASE_B0_FUENTES_ABIERTAS_PARAFARMACIA.md` sigue sin seguimiento de Git, fuera de esta fase.

## Estado de Git

- Rama: `feature/catalogo-maestro-cima`.
- Último commit: `190c292` — `feat(catalog): incorporar los efectos y accesorios del nomenclátor`.
- B.1.2 está modificada y sin commit: asistente, motor, migración 115, plantilla, pruebas y este informe.
- No hay push, merge ni despliegue.
- Staging, producción y los demás worktrees no se han modificado.
- El puerto 3080 sigue disponible para la validación visual.

La fase B.1.3 no se inicia hasta recibir aprobación.
