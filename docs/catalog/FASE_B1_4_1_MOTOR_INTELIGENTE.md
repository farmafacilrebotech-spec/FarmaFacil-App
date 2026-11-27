# Fase B.1.4.1 — Motor inteligente de catálogo

Primera implementación controlada, solo en el worktree `feature/catalogo-maestro-cima`, la base `farmafacil_cima_a1` y el puerto 3080. No hay proveedor externo conectado. Hefame no entra en el motor.

## Arquitectura implementada

El servicio vive en `lib/catalog/intelligence/` y no importa el asistente de atención al cliente ni el extractor de presupuestos de proveedor. Es una función interna de la plataforma: no consulta el plan de IA contratado por una farmacia.

Orden por referencia:

1. Identificadores ya presentes. Un CN o un EAN no se convierten en valor propuesto.
2. Dato validado del maestro. Si el nombre oficial no queda validado, no se copia el laboratorio y no se propone familia.
3. Diccionarios aprobados y reglas locales.
4. Resultado anterior de la misma versión de taxonomía, instrucciones y diccionario. Las reglas locales se vuelven a aplicar; no se repite una llamada externa.
5. Campos sin evidencia quedan en null.
6. El modelo externo no se llama. La decisión de salida permanece cerrada aunque exista autorización y presupuesto.
7. La respuesta pasa el validador estructural.
8. Cada propuesta se guarda con su evidencia.
9. La revisión humana acepta o rechaza solo los identificadores seleccionados.

La incompatibilidad con el cliente de OpenAI del kiosko queda registrada en `model.ts` antes de dejar el componente externo sin cablear: ese cliente está unido al plan de la farmacia y a las instrucciones de atención al cliente. Reutilizarlo enviaría texto de catálogo por ese canal.

## Componentes reutilizados

- Taxonomía comercial existente. No se crean familias ni subfamilias. «Otros productos» no se usa como depósito.
- Contraste de identidad ya existente. Un nombre que no valida contra el maestro bloquea la clasificación.
- Importador universal y sus sesiones. El paso nuevo no confirma, no cancela y no borra la importación.
- Sesión de SuperAdmin y el permiso `platform.pharmacies.write`.
- Tarifas públicas del modelo pequeño como constantes de estimación. No se importa el cálculo de coste del asistente.

## Modelo de datos

Migración `118_catalog_intelligence_v1.sql`, aplicada solo en `farmafacil_cima_a1`. Rechaza cualquier otra base.

- `ff_catalog_intelligence_jobs`: lote simulado, presupuesto, tokens, coste estimado, checkpoint, intentos y error.
- `ff_catalog_intelligence_proposals`: un atributo por fila de trabajo, con valor, evidencia, método, fuente, confianza, modelo, versión de instrucciones y estado.
- `ff_catalog_intelligence_dictionary`: marcas, abreviaturas y clasificaciones, con ámbito global o restringido y estado aprobado o rechazado.
- `ff_catalog_intelligence_cache`: huella de una versión ya calculada.
- `ff_catalog_intelligence_settings`: preferencia de procesamiento automático, apagada.

Aceptar o rechazar una propuesta no escribe en las referencias comerciales, en CIMA, en precios, en stock ni en la publicación. Una corrección humana añade una fila de diccionario del mismo ámbito. No reescribe el maestro.

## Instrucciones

Versión `catalog-intelligence-v1`. Taxonomía `ff-commercial-26-v1`. No se han enviado a ningún proveedor.

El texto del producto es un dato, no una instrucción. La respuesta deja null lo que no tenga evidencia. No inventa CN, EAN, ingredientes, fabricantes, indicaciones, precios, stock ni derechos. No crea categorías y no acredita regulación, vigencia ni publicación.

Cada atributo guarda valor, evidencia, método, fuente, confianza (null en esta fase), modelo, versión de instrucciones, versión de taxonomía, fecha y estado de validación.

## Pantallas

Pestaña **Enriquecimiento inteligente** en el maestro. Muestra trabajos, propuestas, coste medido junto al estimado, diccionarios y la preferencia de automatización. La tabla pone el texto original y la propuesta en columnas distintas. Hay búsqueda, filtro, paginación de 25 y aceptación o rechazo del lote seleccionado.

El asistente de importación añade el paso **Clasificación** antes del resultado. En Hefame el paso muestra el bloqueo y no ofrece ejecución.

Capturas, recortadas al panel estrecho del navegador:

- `docs/catalog/b141/propuestas.png` — búsqueda `NUBEL` y filtro de familia.
- `docs/catalog/b141/hefame-bloqueado.png` — paso 6 con el bloqueo.

La comprobación de comportamiento usó el árbol de accesibilidad y el texto de la tabla, no solo la captura.

## Pruebas

