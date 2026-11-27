# Fase B.1.3.2 — Gestión de importaciones

La sesión real de Hefame – CRFARMA vuelve a abrirse desde el historial. Sigue en estado `validated`, con derechos `unreviewed`, 8.050 filas de revisión y sin ninguna referencia incorporada al maestro.

Base aislada `farmafacil_cima_a1`. Puerto 3080. No se ha hecho push, merge ni despliegue. No se ha enviado el catálogo a ningún servicio externo.

## Sesión conservada

| Campo | Valor |
| --- | --- |
| Identificador | `3e570586-155c-41f5-977c-8fea7126cb02` |
| Fuente | Hefame – CRFARMA |
| Archivo | `FarmaFacil_Catalogo_Hefame.xlsx` |
| Estado almacenado | `validated` |
| Estado mostrado | Analizada, pendiente de derechos |
| Derechos | `unreviewed` |
| Filas de revisión | 8.050 |
| Fecha almacenada | 10/02/2018, precisión de día |

La sesión sintética cancelada `49d70e6b-c575-4b1d-a8b8-f3e87992d243` también permanece. Solo esa sesión cancelada y ajena a Hefame ofrece la eliminación de los datos de revisión. No se ha pulsado.

## Estados

El rótulo sale del estado guardado y de los derechos. No se autorizan derechos al abrir, consultar o descargar.

| Estado guardado | Derechos | Rótulo |
| --- | --- | --- |
| `draft` | cualquiera | Borrador |
| `pending_validation` | cualquiera | Pendiente de validación |
| `validated` | cesión que permite el maestro | Pendiente de confirmación |
| `validated` | sin cesión acreditada | Analizada, pendiente de derechos |
| `analyzed` | cualquiera | En revisión |
| `confirmed` | cualquiera | Importada |
| `cancelled` | cualquiera | Cancelada |
| `error` | cualquiera | Error |

Borrador, pendiente de validación y error están admitidos por la base. No se han fabricado filas para mostrarlos. Hefame permanece analizada y pendiente de derechos.

«Finalizar análisis sin incorporar» pasa una sesión `validated` a `analyzed` sin escribir en el maestro y sin cambiar los derechos. No se ha usado sobre Hefame. Con derechos sin acreditar, la confirmación queda rechazada por la base (`catalog_import_rights_not_cleared`) y el asistente ofrece el cierre del análisis en su lugar.

## Acciones del historial

Cada sesión ofrece continuar, consultar resultados, descargar CSV, descargar XLSX y consultar la actividad. Cancelar y finalizar aparecen cuando la sesión todavía está abierta. Eliminar la revisión solo aparece si la sesión está cancelada y la fuente no es Hefame.

Continuar reabre la previsualización guardada, sin volver a subir el archivo. Los pasos Archivo, Hoja, Fuente y Mapeo quedan marcados y el paso activo es Previsualización y confirmación.

## Resultados

Los indicadores de la sesión son enlaces. Abren la lista filtrada, con búsqueda, ordenación y páginas de 25 filas.

La sesión de Hefame muestra 8.050 filas, 206 coincidencias de identificador, 26 identidades validadas, 169 pendientes, 11 conflictos y 7.844 candidatas nuevas. El filtro de conflictos devuelve 11 filas y, en cada una, el nombre del archivo junto al nombre, la clase, el CN y el laboratorio del maestro, con el motivo concreto de la diferencia.

Un código de seis o siete dígitos que no tiene la identidad validada se muestra como CN candidato. El CN verificado queda reservado a la coincidencia con identidad validada o a una coincidencia exacta no oficial. El código original y la referencia del proveedor van en columnas distintas. Una alta nueva ya no registra el código del archivo como CN verificado.

## Correcciones visuales

Hay una sola tarjeta de Problemas de suministro. Las dos horas de la programación desactivada ya no generan dos tarjetas. El botón Importar catálogo desaparece mientras el asistente está abierto. Los números del maestro y de la sesión usan el separador español. El asistente muestra los seis pasos con el paso actual marcado.

En el mapeo, cada columna elegida enseña cinco valores del archivo. En la fuente, la fecha acepta año (`AAAA`), mes (`AAAA-MM`) o día (`AAAA-MM-DD`). No se ha creado otra sesión para no alterar Hefame, así que esas dos pantallas se han cubierto con las pruebas del analizador y del control, no con una captura de un archivo nuevo.

Los indicadores del maestro que corresponden a una lista real enlazan con ella. El total abre las 46.771 referencias. Efectos y accesorios abre 4.675 referencias de tipo accesorio. Medicamentos distintos, presentaciones CIMA y fotografías autorizadas no tienen un filtro único y siguen como cifras.

## Maestro

| Comprobación | Resultado |
| --- | --- |
| Referencias comerciales | 46.771 |
| Tipos genéricos FF-GEN | 100 |
| Publicadas | 0 |
| Programaciones activas | 0 |
| Sesión Hefame | Conservada, 8.050 filas |
| Llamadas a un modelo | 0 |

## Pruebas

| Prueba | Resultado |
| --- | --- |
| Rótulos de estado, fecha de mes y año, y prohibición de vaciar Hefame | PASS |
| Contraste de identidad, incluidos los motivos | PASS |
| Importador universal, sin publicar y sin copiar precio ni stock | PASS |
| XLSX con ceros a la izquierda | PASS |
| Una sola tarjeta de suministro y un solo botón de importar | PASS |
| Historial con continuar, consultar, CSV, XLSX y actividad | PASS |
| Reapertura de Hefame en el paso de previsualización | PASS |
| 8.050 / 206 / 26 / 169 / 11 / 7.844 con separador español | PASS |
| 11 conflictos con archivo y maestro en paralelo | PASS |
| Búsqueda «CEPILLO» dentro de candidatas: 243 filas y página 2 | PASS |
| CSV de 8.051 líneas y XLSX de 8.166.612 bytes | PASS |
| Confirmación oculta mientras los derechos no están acreditados | PASS |
| Indicador de accesorios abre 4.675 referencias | PASS |
| Captura visual de los cinco ejemplos y de una fecha solo con mes | No repetida con un archivo nuevo |

Veinte pruebas de Node, cero fallos.

## Capturas

El panel del navegador recorta el lateral. La comprobación de comportamiento está en el árbol accesible y en las descargas.

![Historial de importaciones](b132/historial.png)

![Pasos del asistente](b132/pasos.png)

## Pendiente de esta gestión

- Decidir si la fecha ya guardada de Hefame, 10/02/2018, debe mostrarse como febrero de 2018. Ahora conserva el día que se introdujo.
- Decidir si se vacían las dos filas de revisión de la sesión sintética cancelada. El botón existe y no se ha usado.
- Decidir si se finaliza el análisis de Hefame sin incorporarlo. La acción existe y no se ha ejecutado.
