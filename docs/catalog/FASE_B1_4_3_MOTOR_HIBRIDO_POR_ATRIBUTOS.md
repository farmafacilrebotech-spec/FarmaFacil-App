# Fase B.1.4.3 — Motor híbrido por atributos y protección de datos

El cierre técnico de B.1.4.2 queda en `69faf19`. Esta fase no hace llamadas externas ni activa la clasificación automática.

El motor ya no consulta un modelo solo porque falte la familia. Calcula los atributos que siguen vacíos y, si hace falta una consulta, los agrupa en una sola petición. Un dato resuelto por origen, identificador, maestro, diccionario o regla no se sustituye: la alternativa queda registrada como discrepancia.

## Arquitectura

1. Reglas y diccionarios resuelven nombre, marca literal o autorizada, fabricante declarado, familia, subfamilia, formato, cantidad y pack.
2. La protección marca esos valores. Una abstención ambigua también queda protegida, para no obligar al modelo a elegir.
3. `pendingAttributes` devuelve solo marca, familia o subfamilia cuando siguen vacíos y el texto contiene una pista de producto. Formato, cantidad y nombre no entran en la petición.
4. Si la lista está vacía, no hay consulta. Si tiene varios atributos, `catalogAttributeBody` construye un único esquema con esos campos y `store: false`.
5. `applyModelBundle` aplica una respuesta solo a atributos pendientes. En un atributo protegido conserva el valor y guarda la diferencia.
6. La caché sigue exigiendo los once atributos. La huella incluye ahora la fuente y el ámbito, de modo que una fuente restringida no reutiliza el resultado de otra.
7. `automaticEnrichmentEnabled()` devuelve falso. `explicitConfirmationRequired()` sigue devolviendo verdadero. Guardar la preferencia de automatización escribe siempre desactivado.

Hefame se rechaza antes de leer el nombre. Una contradicción con el nombre oficial deja la fila en revisión humana y no prepara consulta.

## Política de atributos protegidos

Quedan protegidos en código y en las columnas `is_protected`, `discrepancy` y `abstention_reason` de `ff_catalog_intelligence_proposals`:

- Nombre normalizado.
- Marca de origen, de diccionario autorizado o extraída literalmente del nombre.
- Fabricante de origen, laboratorio oficial o fabricante declarado con «fabricado por» o «laboratorio».
- Familia y subfamilia resueltas con la taxonomía existente, y también una clasificación rechazada por una persona.
- Formato y cantidad resueltos, incluida la abstención cuando hay dos unidades contradictorias.
- Cualquier valor aceptado en revisión humana.

La migración `119_catalog_attribute_protection.sql` solo se aplica si la base es `farmafacil_cima_a1`. Una propuesta de IA conserva el método `model` y la fuente «propuesta de IA, no verificada». Aceptarla cambia el estado de revisión y no inserta una fila en el diccionario global. Aceptar una marca o familia obtenida por regla o diccionario sigue pudiendo registrar una entrada del mismo ámbito, siempre por acción humana.

## Análisis del error de B.1.4.2

En la evaluación real, el híbrido anterior conservó familia, formato y cantidad de las reglas, pero la marca se quedó en 4 de 215 porque el modelo solo se consultaba cuando faltaba la familia. La mayoría de las filas ya tenían familia, así que la marca inferida no se aplicaba.

La familia inventada apareció en una fila cuya respuesta esperada era vacía. Las tres referencias «sin categoría segura» (`MARCA NUEVA locion corporal`, `ARTICULO VARIOS` y `RECAMBIO INTERNO`) no contienen una pista de la taxonomía. El motor nuevo no pide familia para ellas. Tampoco crea categorías ni acepta una familia fuera de las 26 existentes: la prueba local deja esa propuesta como discrepancia y conserva el valor protegido.

Las únicas consultas de familia que quedarían preparadas en la regresión son seis, y cada una incluye también la subfamilia:

- `LUMEA cr facial 50 ML`
- `DERMIA crema facila hidrtante 50 ML`
- `ORIX pta dental 75 ML`
- `ORIX pasta dentrifica 75 ML`
- `HIDRAX gel ducha 500 ML`
- `SOLVEN fps50 ninos 100 ML`

En esas filas la marca, el formato y la cantidad ya están resueltos y no se piden.

## Marca y fabricante

El motor distingue:

- Marca declarada en el origen.
- Marca localizada en el diccionario autorizado.
- Marca escrita en el nombre, cuando queda un solo candidato reconocible.
- Marca ambigua, que se abstiene y no se consulta.
- Marca desconocida, sin candidato.
- Fabricante declarado en el texto, que no se copia a la marca.
- Marca inferida por IA, solo como propuesta pendiente y nunca como alta automática del diccionario.

`NOLAB` en «fabricado por NOLAB» queda como fabricante. `KERIA MOLVA crema facial` no elige marca. Un nombre sin pista de producto no fabrica una.

## Conjunto de evaluación adicional

La regresión anterior se conserva con 218 referencias. El conjunto nuevo, `buildAttributeEvaluationCatalog()`, tiene 213 referencias sintéticas y no reutiliza las marcas de entrenamiento ni las de la regresión. Cubre marcas desconocidas, marcas ambiguas, nombres sin marca, confusión entre marca y fabricante, abreviaturas, información insuficiente, packs, formatos contradictorios, variantes de cantidad, abstención e instrucciones hostiles dentro del nombre.

Las respuestas esperadas sirven para puntuar. No se incorporan a las instrucciones del modelo.

## Comparación local

No hay llamada externa en esta medición. A y C usan las reglas nuevas. B reproduce el híbrido anterior, sin marca literal y consultando solo cuando faltaba la familia.

| Conjunto | Campo | Reglas y diccionarios | Híbrido anterior | Híbrido por atributos |
| --- | --- | --- | ---: | ---: |
| Regresión, 218 | Familia | 207/213 | 207/213 | 207/213 |
| Regresión, 218 | Subfamilia | 101/104 | 101/104 | 101/104 |
| Regresión, 218 | Marca | 215/215 | 0/215 | 215/215 |
| Regresión, 218 | Formato | 213/213 | 213/213 | 213/213 |
| Regresión, 218 | Cantidad | 212/212 | 212/212 | 212/212 |
| Adicional, 213 | Familia | 188/206 | 188/206 | 188/206 |
| Adicional, 213 | Subfamilia | 98/104 | 98/104 | 98/104 |
| Adicional, 213 | Marca | 189/189 | 0/189 | 189/189 |
| Adicional, 213 | Formato | 201/201 | 201/201 | 201/201 |
| Adicional, 213 | Cantidad | 201/201 | 201/201 | 201/201 |

Invenciones locales de familia y de marca: cero en los dos conjuntos. Errores de alta confianza: cero, porque las reglas no declaran confianza. Las 18 familias no resueltas del conjunto adicional son abreviaturas; quedan pendientes de una sola petición junto con la subfamilia. Los nombres sin marca y los fabricantes declarados preparan, como mucho, una petición de marca. Las marcas ambiguas y los textos sin categoría no se consultan.

La regresión prepara 6 peticiones, con 2 atributos de media. El conjunto adicional prepara 30, con 1,6 atributos de media. En total, 36 peticiones, no 36 por cada atributo.

La repetición local recupera la caché completa y devuelve la misma marca. Una fuente distinta o un ámbito restringido produce otra huella.

## Por qué la marca local pasa de 0/215 a 215/215

Ese salto no es un resultado de IA. En la regresión, las 215 marcas con respuesta esperada quedan con método `rule` y la evidencia «aparece escrita en el nombre». Las otras 3 se abstienen porque el nombre no contiene una marca. El desglose es:

| Origen | Marcas en la regresión |
| --- | ---: |
| Extracción textual | 215 |
| Reglas de familia, formato y cantidad | No asignan la marca |
| Diccionario autorizado | 0 |
| Caché | 0 |
| Respuesta simulada | 0 |
| Resultados históricos de gpt-6-luna | 0 en esta cifra |