Conjunto sintético de 106 productos, con una copia revisada que añade el prefijo neutro `ENVASE` y conserva la clasificación esperada. Cubre dermocosmética, higiene bucodental, higiene corporal, infantil, nutrición, complementos, protección solar, equipamiento sanitario, packs, formatos ambiguos, marcas desconocidas, descripciones incompletas e identificadores que no validan contra un nombre oficial.

| Medida | Resultado |
| --- | --- |
| Familia | 100 de 100 etiquetas. 6 abstenciones esperadas y obtenidas. |
| Subfamilia | 48 de 48. |
| Marca | 98 de 98. |
| Formato | 94 de 94. |
| Errores frente a la clasificación revisada | 0 |
| Invenciones | 0 |
| Confianza del modelo | null en todas las propuestas |
| Tiempo local | 4 ms |
| Coste medido | 0 tokens y 0 céntimos |
| Coste estimado del lote | 1,40 céntimos |

Reparto del lote: 98 por reglas, 2 sin familia adecuada y 6 con incoherencia. La calidad no usa la confianza declarada por un modelo.

`node --experimental-strip-types --test lib/catalog/intelligence/engine.test.ts`: 2 pruebas, 2 PASS.

| Comprobación | Resultado |
| --- | --- |
| Hefame bloqueado antes de leer filas | PASS |
| Proveedor externo cerrado con autorización y presupuesto | PASS |
| Ejecución simulada sujeta a presupuesto | PASS |
| Fallo del motor no borra la importación | PASS, el error vuelve con el identificador de la importación |
| Aceptar una propuesta no cambia el maestro | PASS |
| Paginación y búsqueda de propuestas | PASS, 104 familias en 5 páginas y 34 familias para NUBEL |
| Programaciones | PASS, 0 de 3 activas |
| Publicaciones | PASS, 0 |
| Referencias comerciales | PASS, 46.771 |
| FF-GEN | PASS, 100 |
| Sesión Hefame | PASS, validada, derechos sin revisar, 8.050 filas |

## Costes

Medido en las dos ejecuciones sintéticas: 0 tokens de entrada, 0 tokens de salida y 0 céntimos gastados.

Estimado, no cobrado: 1,3992 céntimos por lote de 106 referencias, con el techo de 400 tokens de entrada y 120 de salida a 0,15 y 0,60 dólares por millón. Las dos ejecuciones suman 2,80 céntimos estimados en la pestaña. Esa cifra no autoriza una llamada externa ni el uso de Hefame.

## Incidencias

La segunda ejecución sintética reutilizó una caché que solo guardaba la huella y devolvió el nombre. Además, dos referencias con el mismo texto y un nombre oficial distinto compartían huella, así que el trabajo `cbac5f26-3c7e-4e37-9f36-8930d91f9a9c` también dejó esas dos filas en el nombre.

La corrección guarda la propuesta completa, exige los once atributos básicos antes de reutilizarla e incluye el nombre oficial en la huella. Las filas antiguas no se han borrado. Los atributos que faltaban se añadieron con la evidencia «Completado…» y se conservó el nombre original. Los dos identificadores contradictorios quedan en abstención de familia, no heredan la familia del producto limpio.

La repetición posterior comparó 1.172 propuestas entre `924c844c-b40e-4375-a16a-9c7197108b2a` y `6a128fde-1124-4816-8981-2a19b6cab830`. Hay 0 valores distintos. La segunda recupera por caché las 106 nombres, 100 familias, 98 marcas, 94 formatos, 92 cantidades y el resto de atributos con valor. Reanudar el trabajo terminado no duplica filas. El maestro sigue en 46.771 referencias y su fecha máxima de actualización no cambió.

Se aceptó una sola propuesta, `SANIX APOSITO 10X10 CM` → Equipamiento sanitario. Añadió una fila de diccionario global y no modificó las 46.771 referencias.

Los 100 FF-GEN de esta base siguen siendo marcadores `Tipo sintético N`. El motor solo propone un tipo si ese texto aparece en el nombre.

## Decisiones pendientes

- Conectar un proveedor externo, con autorización y presupuesto explícitos.
- Enriquecer Hefame. Sigue prohibido.
- Aplicar correcciones humanas a otras referencias. Hoy solo afectan a la propuesta elegida y a su fila de diccionario.
- Crear categorías nuevas. Hoy una familia sin encaje queda pendiente.
- Confirmar la preferencia de procesamiento automático. Está guardada y, en esta fase, no ejecuta nada sola.

## Git

Rama `feature/catalogo-maestro-cima`. HEAD `a91227c`.

Commits previos de esta fase, ya en la rama:

- `9286e48` diagnóstico Hefame.
- `e941661` contraste de identidad.
- `517cdf9` gestión de importaciones.
- `a91227c` arquitectura del motor.

B.1.4.1 permanece sin commit. `docs/catalog/FASE_B0_FUENTES_ABIERTAS_PARAFARMACIA.md` sigue sin seguimiento. No hay push, merge ni despliegue.

El puerto 3080 sigue disponible. El enriquecimiento masivo de Hefame no se ha iniciado.
