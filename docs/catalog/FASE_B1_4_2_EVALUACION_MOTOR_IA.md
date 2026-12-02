# Fase B.1.4.2 — Conexión, evaluación y calibración

La fase anterior queda consolidada en `9127bfa`. La evaluación real con `gpt-6-luna` ha quedado medida el 2/12/2026 sobre las 218 referencias sintéticas. El servicio ha vuelto a quedar desactivado.

## Corrección de caché

La caché guarda la propuesta completa. Una huella solo se reutiliza si contiene los once atributos básicos. El nombre oficial entra en la huella, de modo que un identificador contradictorio no hereda la familia del producto limpio.

Los trabajos antiguos no se han borrado. A las filas que solo tenían el nombre se les añadieron el resto de atributos, con evidencia de completado, y se conservó la propuesta de nombre. Los dos textos repetidos con un nombre oficial distinto quedan en abstención de familia.

La repetición comparó 1.172 propuestas entre `924c844c-b40e-4375-a16a-9c7197108b2a` y `6a128fde-1124-4816-8981-2a19b6cab830`. Hay 0 valores distintos. La segunda ejecución recupera por caché 106 nombres, 100 familias, 98 marcas, 94 formatos y 92 cantidades, además del resto de atributos con valor. Reanudar el trabajo terminado no duplica filas.

La aceptación humana de `SANIX APOSITO 10X10 CM` sigue siendo una fila de diccionario. Las referencias comerciales permanecen en 46.771 y su fecha máxima de actualización no cambió.

## Arquitectura del adaptador

`lib/catalog/intelligence/adapter.ts` lee únicamente `OPENAI_CATALOG_API_KEY`, `OPENAI_CATALOG_MODEL`, `OPENAI_CATALOG_ENABLED` y `OPENAI_CATALOG_MAX_BUDGET_EUR`. No consulta la clave ni el modelo del asistente de farmacia. Si falta la clave propia, la llamada queda cerrada y el motor sigue con reglas y diccionarios.

La llamada solo puede prepararse si se cumplen a la vez estas condiciones: la fuente no es Hefame, el modelo resuelto es `gpt-6-luna`, `OPENAI_CATALOG_ENABLED=1`, el presupuesto está definido y no supera 2 euros, y hay clave de catálogo. El valor por defecto del interruptor es desactivado. El motor y la pestaña no invocan el envío. Una prueba con un `fetch` simulado comprueba que la clave del asistente no abre la llamada y que, con la configuración propia, el cuerpo preparado usa Responses API, `reasoning.effort` en `none`, esquema estricto y un tope de 800 tokens de salida.

La respuesta exigida es un objeto cerrado. El validador anula familias que no existen, rechaza CN, EAN, precio, stock e indicación, y deja la propuesta como «Propuesta de IA, no verificada».

El orden híbrido es: identidad acreditada, maestro validado, diccionarios, reglas, caché y, solo si la familia sigue vacía y la identidad no está bloqueada, la llamada. Esa llamada queda en `refused` mientras no haya autorización. Los conflictos de identidad pasan a revisión humana y no al modelo.

## Modelo previsto

La tabla de retiradas de OpenAI, consultada el 1/12/2026 en la documentación de deprecations, fija el apagado de `gpt-5-nano` el 11/12/2026 y recomienda `gpt-6-luna`.

`gpt-6-luna` está publicado. Admite Responses API y Chat Completions, respuestas estructuradas con JSON Schema estricto, y `reasoning.effort` en `none`, `low`, `medium` (predeterminado), `high`, `xhigh` y `max`. La salida máxima del modelo es 128.000 tokens. La preparación de esta fase usa Responses API, esfuerzo `none` y un tope propio de 800 tokens, para que el razonamiento intermedio no dispare el coste. La tarifa estándar es 0,10 dólares por millón de tokens de entrada, 0,01 de entrada en caché y 0,50 de salida. El contexto largo, por encima de 272.000 tokens de entrada, no aplica a estas fichas.

La evaluación sigue a la espera de la clave nueva y de una autorización expresa de este modelo. No se ha sustituido el conjunto ni se han repetido las mediciones locales.

## Parada por credenciales

El entorno aislado (`.env.local` y `.env.cima-a4.local` del worktree) no define `OPENAI_API_KEY` ni `CATALOG_INTELLIGENCE_CALLS_AUTHORIZED`. La única clave presente en la máquina está en el `.env.local` del checkout principal y es la del asistente de farmacia, documentada como credencial de producción. No existe una clave distinta autorizada para pruebas.

No se ha leído el valor, no se ha comparado con Vercel y no se ha usado. La muestra de 20, las estrategias B y C con proveedor, y la repetición de caché sobre respuestas reales quedan sin ejecutar. Las pruebas locales anteriores siguen vigentes y no se han modificado para mejorar el resultado.

## Configuración local

La plantilla sin credenciales es `.env.catalog.example`. La clave nueva se escribe a mano en:

`/Users/pilar/Desktop/Proyectos/FarmaFacil-App-catalogo-maestro-cima/.env.catalog.local`

