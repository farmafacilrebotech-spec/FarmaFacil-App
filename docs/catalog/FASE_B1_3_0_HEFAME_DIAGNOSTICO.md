# Fase B.1.3.0 — Diagnóstico del catálogo Hefame

Fecha: 27/11/2026.

Entorno: rama `feature/catalogo-maestro-cima`, base `farmafacil_cima_a1`, aplicación en `http://127.0.0.1:3080`.

Análisis interno y de solo lectura del archivo `FarmaFacil_Catalogo_Hefame.xlsx`, extraído de las 172 páginas del PDF CRFARMA Febrero 18. No se ha importado ninguna referencia, no se ha modificado la base de datos y no se ha publicado ningún producto.

## Consolidación de B.1.2

La fase B.1.2 queda en el commit independiente `35bcecd` — `feat(catalog): añadir el importador universal de catálogos comerciales`.

Pruebas repetidas antes del commit, todas en PASS:

- Importador universal, 8 casos.
- Validación compartida del importador de farmacia, 6 casos.

El asistente sigue disponible en Importaciones y sincronización: http://127.0.0.1:3080/catalogo?seccion=sincronizacion&asistente=importar. El puerto 3080 sigue en marcha.

El maestro no ha cambiado con este diagnóstico: 42.096 presentaciones CIMA, 4.675 efectos y accesorios, 46.771 referencias en total, todas sin publicar. Los 100 tipos FF-GEN no se han tocado.

## Qué contiene el archivo

Hoja `Catálogo`, 8.050 filas y 8 columnas. Los códigos están guardados como texto.

| Dato original | Resultado |
|---|---|
| Filas | 8.050 |
| Códigos únicos de seis dígitos | 8.050 |
| Códigos duplicados | 0 |
| Códigos con cero inicial | 306 |
| Descripciones vacías | 0 |
| Páginas PDF | 1 a 172 |
| Fuente | Hefame CRFARMA |
| Edición | Febrero 18 |
| Derechos de reutilización | Pendiente de verificar, en las 8.050 filas |
| IVA original | N en 4.950 filas y R en 3.100. No hay leyenda ni porcentaje |
| Precio histórico | Presente en las 8.050 filas. No se usa y no se trata como precio actual |
| EAN, marca, laboratorio, familia o fotografía | No hay columnas |

Quitar el cero inicial a esos 306 códigos no los haría coincidir con otro código nacional del maestro. El diagnóstico no los recorta.

Hay dos descripciones repetidas, cada una con dos códigos distintos. No se fusionan:

- `019048` y `024146`: LACER DUPLO CEPILLO MEDIO+CEPILLO VIAJE.
- `159506` y `183884`: OTC ANTIPIOJOS LENDRERA.

La hoja `Incidencias` del propio Excel ya advierte que el PDF dice «Código» y no confirma que todos sean códigos nacionales, que la edición es de 2018, que el precio no tiene tipo, que N y R no tienen leyenda, y que no hay EAN.

## Códigos nacionales

Un código se considera código nacional de forma fiable solo cuando coincide, carácter a carácter, con un código nacional ya guardado en el maestro. La forma de seis dígitos es compatible con el código nacional de este maestro, pero no basta para afirmarlo.

| Cruce | Referencias |
|---|---|
| Coincidencia exacta con las 42.096 presentaciones CIMA | 0 |
| Coincidencia exacta con los 4.675 efectos y accesorios | 206 |
| Código de seis dígitos sin coincidencia | 7.844 |

Las 206 coincidencias son accesorios del nomenclátor (`SNS_ACCESSORY`), con comercialización desconocida en el maestro. No hay ninguna presentación de prescripción ni de OTC.

Las 7.844 restantes son referencias nuevas potenciales. No se clasifican como parafarmacia por estar ausentes de CIMA. Tampoco se consideran descatalogadas: la ausencia de un código en el maestro actual no dice que el producto de 2018 haya dejado de existir, ni que siga comercializado.

