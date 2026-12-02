# B.1.4.3.1 — Cierre funcional y visual del enriquecimiento

La evaluación técnica de B.1.4.3 queda en el commit `acf56e0`. Esta fase no repite llamadas externas. El servicio sigue con `OPENAI_CATALOG_ENABLED=0` y la automatización general sigue desactivada.

## Incidencias resueltas

- Al abrir Enriquecimiento inteligente, la opción activa del menú es Maestro de productos, dentro de Productos y proveedores. Usuarios permanece en Sistema y no queda marcada. No se han cambiado rutas ni permisos.
- Enriquecimiento inteligente queda dividido en Resumen, Trabajos, Revisión de productos, Diccionarios y reglas, y Evaluación y costes. La dirección sigue siendo `/catalogo?seccion=enriquecimiento`.
- La revisión vigente muestra una fila por identidad, ámbito y fuente. Dos productos con el mismo nombre y distinta identidad no se fusionan.
- Una repetición de trabajo ya no inserta otra tarea pendiente si existe una propuesta pendiente idéntica en identidad, atributo, ámbito, fuente y valor. Las 4.688 filas históricas se conservan.
- La aceptación exige una propuesta revisable. Un lote exige selección y la casilla de confirmación. La confianza del modelo no aprueba nada.
- Los costes inferiores al euro conservan los decimales necesarios. El coste medido de 0,001827 € no se muestra como cero.

## Capturas

- Resumen: `docs/catalog/b1431/resumen.png`
- Trabajos: `docs/catalog/b1431/trabajos.png`
- Revisión de productos: `docs/catalog/b1431/revision.png`
- Diccionarios y reglas: `docs/catalog/b1431/diccionarios.png`
- Evaluación y costes: `docs/catalog/b1431/evaluacion.png`
- Disposición estrecha: `docs/catalog/b1431/responsive.png`

## Resultados

| Prueba | Resultado |
| --- | --- |
| Navegación: Maestro activo y Sistema cerrado | PASS |
| Indicadores del resumen, con enlace al listado | PASS |
| Filtro de conflictos: 12 productos | PASS |
| Orden por nombre y página 2, distinta de la primera | PASS |
| Revisión por producto y ficha de atributos | PASS |
| Atributo sin propuesta: sin botones de aceptación | PASS |
| Lote con casilla de confirmación | PASS |
| Protección en servidor: una propuesta incompatible no se aplica | PASS |
| Idempotencia de una repetición idéntica | PASS |
| Aislamiento: 0 productos comerciales y 0 de evaluación en la revisión | PASS |
| Diccionario sintético separado del maestro | PASS |
| SuperAdmin de pruebas accede; no hay cambio de permisos | PASS |
| Apartados legibles en ancho estrecho | PASS |
| Importes 0,0176 €, 0,002906 € y 0,001827 € | PASS |
| Llamadas externas nuevas | PASS, cero |

La pulsación de aceptación por lotes sin confirmación no se ejecutó en el navegador para no alterar las propuestas. El servidor rechaza la revisión si falta la confirmación, y la prueba de código cubre ese rechazo junto con la prohibición de aceptar un valor vacío o una propuesta incompatible.

## Propuestas repetidas

| Medida | Cantidad |
| --- | ---: |
| Filas visibles en la validación anterior | 4.688 |
| Identidades de producto | 212 |
| Nombres distintos | 104 |
| Pares de identidad y atributo | 2.342 |
| Ejecuciones | 4 |
| Filas vigentes | 2.342 |
| Atributos vigentes con propuesta pendiente | 1.298 |
| Productos vigentes pendientes | 212 |
| Filas históricas pendientes | 4.687 |
| Aceptadas | 1 |
| Rechazadas | 0 |
| Propuestas de IA | 0 |

Cada ejecución analizó 106 productos y 1.172 atributos. Las 4.688 filas son cuatro pasadas del conjunto sintético. Hay 212 identidades porque la huella cambió entre ejecuciones; por eso la media es de dos copias por par identidad-atributo, no cuatro. Los 104 nombres no sirven para unir productos: la página 2 muestra, por ejemplo, dos filas distintas de `DUSOL FPS 50 50 ML`.

La vista vigente usa la última ejecución de cada identidad. El historial permanece en Trabajos y en la vista avanzada por atributos.

## Protección de atributos

Ninguna de las 4.688 filas tiene la marca persistida de protección. Hay 2.624 filas resueltas por regla, diccionario, maestro, origen, identificador o caché con valor y con esa marca a falso. Son trabajos anteriores a la columna. La pantalla los distingue con el texto «Resuelto por reglas. El trabajo histórico no guardó la marca de protección.» Un atributo vacío sigue como «Sin dato protegido»: no es un dato que la IA pueda pisar.

La evaluación externa de `acf56e0` modificó 0 atributos protegidos. El servidor conserva el valor protegido, registra la alternativa como discrepancia y no aplica un identificador ni una familia desconocida. No se han reescrito los valores históricos.

## Aislamiento de datos sintéticos

Las ocho marcas BEBELIN, CAPILIA, DUSOL, NUBEL, NUTRIA, ORALIN, SANIX y VITANEX indican que proceden del conjunto sintético y que no vienen de un catálogo real. La corrección humana `SANIX APOSITO 10X10 CM` permanece en el diccionario aislado. La tabla no guarda autor; la pantalla dice «No registrado». Estas filas viven solo en `farmafacil_cima_a1`. No hay exportación ni copia hacia staging o producción.

Tras la revisión visual:

- 46.771 referencias comerciales.
- 100 tipos FF-GEN.
- 0 publicaciones.
- Hefame `3e570586-155c-41f5-977c-8fea7126cb02`: validado, derechos sin revisar, 8.050 filas.
- 3 programaciones, las tres desactivadas.
- Puerto 3080 en escucha.

## Estado de Git

El trabajo parte de `acf56e0` en `feature/catalogo-maestro-cima`. No hay push, merge ni despliegue. El documento de fuentes abiertas B.0 sigue fuera del commit.