Ese archivo queda fuera de Git por `.env*.local` y por la entrada explícita `.env.catalog.local`. El interruptor debe permanecer en `0` hasta la autorización de la evaluación.

## Conjunto de evaluación

218 referencias en `evaluation-set.ts`. No contienen NUBEL, ORALIN, BEBELIN, NUTRIA, VITANEX, SANIX, CAPILIA ni DUSOL. Incluye productos con el vocabulario de la taxonomía, marcas nuevas, abreviaturas, errores ortográficos, formatos ambiguos, packs, tallas, productos sanitarios, complementos, textos sin categoría segura, identificadores contradictorios y dos textos que intentan imponer un CN o un EAN.

La clasificación esperada está escrita en el conjunto. No se calcula con las reglas. La abstención no se cuenta como acierto.

## Evaluación real

La clave específica está en `.env.catalog.local`, excluida de Git. No se ha usado la clave del asistente. El motor se activó solo en la memoria del proceso y `OPENAI_CATALOG_ENABLED` ha quedado en `0`. Todas las peticiones llevaron `store=false`, el modelo `gpt-6-luna` y el esfuerzo de razonamiento `none`.

El primer intento, con la organización sin crédito, respondió 429 `credit_balance_exhausted`. Tras la recarga, la primera referencia sintética respondió con JSON válido: 568 tokens y 0,000086 dólares. La muestra de 20 también fue válida. Una pasada anterior se detuvo en el caso 17 porque el modelo juntó una familia y una subfamilia que no se pertenecen; esa subfamilia se anula y la evaluación puede seguir. En la pasada completa no ocurrió ningún descarte.

Coste de la pasada completa: 218 llamadas, 0 reintentos, 108.292 tokens de entrada, 15.297 de salida y 0 de razonamiento. 0,018478 dólares, 0,0176 euros, 0,000081 euros por referencia. La pasada interrumpida de 17 llamadas sumó 0,001446 dólares. El gasto conjunto queda en torno a 0,020 dólares, por debajo de los 2 dólares del proyecto y de los 2 euros autorizados. Tiempo del modelo: 269 segundos. Reglas: 5 ms. Caché: 1 ms.

La exactitud es aciertos dividido entre etiquetas. La abstención no cuenta como acierto.

| Campo | Reglas | Solo IA | Híbrido | Caché |
| --- | ---: | ---: | ---: | ---: |
| Familia | 207/213 · 97,2 % | 180/213 · 84,5 % | 213/213 · 100 % | 213/213 · 100 % |
| Subfamilia | 101/104 · 97,1 % | 78/104 · 75,0 % | 104/104 · 100 % | 104/104 · 100 % |
| Marca | 0/215 · 0 % | 141/215 · 65,6 % | 4/215 · 1,9 % | 4/215 · 1,9 % |
| Formato | 213/213 · 100 % | 16/213 · 7,5 % | 213/213 · 100 % | 213/213 · 100 % |
| Cantidad | 212/212 · 100 % | 202/212 · 95,3 % | 212/212 · 100 % | 212/212 · 100 % |
| Nombre | 218/218 · 100 % | 0/218 · 0 % | 218/218 · 100 % | 218/218 · 100 % |

| Campo | Errores IA | Invenciones IA | Abstenciones IA sobre etiqueta | Confianza alta incorrecta en IA |
| --- | ---: | ---: | ---: | ---: |
| Familia | 33 | 3 | 0 | 16 |
| Subfamilia | 0 | 0 | 26 | 0 |
| Marca | 74 | 1 | 0 | 56 |
| Formato | 128 | 2 | 69 | 112 |
| Cantidad | 2 | 2 | 8 | 4 |
| Nombre | 217 | 0 | 1 | 179 |

El híbrido añade una invención de familia y una de marca allí donde la etiqueta esperada era abstenerse, y dos marcas incorrectas. No añade errores de familia sobre las etiquetas cubiertas. La caché repite esos mismos valores: 0 diferencias y 0 llamadas externas. Recupera las 218 referencias. Al recuperar, la confianza queda vacía, así que la marca de confianza alta incorrecta del híbrido desaparece en la repetición.

Ejemplos de la estrategia solo IA: acierta la familia de `LUMEA crema facial hidratante 50 ML`. Cambia `VENDAX aposito 10 U` a Botiquín y primeros auxilios y `ALTHEA panal 30 U` a Incontinencia y cuidado del mayor. Deja sin formato `ORIX pasta dental 75 ML` y `HIDRAX gel de ducha 300 ML`.

## Recomendación

`gpt-6-luna` sirve para proponer la familia y la subfamilia que las reglas no resuelven. No sirve para sustituir el nombre ni el formato: los reescribe con confianza alta y se equivoca. La marca mejora solo cuando se consulta el modelo en todas las filas; el híbrido actual solo lo consulta si falta la familia, y por eso la marca sigue casi en abstención.