No hay ninguna descripción del archivo que sea idéntica, ya normalizada, al nombre de otra referencia con un código distinto. No se ha fusionado nada por similitud de nombre.

## Contraste de las 206 descripciones

El nombre oficial y la descripción de 2018 se comparan por términos, no por una fusión automática. Se ignoran las palabras de forma, talla y color. Una identidad solo se da por compatible cuando al menos dos términos distintivos de cinco letras o más del nombre oficial están en la descripción y no hay un calibre, una longitud o una dimensión única que digan otra cosa.

| Resultado | Referencias | Lectura |
|---|---|---|
| Identidad compatible | 26 | El texto de 2018 cubre el nombre oficial y las medidas no se contradicen |
| Identidad pendiente de verificar | 169 | El código coincide, pero el nombre oficial es demasiado corto o no queda cubierto |
| Conflicto de identidad | 11 | Cambia el modelo o una medida única |

Las 206 descripciones difieren en la redacción del nombre oficial. Aunque la identidad sea compatible, el texto de 2018 no debe sustituir al nombre del nomenclátor.

Ejemplos de identidad compatible:

| Código | Descripción de 2018 | Nombre oficial |
|---|---|---|
| 499541 | ACTREEN GLYS SET NELATON 25CM CH10 30UND | ACTREEN GLYS SET NELATON FEMENINO CH10 30U |
| 499434 | ACTREEN GLYS SET NELATON 50CM CH12 30UND | ACTREEN GLYS SET NELATON MASCULINO CH12 30U |
| 499442 | ACTREEN GLYS SET NELATON 50CM CH14 30UND | ACTREEN GLYS SET NELATON MASCULINO CH 14 30 U |

Conflictos:

| Código | Motivo | Descripción de 2018 | Nombre oficial |
|---|---|---|---|
| 495556 | Modelo | ACTREEN CATH NELATON HOMBRE 45CM CH12 | ACTREEN LITE CATH NELATON 45CM CH12 60U |
| 495614 | Modelo y longitud | ACTREEN CATH NELATON MUJER 25CM CH12 60U | ACTREEN LITE CATH NELATON 20CM CH12 60U |
| 499558 | Modelo | ACTREEN GLYS SET NELATON 25CM CH12 30UND | ACTREEN HI-LITE SET NELATON CH12 30U |
| 495648 | Modelo y medida | ASKINA TOUCH APOSITOS 10X10 CM. | ASKINA DRESSIL ACTIVE 15X15 CM 3U |
| 495671 | Modelo y medida | ASKINA TRANSORBENT SACRUM APOSITOS 16x18 | ASKINA DRESSIL BORDER LITE 15X15 CM 3 U |
| 497289 | Medida | BOLSA FLEXIMA 3S COLO CONVEX MAX 45/25MM | FLEXIMA 3S COLO CONVEXA MAXI BEIGE 55MM 30+7U |
| 466771 | Medida | BOLSA FLEXIMA COLO MAXI TR 35 MM 30 UDS | FLEXIMA 3S COLO MAXI TR 45MM 30+7U |
| 498139 | Modelo | MEDIA MEDILAST LARGA BLONDA BEIG CF MED. | MEDILAST 510 (BANDA SILICONA) T. MEDIANA |
| 498121 | Modelo | MEDIA MEDILAST LARGA BLONDA BEIG CF PEQ. | MEDILAST 510 (BANDA SILICONA) T. PEQUEÑA |
| 498154 | Modelo | MEDIA MEDILAST LARGA BLONDA BEIGE CF EGD | MEDILAST 510 (BANDA SILICONA) T. EXTRA-GRANDE |
| 498147 | Modelo | MEDIA MEDILAST LARGA BLONDA BEIGE CF GDE | MEDILAST 510 (BANDA SILICONA) T. GRANDE |