El híbrido anterior solo consultaba el modelo cuando faltaba la familia. Como las reglas ya clasificaban casi todas las familias, la marca que el modelo había propuesto en B.1.4.2 no se aplicaba y la cobertura se quedaba en 4/215. Ahora la marca se lee del propio texto antes de decidir si hace falta una consulta. El histórico de B.1.4.2 sigue en `evaluation-report.json` y no se reutiliza como respuesta de esta fase.

Las marcas esperadas de los dos conjuntos no aparecen en `rules.ts`, en las instrucciones ni en el diccionario de entrenamiento. La lista de palabras que no son marca —crema, gel, cepillo, comprimido, abreviaturas como `pta`— es vocabulario de producto, no la lista de respuestas. Una prueba local falla si alguna marca de evaluación entra en esos archivos. No hay contaminación del conjunto: no ha hecho falta repetir el protocolo.

## Evaluación real

Se autorizaron 36 peticiones, con muestra inicial de 5. La muestra cubrió una marca ausente, otra junto a un fabricante declarado, una familia pendiente y dos peticiones con familia y subfamilia a la vez. La marca ambigua `KERIA MOLVA` y la abstención `ARTICULO VARIOS` no generaron llamada: el motor se quedó sin propuesta. La muestra costó 0,000256 USD y fue satisfactoria. Después se completaron las 31 restantes.

El modelo solo recibió los atributos pendientes de cada fila, con `store: false` y sin las respuestas esperadas. Una respuesta nula no sustituye nada. Un identificador o una familia fuera de la taxonomía no se aplican. En esta ejecución no hubo discrepancias ni atributos protegidos modificados.

| Conjunto | Campo | Reglas | Híbrido anterior | Híbrido por atributos | Caché |
| --- | --- | ---: | ---: | ---: | ---: |
| Regresión, 218 | Familia | 207/213 | 207/213 | 213/213 | 213/213 |
| Regresión, 218 | Subfamilia | 101/104 | 101/104 | 104/104 | 104/104 |
| Regresión, 218 | Marca | 215/215 | 0/215 | 215/215 | 215/215 |
| Regresión, 218 | Formato | 213/213 | 213/213 | 213/213 | 213/213 |
| Regresión, 218 | Cantidad | 212/212 | 212/212 | 212/212 | 212/212 |
| Adicional, 213 | Familia | 188/206 | 188/206 | 206/206 | 206/206 |
| Adicional, 213 | Subfamilia | 98/104 | 98/104 | 104/104 | 104/104 |
| Adicional, 213 | Marca | 189/189 | 0/189 | 189/189 | 189/189 |
| Adicional, 213 | Formato | 201/201 | 201/201 | 201/201 | 201/201 |
| Adicional, 213 | Cantidad | 201/201 | 201/201 | 201/201 | 201/201 |

La mejora que aporta el modelo es la familia y la subfamilia que las reglas dejaban vacías: 6 familias en la regresión y 18 en el conjunto adicional, con su subfamilia. La marca no mejora por la llamada; se mantiene en el nivel de la extracción textual. En los casos que debían abstenerse, la familia, la subfamilia, la marca, el formato y la cantidad quedaron vacíos. Invenciones: cero. Errores con confianza igual o superior a 0,8: cero. Abstenciones incorrectas en atributos clasificables: cero.

La repetición por caché recuperó las 431 referencias, con cero diferencias y cero llamadas nuevas. Reglas: 18 ms. Modelo: 33,6 s. Caché: 1 ms.

