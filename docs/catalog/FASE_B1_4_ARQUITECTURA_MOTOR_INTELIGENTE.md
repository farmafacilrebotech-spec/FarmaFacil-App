# Fase B.1.4 — Arquitectura del motor inteligente de catálogo

Propuesta. El motor no está implementado y no se ha enriquecido ninguna referencia de Hefame. No se ha llamado a ningún modelo ni se ha enviado el catálogo fuera de la base aislada.

El motor será un servicio de plataforma, usable desde SuperAdmin, el importador universal, la importación del catálogo de una farmacia, los futuros conectores de programas de gestión, las importaciones de fabricantes y distribuidores, y el enriquecimiento del maestro. No depende del asistente de atención al cliente ni del plan contratado por una farmacia.

## Diagnóstico de lo que ya existe

En esta rama hay dos usos de modelo, ambos ajenos al maestro:

| Pieza | Uso | Relación con el catálogo |
| --- | --- | --- |
| `lib/kiosk/assistant/openai.ts`, `config.ts`, `cost.ts`, `runtime.ts` | Asistente del quiosco. Modelo por defecto `gpt-4o-mini`, base `https://api.openai.com/v1`. El coste estimado usa 0,15 y 0,60 USD por millón de tokens de entrada y salida. | No se reutiliza el cliente ni la autorización por farmacia. |
| `lib/kiosk/assistant/entitlement.ts` y el uso mensual | El plan de la farmacia habilita el asistente. | El motor de catálogo no consulta ese derecho. |
| `lib/suppliers/supplier-quote-pdf-ai.ts` | Extracción de presupuestos PDF. Apagada salvo `SUPPLIER_QUOTE_PDF_AI_ENABLED`. Comparte la clave del asistente y no debe usarse para filas de catálogo. | Se conserva aparte. |
| `lib/catalog/identity-contrast.ts` | Reglas de nombre, medida y modelo. Devuelve validado, pendiente o conflicto, y el motivo. | Primera pieza reutilizable del motor. |
| `lib/catalog/commercial-identity.ts` | La ausencia de CIMA no clasifica parafarmacia. | Se mantiene como regla previa a cualquier propuesta. |
| `lib/catalog/taxonomy.ts` | 26 familias comerciales y 5 subfamilias sembradas. | Versión de taxonomía que el motor debe citar. |
| `lib/pharmacies/product-import.ts` y el importador universal | Lectura de Excel y CSV, mapeo y área de revisión. | El motor se engancha después de la validación, no sustituye al lector. |
| Actividad de `ff_catalog_universal_imports` | Registro de consultas, descargas y cierres. | Modelo de auditoría que el motor puede ampliar. |

La rama `feat/catalog-taxonomy-import-b` contiene la taxonomía y los mismos dos clientes de modelo. No aporta un clasificador de catálogo distinto. No se ha modificado ningún otro worktree.

No hay diccionario de marcas validado, ni cola de enriquecimiento, ni registro de consumo de tokens del maestro.

## Qué se reutiliza y qué no se duplica

Se reutilizan el contraste de identidad, la regla de clasificación sin CIMA, la taxonomía versionada, el lector de hojas, la sesión de importación y el patrón de coste del asistente. El patrón de coste es la fórmula y el registro, no la llamada del quiosco.

No se crea un segundo cliente de chat para el quiosco ni se mueve la extracción de presupuestos. El motor tendrá su propio punto de llamada, su propio presupuesto y su propio registro, desconectado de `assistant_ai`.

## Orden de decisión

Cada referencia recorre las fuentes en este orden. El modelo solo entra si las anteriores no bastan.

1. Dato original del archivo, conservado sin reinterpretar.
2. Identificador exacto ya presente en el maestro: CN o EAN/GTIN contrastado.
3. Diccionario de marcas, abreviaturas y reglas aprobadas por una persona autorizada.
4. Reglas deterministas: contraste de identidad, formato, cantidad y familia cuando la taxonomía ya cubre el caso.
5. Propuesta del modelo, solo para el residuo, en lote y con un presupuesto.

Una propuesta no se convierte sola en conocimiento reutilizable. Entra en un diccionario cuando una persona autorizada la aprueba. Rechazarla también se guarda, para no repetir la misma llamada.

## Lo que el modelo no puede acreditar

Aunque la propuesta sea coherente, el modelo no acredita por sí solo:

- CN
- EAN/GTIN
- condición regulatoria
- vigencia comercial
- derechos de reutilización
- indicaciones sanitarias
- autorización de publicación