Dos filas más, `497396` y `497404`, escriben `45/15` y `55/15` donde el nombre oficial abre un rango `45/15-26` y `55/15-36`. Quedan entre las 169 pendientes: la cifra del catálogo es el inicio del rango, no una medida enfrentada.

## Marcas

El archivo no trae columna de marca. No se ha inventado ninguna ni se ha copiado un laboratorio.

La señal siguiente es solo la primera palabra significativa de la descripción, repetida al menos 49 veces. Sirve para ver la cobertura del texto, no para dar la marca por verificada:

| Primera palabra | Filas |
|---|---|
| EUCERIN | 168 |
| SUAVINEX | 166 |
| VICHY | 139 |
| NUK | 81 |
| CHICCO | 79 |
| VARISAN | 79 |
| GUM | 77 |
| NUTRIBEN | 74 |
| BIMANAN | 67 |
| MEDILAST | 66 |
| KLORANE | 65 |
| MARTIDERM | 64 |
| NESTLE | 64 |
| ARKOCAPSULAS | 63 |
| BABE | 63 |
| AVENT | 62 |
| SCHOLL | 60 |
| LACER | 52 |
| SEBAMED | 49 |

En las coincidencias con el nomenclátor, esa primera palabra también abre el nombre oficial en seis casos repetidos: FLEXIMA (35), MEDILAST (33), ASKINA (18), VARISAN (12), ACTREEN (10) y ALMARYS (10). El resto de las señales no tiene ese apoyo.

## Formatos, packs y promociones

4.993 descripciones contienen una medida o una forma reconocible: miligramos, gramos, mililitros, calibre, centímetros, dimensión, comprimido, cápsula, sobre, apósito, talla u otra forma equivalente. Las otras 3.057 no. Es una señal del texto original, no un formato cargado en el maestro.

173 filas contienen un pack, una promoción o un kit. El criterio busca `PACK`, `DUO`, `TRIO`, `LOTE`, `KIT`, `2X1`, `3X2`, `AHORRO`, `REGALO` o `RECAMBIO`. Una medida como `10x10` no cuenta como promoción.

Ejemplos originales:

- `181820` ALGASIV COLUTORIO 250 ML. PACK 2X1.
- `155906` ANTIPIOX PACK LOCION+CHAMPU+LENDRERA.
- `186987` ACTIFEMME DUO 10 CAP VAGIN+ 14 CAP ORAL.
- `176887` AEROSOL ULTRASONIDOS PIC ARTSANA KIT.
- `354704` AGUA ROSAS RECAMBIO 500 ML.

## Propuesta de clasificación

La propuesta es inferida. El archivo no trae familia ni subfamilia. Solo se usan las 26 familias comerciales y las cinco subfamilias que ya existen en la taxonomía. Si ninguna palabra encaja, la fila queda en «Pendiente de clasificar». No se usa «Otros productos» como cajón de resto, y no se asigna parafarmacia.

| Familia propuesta | Filas |
|---|---|
| Pendiente de clasificar | 5.638 |
| Dermocosmética | 602 |
| Salud bucodental | 373 |
| Cuidado capilar | 255 |
| Protección solar | 176 |
| Bebé e infantil | 144 |
| Botiquín y primeros auxilios | 112 |
| Ortopedia | 106 |
| Óptica y cuidado ocular | 103 |
| Sexualidad y salud íntima | 67 |
| Vitaminas y complementos | 66 |
| Higiene personal | 66 |
| Cuidado de los pies | 63 |
| Equipamiento sanitario | 58 |
| Belleza y maquillaje | 46 |
| Cuidado auditivo | 42 |
| Herboristería y fitoterapia | 41 |
| Salud respiratoria | 34 |
| Salud digestiva | 17 |
| Nutrición y dietética | 17 |
| Deporte y recuperación | 5 |
| Descanso y bienestar | 5 |
| Repelentes y protección | 4 |
| Embarazo y maternidad | 4 |
| Mascotas | 3 |
| Incontinencia y cuidado del mayor | 3 |