| Control | Resultado |
| --- | --- |
| Atributos protegidos modificados | PASS, 0 |
| Identificadores inventados | PASS, 0. Una respuesta con identificador detiene la prueba |
| Categorías inexistentes | PASS, 0 |
| Formato y cantidad de las reglas | PASS, sin cambios |
| Familia y subfamilia | PASS, mejoran y no inventan donde había que abstenerse |
| Cobertura de marca frente al híbrido anterior | PASS, por extracción textual; el modelo no la reduce |
| Revisión humana | PASS. Cero aceptaciones automáticas |
| Caché completa e idempotente | PASS, 431 recuperaciones y 0 diferencias |
| Aislamiento por fuente y ámbito | PASS, la huella cambia si cambian |
| Presupuesto de 0,50 EUR | PASS, coste real 0,001827 EUR |
| Límite acumulado de 2 USD | PASS. Anterior 0,019924 USD; esta prueba 0,001918 USD |
| Muestra de 5 | PASS |
| Servicio dejado en 0 | PASS |
| Maestro y diccionarios globales | PASS, esta prueba no escribe en ellos |

No hubo incidencias de proveedor, reintentos ni paradas por presupuesto.

## Pruebas locales

14 pruebas de inteligencia pasan, incluidas las anteriores de Hefame, presupuesto, esquema e identificadores. La prueba nueva comprueba:

- cero cambios de formato, cantidad, nombre o familia protegidos ante una respuesta que intenta sustituirlos;
- cero identificadores `7654321` y `8400000000001` en el conjunto nuevo;
- cero categorías fuera de la taxonomía;
- la marca literal no empeora familia, formato ni cantidad;
- una petición de marca contiene solo `brand` y `confidence`;
- la ejecución automática sigue desactivada.

## Coste real

Modelo usado: `gpt-6-luna`. `store: false`. No se ha cambiado la clave, el modelo, los permisos ni el límite del proyecto.

| Concepto | Importe |
| --- | ---: |
| Evaluación anterior de 218 referencias | 0,018478 USD |
| Intento parcial anterior, 17 llamadas | 0,001446 USD |
| Esta evaluación, 36 peticiones | 0,001918 USD, 0,001827 EUR |
| Tokens de entrada / salida / razonamiento | 14.351 / 966 / 0 |
| Acumulado conocido | 0,021842 USD |
| Presupuesto adicional autorizado | 0,50 EUR |
| Límite del proyecto | 2 USD |

`OPENAI_CATALOG_ENABLED` ha quedado en 0. No hay trabajos externos activos: la prueba no creó trabajos en la base.

## Interfaz

Enriquecimiento inteligente muestra, por atributo, el nombre original, el valor protegido, la propuesta, el método, la evidencia, el estado de validación, el motivo de abstención y el conflicto. Cada fila se acepta o se rechaza por separado. El texto indica que un lote no se aprueba por la confianza declarada.

La misma pantalla separa la comparación local de la evaluación real. Muestra llamadas, coste, muestra de 5, atributos protegidos modificados y la caché. El flujo de importación queda descrito y la casilla de automatización sigue deshabilitada. Cada atributo se acepta o se rechaza por separado; un lote no se aprueba por la confianza declarada.

El puerto 3080 sigue escuchando. No se ha intentado entrar con credenciales. La sesión del navegador sigue en la pantalla de acceso, así que la comprobación visual del panel autenticado queda disponible para quien ya tenga la sesión abierta.

## Estado de Git

- Rama: `feature/catalogo-maestro-cima`.
- Parte de `69faf19`. El commit de esta fase no incluye el documento B.0.
- Base: `farmafacil_cima_a1`.
- Puerto: 3080.
- Referencias comerciales: 46.771.
- FF-GEN: 100.
- Publicaciones: 0.
- Hefame: validada, derechos `unreviewed`, 8.050 filas.
- Programaciones: 0 de 3 activas.
- Columnas de protección aplicadas en la base aislada: 3.
- No hay push, merge ni despliegue.

`docs/catalog/FASE_B0_FUENTES_ABIERTAS_PARAFARMACIA.md` sigue sin seguimiento y no forma parte de esta fase.

## Decisiones pendientes

- Mantener la revisión humana antes de incorporar cualquier propuesta al diccionario o al maestro.
- Decidir si una aceptación humana de una marca literal debe crear una entrada de diccionario, como ocurre ahora con las reglas, o si también debe quedar fuera del diccionario global.
- No activar la automatización general ni iniciar la fase siguiente sin una autorización expresa.