Esos campos siguen exigiendo una fuente oficial, un identificador exacto o una decisión humana con evidencia.

## Procedencia y confianza

Cada propuesta guarda, por separado:

| Capa | Significado |
| --- | --- |
| Original | Valor tal como llegó en el archivo. |
| Oficial | Valor tomado de CIMA, del nomenclátor o de otra fuente oficial ya cargada. |
| Confirmado | Valor aceptado por un usuario autorizado. |
| Regla | Valor obtenido por una regla determinista. |
| Propuesta | Valor generado por el modelo y todavía no aceptado. |

Cada propuesta incluye procedencia, evidencia, nivel de confianza, fecha, versión de taxonomía, versión de prompt, modelo y estado de validación. El nivel de confianza se calibra con pruebas sobre un conjunto conocido. La cifra que declare el propio modelo no se usa como calibración.

## Conocimiento reutilizable

El almacén previsto, todavía sin crear, separa:

- diccionario de marcas
- diccionario de abreviaturas
- reglas de clasificación
- correcciones humanas
- propuestas aprobadas y rechazadas
- resultados reutilizables por huella del texto normalizado
- versión de taxonomía
- versión de prompt y de modelo
- evidencia de procedencia

Guardar una corrección humana no entrena el modelo. El modelo se llama igual; cambia la regla o el diccionario que se consulta antes.

## Funciones previstas

Interpretación de columnas, normalización del nombre comercial, extracción de marca, propuesta de fabricante, extracción de formato y cantidad, clasificación por familia y subfamilia, detección de duplicados, explicación de conflictos, detección de incoherencias y borrador de descripción a partir de información ya contrastada.

La explicación de conflictos ya existe en el contraste de identidad y no necesita modelo. La descripción solo puede redactarse con datos oficiales o confirmados. No se inventa una indicación.

## Rendimiento y coste

El diseño previsto usa lotes, una cola de trabajos en la base aislada, checkpoints por lote, cancelación, reanudación, un límite de concurrencia, caché por huella del texto, idempotencia por sesión y fila, registro de tokens, coste por referencia, un presupuesto máximo por ejecución y límites configurables.

No hay mediciones de tokens del maestro, porque no se ha llamado al modelo. Las cifras siguientes son estimaciones, calculadas con las tarifas por defecto del asistente (0,15 USD por millón de tokens de entrada y 0,60 USD por millón de salida) y con tamaños de prompt supuestos.

Techo, si cada referencia hiciera una llamada de 400 tokens de entrada y 120 de salida:

| Referencias | Estimación |
| --- | --- |
| 1.000 | 0,13 USD |
| 8.050 | 1,06 USD |
| 10.000 | 1,32 USD |
| 100.000 | 13,20 USD |

Si las reglas resolvieran el 70 % y solo el 30 % llegara al modelo, la estimación baja a 0,04, 0,32, 0,40 y 3,96 USD. Es una hipótesis, no una medición.

Estas cifras no autorizan a enviar las 8.050 referencias de Hefame. El escenario de 8.050 solo dimensiona el coste de un lote de ese tamaño con datos sintéticos o autorizados.

## Interfaz futura

Dentro del maestro, una pestaña Enriquecimiento inteligente, todavía sin construir, reuniría:

- referencias pendientes
- propuestas generadas
- revisión humana
- conflictos
- operaciones por lotes
- historial
- consumo y coste
- reglas y conocimiento validado

La pestaña no publica, no acredita derechos y no mezcla el precio ni el stock de una farmacia con los de otra.

## Protección

El catálogo Hefame no se envía a un servicio externo. Ningún archivo de un tercero sale sin comprobar antes que sus condiciones permiten ese tratamiento. El aislamiento por farmacia se mantiene. Precio y stock no se comparten. Nada entra en el maestro común sin derechos suficientes. Las primeras pruebas del motor, cuando se autoricen, usarán datos sintéticos o datos expresamente autorizados.

## Decisiones pendientes

- Modelo, proveedor y presupuesto máximo de la plataforma, distintos de la clave y del cupo del asistente de farmacia.
- Si la cola vive en Postgres de la base aislada o en un ejecutor aparte que siga sin ver otras bases.
- Tamaño de lote y concurrencia iniciales. La propuesta parte de lotes de 25 y una sola ejecución simultánea.
- Quién puede aprobar una propuesta para que pase al diccionario.
- Si la fecha de Hefame debe reinterpretarse como febrero de 2018 antes de cualquier enriquecimiento futuro.
- Conjunto sintético de calibración, separado del archivo real.

La implementación del motor espera autorización expresa.