Subfamilias ya existentes que encajan con el texto:

| Subfamilia | Filas | Familia |
|---|---|---|
| Solar adulto | 170 | Protección solar |
| Higiene bebé | 89 | Bebé e infantil |
| Solar infantil | 6 | Protección solar |
| Limpieza facial | 6 | Dermocosmética |
| Hidratación facial | 2 | Dermocosmética |

Estas cifras no se han escrito en el maestro.

## Calidad y actualización

- Identidad confirmada por código y texto compatible: 26, todas accesorios del nomenclátor.
- Identidad pendiente: 169 coincidencias de código y las 7.844 filas sin coincidencia.
- Conflictos: los 11 de la tabla anterior. Hay que revisarlos antes de vincular el código.
- Actualización del maestro: ninguna. El nombre oficial no se sustituye por la redacción de 2018. El precio histórico y las letras N y R no son datos actuales.
- Marcas identificables con apoyo del nombre oficial: las seis repetidas en las coincidencias. El resto son señales de la descripción.
- Formatos identificables: 4.993 descripciones con medida o forma. No hay columna de formato.
- Posibles descatalogados: no hay evidencia por producto. Las 206 coincidencias tienen comercialización desconocida. La edición es de febrero de 2018, así que la vigencia de las 8.050 filas está sin acreditar.

## Derechos de reutilización

El catálogo es histórico de Hefame, edición Febrero 18. Las 8.050 filas dicen «Pendiente de verificar». Disponer del archivo no autoriza a reutilizarlo en el maestro compartido ni en todas las farmacias.

Esta fase se limita al análisis interno. No se han creado referencias, sesiones de importación, hechos de fuente ni fotografías.

## Qué haría el importador universal

Se ha consultado el mapeo automático con las cabeceras reales, sin ejecutar la importación.

Hoy solo propondría la columna «Descripción» como descripción. Dejaría sin asignar el código, el precio histórico, el IVA, la página, la fuente, la edición y los derechos. El nombre comercial es obligatorio, así que las 8.050 filas quedarían rechazadas por falta de nombre. El precio histórico tampoco se propondría solo: su cabecera no es exactamente «Precio».

Para contrastarlo después haría falta un mapeo manual:

- Código original → Código Nacional.
- Descripción → Nombre comercial.
- Precio histórico, solo si se quiere conservar en la revisión. No debe pasar al maestro.
- Derechos de la fuente: sin revisar, equivalente a «Pendiente de verificar».

Con ese mapeo y con los derechos todavía sin acreditar, el resultado esperado es:

- 8.050 filas leídas y ninguna incorporada al maestro compartido.
- 206 reconocidas como efectos y accesorios ya presentes. El importador solo vincularía la fuente, y con derechos sin acreditar esa vinculación también se retiene.
- 0 medicamentos CIMA.
- 7.844 referencias nuevas, sin publicar y sin clasificar como parafarmacia, retenidas en el área de revisión.
- 0 códigos duplicados y conservación de los 306 ceros iniciales, porque las celdas son texto.
- Ningún EAN inventado.

El importador actual no compara descripciones. Los 11 conflictos de esta nota pasarían como accesorios ya presentes, sin alerta de identidad. Esa diferencia queda pendiente para una fase posterior, si se autoriza.

## Restricciones cumplidas

- No se han importado referencias.
- No se ha modificado la base de datos.
- No se han publicado productos ni descargado fotografías.
- No se ha hecho scraping.
- No se han tocado staging, producción ni otros worktrees.
- No hay push, merge ni despliegue.

## Estado de Git

- Rama: `feature/catalogo-maestro-cima`.
- B.1.2: `35bcecd`.
- Este informe queda sin commit.
- `docs/catalog/FASE_B0_FUENTES_ABIERTAS_PARAFARMACIA.md` sigue sin seguimiento y fuera de esta fase.

La fase siguiente no se inicia hasta recibir autorización expresa.