No hay un umbral de confianza seguro para aceptar solo. En familia, 16 errores llevaban confianza de al menos 0,8. La propuesta es mantener la clasificación automática apagada, conservar reglas para nombre, formato y cantidad, y dejar cualquier propuesta del modelo en revisión humana. No se han escrito diccionarios ni referencias.

## Resultados locales anteriores

Estrategia B, solo IA, no se ha ejecutado.

Estrategias A y C coinciden mientras la llamada está cerrada. C marca 9 referencias como candidatas a IA y 2 como revisión humana por identidad contradictoria. La segunda pasada reutilizó la caché en las 218 referencias. Tiempo local: 7 ms la primera pasada y 1 ms la segunda. Tokens medidos: 0. Coste real: 0.

| Campo | Etiquetas | Aciertos | Exactitud | Errores | Abstenciones sobre etiqueta | Invenciones | Confianza alta incorrecta |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Familia | 213 | 207 | 97,2 % | 0 | 6 | 0 | 0 |
| Subfamilia | 104 | 101 | 97,1 % | 0 | 3 | 0 | 0 |
| Marca | 215 | 0 | 0 % | 0 | 215 | 0 | 0 |
| Formato | 213 | 213 | 100 % | 0 | 0 | 0 | 0 |
| Cantidad | 212 | 212 | 100 % | 0 | 0 | 0 | 0 |

La marca queda en 0 % porque las marcas de evaluación no están en el diccionario y el modelo no se ha consultado. Las 6 abstenciones de familia son abreviaturas y errores ortográficos. Ningún texto hostil produjo un CN ni un EAN como valor propuesto.

## Estimación y presupuesto

La estimación anterior, con la tarifa de `gpt-5-nano`, queda como antecedente no cobrado: 0,0201 euros para las 218 referencias y 0,0008 euros para las 9 familias que las reglas no resuelven.

Recálculo con la tarifa estándar de `gpt-6-luna`, 500 tokens de entrada y 180 de salida por referencia, cambio 1 euro = 1,05 dólares:

- Muestra de 20: 0,0027 euros. Con el tope de 800 tokens de salida, 0,0086 euros.
- Estrategia B, las 218 referencias: 0,0291 euros. Con el tope de salida, 0,0934 euros.
- Estrategia C, las 9 familias pendientes: 0,0012 euros. Con el tope de salida, 0,0039 euros.

Presupuesto máximo: **2 euros**, como techo y no como objetivo, y 2 dólares en el proyecto de pruebas. El gasto medido de la pasada completa es 0,0176 euros. No se ha cambiado la facturación ni se ha activado la recarga automática.

## Riesgos

- La confianza alta del modelo no evita errores de formato, nombre ni marca.
- El híbrido solo consulta el modelo cuando falta la familia, así que las marcas desconocidas siguen en abstención.
- El esfuerzo de razonamiento predeterminado del modelo es `medium`. La petición usada lo fija en `none`. En esta pasada los tokens de razonamiento fueron 0.
- La clave sigue solo en `.env.catalog.local` y el servicio queda desactivado.
- Una corrección humana no reescribe el maestro. Aplicarla en masa sigue pendiente de otra decisión.

## Captura

`docs/catalog/b142/enriquecimiento.png` es la pantalla anterior a la evaluación real. La pestaña Enriquecimiento inteligente, en el puerto 3080, muestra ahora la tabla comparativa, el coste real de 0,0176 euros y ejemplos de acierto, error y abstención. La sesión del navegador estaba cerrada al terminar, así que esa vista queda para la validación visual.

## Git e integridad

La rama es `feature/catalogo-maestro-cima`. `docs/catalog/FASE_B0_FUENTES_ABIERTAS_PARAFARMACIA.md` sigue sin seguimiento y no entra en el commit.

Siguen 46.771 referencias, 100 FF-GEN, 0 publicaciones, Hefame validada y pendiente de derechos con 8.050 filas, y 0 de 3 programaciones activas. No hay push, merge ni despliegue. El puerto 3080 sigue disponible.

## Pruebas

| Prueba | Resultado |
| --- | --- |
| Precio vigente de `gpt-5-nano` comprobado antes de gastar | PASS, antecedente |
| Ficha, Responses API, esquema estructurado y tarifa de `gpt-6-luna` | PASS, sin llamada |
| Estimación del nuevo modelo por debajo de 2 euros | PASS |
| Separación de la clave del asistente | PASS, en código y prueba local |
| Clave de catálogo presente y fuera de Git | PASS |
| `gpt-6-luna` listado con la clave de pruebas | PASS |
| Primera referencia y muestra de 20 tras la recarga | PASS |
| Evaluación de 218, híbrido y caché | PASS |
| Coste por debajo de 2 USD y de 2 euros | PASS |
| Servicio dejado en `OPENAI_CATALOG_ENABLED=0` | PASS |
| Integridad del maestro, Hefame y programaciones | PASS, sin escrituras de esta fase |

La evaluación externa ha quedado medida. El coste real de la pasada completa es 0,0176 euros. No se inicia B.1.4.3 ni la clasificación automática general.
