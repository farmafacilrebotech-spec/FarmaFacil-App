# Diagnóstico v1 — Maestro de productos e integración CIMA

**Fecha de las consultas:** 25 de noviembre de 2026, hora peninsular.  
**Rama:** `feature/catalogo-maestro-cima`  
**Base:** `integration/farmafacil-staging-2026-11-24` en `c6b76fd`  
**Worktree:** `/Users/pilar/Desktop/Proyectos/FarmaFacil-App-catalogo-maestro-cima`  
**Documento de referencia API:** CIMA REST API v1.23 (AEMPS).  
**Alcance de esta entrega:** diagnóstico y arquitectura. Sin migraciones, sin cambios de código funcional y sin acceso a las bases compartidas.

Las cifras marcadas como **comprobadas** salen de `totalFilas` o de un recuento sobre las filas descargadas. Las marcadas como **muestra** no se extrapolan al censo.

---

## 1. Resumen ejecutivo

FarmaFácil ya tiene un catálogo maestro, y es de otro grano del que hace falta para CIMA. `ff_master_catalog_products` guarda 100 tipos genéricos (`FF-GEN-001` … `FF-GEN-100`): sin marca, sin precio, sin imagen y sin Código Nacional. El surtido real de cada farmacia vive en `pharmacy_products`, con precio y stock en esa misma fila.

CIMA publica medicamentos y presentaciones comerciales, no parafarmacia. La API REST es pública, responde JSON sin autenticación y pagina a 200 filas. En las consultas de hoy:

| Conjunto | Cifra | Tipo |
|---|---:|---|
| Medicamentos autorizados | 20.543 | Comprobada (`totalFilas`) |
| Autorizados sin receta | 1.295 | Comprobada |
| Autorizados con receta | 19.248 | Comprobada |
| Autorizados, comercializados, sin receta | 1.067 | Comprobada |
| Autorizados, comercializados, con receta | 15.072 | Comprobada |
| Comercializados, sin filtrar autorización | 16.142 | Comprobada |
| Presentaciones comercializadas | 20.613 | Comprobada |
| Problemas de suministro (`totalFilas`) | 932 | Comprobada |
| Códigos ATC declarados por `maestras=7` | 7.360 | Total declarado por la API; no recorrido fila a fila |

El número de registro AEMPS y el Código Nacional no son el mismo dato. Un medicamento (`nregistro`) agrupa una o varias presentaciones (`cn`). La lista no trae EAN ni ATC. El ATC aparece en la ficha de detalle. Las fotos son thumbnails JPEG servidos por AEMPS y su cobertura es irregular: en la última página de medicamentos sin receta comercializados no había ninguna foto.

Propuesta: conservar `FF-GEN` como catálogo genérico de solicitud y añadir, en el mismo módulo de catálogo, una identidad comercial única por presentación. Las farmacias siguen teniendo precio, stock y promociones solo en su surtido. Un producto ausente de CIMA queda en `UNKNOWN`. CIMA no autoriza a clasificarlo como parafarmacia. Medicamentos, con receta y sin receta, quedan fuera del catálogo público, del carrito, del pago, de las promociones y de la reserva hasta una validación jurídica expresa.

La pantalla de SuperAdmin que hay que ampliar es la ya existente en `/catalogo`, más el bloque de taxonomía en `/catalogo/taxonomia`. No hace falta otra pantalla de maestro.

---

## 2. Inventario de funcionalidades existentes

Estado leído en esta rama. «En código» significa que el archivo está en el repositorio. «Aplicado en staging o producción» no se ha comprobado: esta fase no ha consultado esas bases. La entrega de catálogo del 24 de noviembre de 2026 declara que las migraciones 089 y 090 de catálogo no se aplicaron en staging ni en producción.

| Funcionalidad | Estado | Dónde |
|---|---|---|
| Maestro genérico de 100 tipos | Implementado | `ff_master_catalog_products`, `lib/catalog/master-catalog.ts`, `/catalogo` |
| Proyección a farmacias en modo `generic` | Implementado | RPC de attach/sync en migración 054; botón «Sincronizar con farmacias generic» |
| Catálogo propio por farmacia (`own`) | Implementado | `pharmacy_products` + `pharmacy_settings.catalog_mode` |
| Taxonomía de 26 categorías comerciales + «Pendiente de clasificar» | En código; SQL de 089 no confirmado en bases compartidas | `lib/catalog/taxonomy.ts`, `/catalogo/taxonomia` |
| Familias y subfamilias de origen (Excel / proveedor) | En código, por farmacia | `source_family`, `source_subfamily`, `pharmacy_category_import_equivalences` |
| Marcas | Parcial | Texto `pharmacy_products.brand`. No hay tabla de marcas |
| Laboratorios | Parcial | Columna `laboratory` prevista en 089 e importador. No hay maestro de laboratorios |
| Importación Excel | Implementada en aplicación | Mapeo, equivalencias, lotes, historial y reversión. La persistencia de jobs depende de 090 |
| Código Nacional | Parcial | El importador separa un CN de 6–7 dígitos si venía en la columna EAN. La columna `national_code` está en el SQL 089 |
| EAN | Implementado por farmacia | Único por `(pharmacy_id, ean)` cuando no es nulo. CIMA no lo aporta |
| Imágenes de producto | No hay columna de foto | Ilustraciones SVG genéricas por formato o categoría (`lib/catalog/product-illustration.ts`). El maestro `FF-GEN` rechaza `image_url` |
| Catálogo de kiosko | Implementado | `lib/kiosk/catalog.ts`. Oculta inactivos y «Pendiente de clasificar». No conoce medicamentos |
| Catálogo público QR | Implementado | Migración 055 y `lib/kiosk/public-catalog.ts`. Respeta `catalog_mode`. Sin lógica CIMA |
| Precio y stock | Implementados en la fila de la farmacia | `price`, `stock`, `min_stock`. El stock 0 no bloquea el pedido |
| Promociones de producto | No implementadas | La ruta `/f/{id}/promociones` se prueba como módulo vacío o placeholder. Las «promos» existentes son de plaza comercial de suscripción, no de producto |
| Permisos de catálogo | Implementados | `catalog.view`, `catalog.manage`, `catalog.stock.update` (migración 074) |
| Integración CIMA / AEMPS | Ausente | No hay cliente, tablas ni trabajos de sincronización |
| Fuentes externas futuras (Medipim, PharmaDB, BOT PLUS, AECOC, Fedefarma) | Ausentes | El diseño de esta propuesta deja un registro de fuentes para incorporarlas sin rehacer el núcleo |

---

## 3. Tablas y campos actuales

### 3.1 Maestro genérico — `ff_master_catalog_products`

Definido en `supabase/migrations/054_master_catalog_generic_v1.sql`.

| Campo | Papel |
|---|---|
| `id` | Texto `FF-GEN-###`. Check de formato y, en la misma migración, comprobación de exactamente 100 filas |
| `category_id`, `category_name`, `subcategory_name` | Taxonomía antigua de 8 familias, con alias hacia las 26 categorías |
| `generic_product_type` | Nombre del tipo («Crema de manos», «Pasta dental de uso diario») |
| `record_type` | Fijo `generic_request_type` |
| `availability_status` | `confirm_with_pharmacy` en el seed |
| `active_standard_catalog` | Alta lógica. No hay DELETE de negocio |
| `available_in_plans` | `pilot`, `general` |

RLS: lectura con permisos de plataforma de farmacias o trials; escritura con `platform.pharmacies.write`.

Este registro no puede absorber CIMA. Un Código Nacional, una marca o una foto rompen el contrato del tipo genérico. Convertir esta tabla en el maestro comercial borraría el catálogo de solicitud que ya usan las farmacias en modo `generic`.

### 3.2 Surtido de farmacia — `pharmacy_products`

Grano: un producto de una farmacia. El precio y el stock nacen aquí y se quedan aquí.

| Origen | Campos |
|---|---|
| Migración 020 | `id`, `pharmacy_id`, `sku`, `ean`, `name`, `description`, `brand`, `category`, `price`, `stock`, `min_stock`, `is_active`, `is_featured`, `created_by`, `updated_by`, `created_at`, `updated_at` |
| Migración 022 | `source` (`manual`, `import`, `demo`; 054 añade `generic`), `source_ref` |
| Migración 054 | `subcategory`, `availability_status` (`confirm_with_pharmacy`, `available`, `unavailable`), `master_catalog_id` → `FF-GEN` |
| SQL 089 de catálogo, en el repositorio | `national_code`, `laboratory`, `source_family`, `source_subfamily`, `category_id`, `subcategory_id`, `classification_status` (`classified`, `pending_classification`, `excluded_medicine`, `review`) |

Unicidad actual, siempre dentro de la farmacia: EAN, SKU y, si viene del maestro genérico, `master_catalog_id`. El mismo EAN puede existir en dos farmacias. No hay unicidad global de CN.

`classification_status = excluded_medicine` es una marca de importación por farmacia. No distingue OTC de prescripción y no está alimentada por CIMA.

### 3.3 Taxonomía e importación

| Tabla (SQL 089 / 090) | Papel |
|---|---|
| `ff_catalog_categories` | 26 categorías comerciales + `pending_classification` (`is_commercial = false`) |
| `ff_catalog_subcategories` | Subcategorías por categoría |
| `ff_catalog_category_aliases` | Las 8 familias del maestro genérico → slug nuevo |
| `pharmacy_featured_categories` | Orden local de categorías destacadas |
| `pharmacy_category_import_equivalences` | Familia de origen → categoría FarmaFácil, por farmacia, proveedor y formato |
| `pharmacy_catalog_import_jobs` | Historial de importación |
| `pharmacy_catalog_import_job_items` | Fila importada, acción y producto afectado. Base de la reversión |

El importador (`lib/pharmacies/product-import.ts`) ya hace una cosa que hay que conservar: si la columna EAN trae 6 o 7 dígitos y no hay CN explícito, mueve ese valor a Código Nacional y deja el EAN vacío. `looksLikeEan13` acepta 12 o 13 dígitos. `looksLikeNationalCode` acepta 6 o 7. No fabrica un EAN a partir del CN.

El emparejamiento dentro de la farmacia es EAN, luego CN, luego SKU. Nunca solo por nombre.

### 3.4 Lo que el modelo actual no tiene

- Identidad comercial global, independiente de la farmacia.
- Separación medicamento / presentación.
- Varios identificadores externos por producto (CN, EAN, registro AEMPS, SKU de proveedor, SKU del programa de gestión).
- Prioridad de fuentes, hechos por fuente y cola de conflictos.
- Clase regulatoria `PARAPHARMACY | OTC | PRESCRIPTION | UNKNOWN`.
- Foto de producto con licencia y fecha de actualización.
- Trabajos de sincronización con un proveedor externo.
- Promociones de producto.

### 3.5 Numeración de migraciones

En `supabase/migrations/` conviven dos archivos `089` y dos `090`:

- `089_catalog_taxonomy_import_v1.sql` y `089_launch_seat_events_commitment_v1.sql`
- `090_catalog_import_jobs_v1.sql` y `090_email_sends_mailbox_purposes_v1.sql`

La última migración numerada de esta rama es la 104. La nota de catálogo reserva el 105 como número que no debe usarse y el 106 para `visible_name`. Cualquier SQL nuevo de este diseño debe empezar en **107** y no reutilizar 089 ni 090.

---

## 4. Resultado real de las pruebas de la API

Base: `https://cima.aemps.es/cima/rest/`.  
Cliente: GET de solo lectura, `Accept: application/json`, sin API key ni cookie.  
Documento v1.23 consultado en paralelo. La API real devuelve campos que el PDF no lista.

### 4.1 Conectividad y autenticación

Todas las consultas útiles respondieron **HTTP 200** con `content-type: application/json;charset=UTF-8`. No apareció `WWW-Authenticate` ni `Retry-After`. No hubo HTTP 401 ni 429 en el conjunto de peticiones de esta fase (varias decenas, secuenciales, con pausa breve).

Eso demuestra que el acceso de lectura no exige credencial. No demuestra que no exista un límite: esta fase no lo ha buscado con carga.

### 4.2 Forma de la respuesta y paginación

Los listados traen `totalFilas`, `pagina`, `tamanioPagina` y `resultados`. El tamaño de página observado es **200** y el PDF no documenta un parámetro para cambiarlo. El parámetro de página es `pagina`.

Comportamientos comprobados:

| Petición | Resultado |
|---|---|
| `medicamentos?receta=0&comerc=1&autorizados=1` | 200, `totalFilas` 1.067. La página 2 repite el mismo total |
| `medicamentos?receta=0&comerc=1&autorizados=1&pagina=6` | 200, 67 filas. 5 × 200 + 67 = 1.067 |
| `medicamentos?receta=0&comerc=1&autorizados=1&pagina=99999` | **204** y cuerpo vacío |
| `medicamentos` sin filtros | **204** y cuerpo vacío |
| `presentaciones` sin filtros | **204** y cuerpo vacío |
| `presentacion/000000` | **204** y cuerpo vacío |

Un 204 no es un error JSON. El cliente futuro tiene que tratar cuerpo vacío como «sin filas», no como fallo de parseo, y tiene que distinguir una página fuera de rango de un corte de red.

### 4.3 Endpoints pedidos

| Método | Probado | Qué devolvió |
|---|---|---|
| `GET medicamentos` | Sí, con filtros | Lista paginada. Sin filtros, 204 |
| `GET medicamento?nregistro=42956` | Sí | Ficha del medicamento, con `atcs`, `presentaciones`, `fotos` y `docs` |
| `GET medicamento?cn=700693` | Sí | El mismo medicamento `42956`, no la presentación. El CN resuelve al padre |
| `GET presentaciones?comerc=1` | Sí | Lista paginada. `totalFilas` 20.613 también en las páginas 50 y 103 |
| `GET presentacion/700693` | Sí | Presentación con `nregistro` `42956` y `cn` `700693` |
| `GET registroCambios?fecha=dd/mm/yyyy` | Sí | Lista paginada. El array se llama `cambio`, no `cambios` como en el PDF |
| `GET psuministro` | Sí, página 1 | `totalFilas` 932. No se recorrieron las demás páginas |
| `GET notas?nregistro=42956` | Sí | `[]` (el medicamento de ejemplo no tiene notas) |
| `GET maestras` | Sí, casos puntuales | Ver sección 4.8 |

No se llamó a `POST buscarEnFichaTecnica`, ni se descargaron fichas HTML completas, ni se recorrieron todas las páginas.

### 4.4 Estructura que la lista no documenta del todo

Además de los campos del PDF, la lista real incluye `labcomercializador`, `generico` y `vtm`. La presentación añade `dcp` y `dcpf` (descripción clínica). El problema de suministro añade `tipoProblemaSuministro`.

La lista de medicamentos **no trae** `atcs` (0 de 200 en todas las páginas inspeccionadas). El ATC sí viene en `GET medicamento` y en `GET presentacion/{cn}`.

No aparece ningún campo EAN, GTIN o código de barras.

Las fechas viajan en milisegundos de epoch, con desplazamiento que encaja en GMT+2 como dice el PDF. Ejemplos convertidos:

| Valor | Fecha leída |
|---|---|
| `fecha` de un cambio | 24 de noviembre de 2026, 09:56 (+02) |
| `fecha` de una foto de ejemplo | 29 de mayo de 2025 |
| `estado.aut` de una presentación de ejemplo | 13 de diciembre de 2017 |
| `estado.aut` negativo de un medicamento antiguo | 1 de abril de 1966 |

Hay autorizaciones anteriores a 1970. El parser tiene que aceptar epoch negativo.

### 4.5 Medicamento y presentación no son intercambiables

Caso real `A.A.S.`:

| Dato | Valor |
|---|---|
| `nregistro` | `42956` |
| Nombre del medicamento | `A.A.S. 500 mg COMPRIMIDOS` |
| `cpresc` | `Sin Receta` |
| `receta` | `false` |
| Presentación | `cn` `700693`, nombre `A.A.S. 500 mg COMPRIMIDOS , 20 comprimidos` |
| Laboratorio titular | Laboratorio Stada S.L. |

En la ficha, `presentaciones[].cn` es el Código Nacional. En el tipo «Presentación» del PDF, la columna `cn` está descrita como «nº de registro». La respuesta real desmiente esa frase del PDF: en la presentación, `nregistro` y `cn` viajan separados.

Hay registros no numéricos (`BE114572` en el registro de cambios). El identificador AEMPS es texto, no un entero de 5 o 6 dígitos.

`comerc=1` en medicamentos significa que el medicamento tiene alguna presentación comercializada. `comerc` en una presentación es de esa presentación. Un medicamento comercializado puede tener presentaciones no comercializadas.

### 4.6 Condiciones de prescripción vistas en la página 1

En `medicamentos?comerc=1`, página 1, los textos `cpresc` distintos fueron:

- Sin Receta
- Medicamento Sujeto A Prescripción Médica
- Medicamento Sujeto A Prescripción Médica. Tratamiento De Larga Duración
- Medicamento Sujeto A Prescripción Médica. Psicótropos
- Diagnóstico Hospitalario
- Uso Hospitalario

En autorizados no comercializados aparecieron además estupefacientes y «Uso Hospitalario Y Centros De Diagnóstico Autorizados».

La clase regulatoria debe salir del booleano `receta`, no de una igualdad exacta con el texto `cpresc`. El texto se guarda como atributo. Uso hospitalario, psicótropos y estupefacientes siguen siendo prescripción; no abren una quinta clase.

### 4.7 Registro de cambios

`fecha` significa «desde esa fecha en adelante».

| Desde | `totalFilas` | Lectura |
|---|---:|---|
| 25/11/2026 (el día de la prueba) | 7 | Comprobada |
| 24/11/2026 | 2.156 | Comprobada |
| 18/11/2026 | 11.123 | Comprobada |
| 01/11/2026 | 34.577 | Comprobada |

Página 1 desde el 24/11/2026: 200 filas, **200 `nregistro` distintos**, 199 con `tipoCambio` 3 (modificado) y `cambio: ["matinf"]`, 1 con `tipoCambio` 1 (alta). El volumen de un día puede ser alto y, en esa página, casi todo era material informativo, no un cambio de receta ni de comercialización.

`tipoCambio` según el PDF: 1 alta, 2 baja, 3 modificado. En la muestra dominó el 3. No se ha visto un 2 en esas 200 filas.

### 4.8 Maestras y problemas de suministro

| Consulta | Resultado |
|---|---|
| `maestras?maestra=6&nombre=CINFA` | 1 fila: `LABORATORIOS CINFA S.A.` |
| `maestras?maestra=1&nombre=PARACETAMOL` | 1 fila: id 12, código `12A`, nombre `PARACETAMOL` |
| `maestras?maestra=7&codigo=N02BE01` | `totalFilas` **7.360**. El primer ítem fue el ATC `A` (Tracto alimentario y metabolismo). El filtro `codigo` no devolvió solo `N02BE01` |
| `maestras?maestra=3` y `maestra=4` | 204 vacío |
| `psuministro` | `totalFilas` 932, página de 200. Ejemplo activo: azitromicina, `cn` `764522`, con observación de alternativas |

7.360 es el total que declaró esa respuesta de la maestra ATC. No se paginó el diccionario completo, así que no es un recuento propio de filas. Las formas farmacéuticas y las vías (maestras 3 y 4) no respondieron sin más parámetros; sus catálogos no quedan contados.

### 4.9 Límites prácticos para un trabajo por lotes

Una carga de listas, sin fichas de detalle:

- Medicamentos comercializados: 16.142 / 200 = **81 páginas**.
- Presentaciones comercializadas: 20.613 / 200 = **104 páginas** (la 104 tendría 13 filas; no se descargó).
- Cada página de lista pesó unos 270 KB.

El ATC de cada medicamento comercializado exigiría una llamada de detalle adicional (hasta unas 16.000). En la muestra, el detalle de un medicamento tardó unos 200 ms. En serie, ese bloque se mide en horas, no en una petición de usuario. La sincronización tiene que ser un trabajo con cursor, pausa y reanudación. El catálogo que abre un cliente lee solo la base propia.

---

## 5. Número de medicamentos y presentaciones

Consultas del 25 de noviembre de 2026. `totalFilas` coincidió al pedir otra página de los mismos filtros.

### Medicamentos

| Filtro | `totalFilas` |
|---|---:|
| `autorizados=1` | 20.543 |
| `receta=0&autorizados=1` | 1.295 |
| `receta=1&autorizados=1` | 19.248 |
| `receta=0&comerc=1&autorizados=1` | 1.067 |
| `receta=1&comerc=1&autorizados=1` | 15.072 |
| `comerc=1` | 16.142 |
| `comerc=0&autorizados=1` | 4.404 |
| `autorizados=0` | 5.008 |
| Sin filtros | 204, total no informado |

Cuadre comprobado con esas cifras:

- 1.295 + 19.248 = 20.543. Los autorizados quedan partidos por `receta`.
- 1.067 + 15.072 = 16.139 autorizados y comercializados.
- 16.139 + 4.404 = 20.543. Los autorizados quedan partidos por comercialización.

### Aclaración A.1 — 16.142 frente a 16.139

Son medicamentos, no presentaciones. La diferencia son **3 medicamentos** que CIMA marca `comerc=1` y que no entran en `autorizados=1`.

Consulta de cierre, 25 de noviembre de 2026: `GET medicamentos?comerc=1&autorizados=0` devolvió `totalFilas` **3** (página única). Los otros cortes cierran la suma:

| Filtro | `totalFilas` | Lectura |
|---|---:|---|
| `comerc=1&receta=0` | 1.068 | 1.067 autorizados sin receta + 1 no autorizado |
| `comerc=1&receta=1` | 15.074 | 15.072 autorizados con receta + 2 no autorizados |
| Suma | 16.142 | Igual a `comerc=1` |

Los tres registros, leídos en esa respuesta:

| `nregistro` | Nombre | `receta` | `cpresc` | Estado además de `aut` |
|---|---|---|---|---|
| 47622 | TUSELIN DESCONGESTIVO 2 mg/ml + 1 mg/ ml JARABE | false | Sin Receta | `susp` (suspendido) |
| 69333 | MENINGITEC SUSPENSION PARA INYECCION EN JERINGA PRECARGADA | true | Diagnóstico Hospitalario | `susp` (suspendido) |
| 05312001 | XYREM 500 MG/ML SOLUCION ORAL | true | Uso Hospitalario. Psicótropos | `rev` (revocado) |

Siguen llegando como comercializados en el booleano `comerc`, pero no están en el conjunto autorizado. Por eso 16.142 no es la suma de los autorizados comercializados.

El total de medicamentos sin ningún filtro no está comprobado, porque la API responde 204. Sumar 20.543 + 5.008 = 25.551 solo sería válido si `autorizados=0` y `autorizados=1` fueran una partición. No se ha podido contrastar con un listado sin filtro.

### Presentaciones

| Filtro | `totalFilas` o recuento | Qué es |
|---|---:|---|
| `presentaciones?comerc=1` | 20.613 | Presentaciones comercializadas. Comprobado en `totalFilas` y al recorrer las 104 páginas (20.613 filas vistas) |
| `presentaciones` sin filtros | 204, total no informado | El total no comercializado no está comprobado |
| `presentaciones?comerc=1&receta=0` | 20.613 | El parámetro `receta` **no filtra** este endpoint: misma cifra y la misma mezcla en la página 1 que sin el parámetro |
| `presentaciones?comerc=1&receta=1` | 20.613 | Igual que la fila anterior |

Recuento propio del campo `receta` de cada presentación comercializada (104 páginas, 20.613 filas, sin extrapolar):

| Campo `receta` de la presentación | Filas |
|---|---:|
| false (sin receta) | 1.395 |
| true (con receta) | 19.218 |
| Suma | 20.613 |

**1.395 son presentaciones comerciales sin receta. No son medicamentos.** Los medicamentos comercializados sin receta son 1.068 (1.067 autorizados + TUSELIN, suspendido). Hay más presentaciones que medicamentos porque un mismo `nregistro` puede tener varios códigos nacionales.

20.613 presentaciones comercializadas frente a 16.142 medicamentos comercializados confirma el mismo hecho en el agregado. El ejemplo A.A.S. 500 mg tenía una sola presentación en su ficha; el agregado demuestra que el caso general no es 1:1.

---

## 6. Cobertura de imágenes

Las fotos llegan en `fotos[]` con `tipo` (`materialas` = acondicionamiento, `formafarmac` = forma farmacéutica), `url` y `fecha`.

URL real de ejemplo:

`https://cima.aemps.es/cima/fotos/thumbnails/materialas/42956/42956_materialas.jpg`

GET de esa URL: **HTTP 200**, `image/jpeg`, **2.458 bytes**. Es un thumbnail, no una foto de estudio. La ruta contiene `/thumbnails/` y el nombre usa el `nregistro`, no el CN. Varias presentaciones del mismo medicamento comparten la misma foto.

No se ha hecho un censo. Páginas concretas:

| Consulta | Página | Filas de la página | Con al menos una foto | Con ficha técnica (tipo 1) | Con prospecto (tipo 2) |
|---|---:|---:|---:|---:|---:|
| Sin receta, comercializados, autorizados | 1 | 200 | 200 | 199 | 199 |
| Sin receta, comercializados, autorizados | 2 | 200 | 190 | 200 | 199 |
| Sin receta, comercializados, autorizados | 6 (última) | 67 | **0** | 6 | 40 |
| Presentaciones comercializadas | 1 | 200 | 45 | 200 | 200 |
| Presentaciones comercializadas | 50 | 200 | 70 | 194 | 200 |
| Presentaciones comercializadas | 103 | 200 | 66 | 194 | 197 |

Lectura de la muestra, sin extrapolar:

- En medicamentos, las primeras páginas van casi completas y la última página de sin receta comercializados va a cero. La cobertura depende del tramo del listado.
- En presentaciones, tres páginas alejadas entre sí (1, 50 y 103) tuvieron foto en 45, 70 y 66 de cada 200. En esas mismas páginas el prospecto y la ficha técnica iban mucho más completos.
- 390 fotos sobre 467 medicamentos de las páginas 1, 2 y 6, o 181 sobre 600 presentaciones de las páginas 1, 50 y 103, son recuentos de muestra. No son el porcentaje del fichero.

Prospectos y fichas técnicas vienen como URL PDF (`docs[].tipo` 1 ficha, 2 prospecto) y, en medicamentos, a menudo con `urlHtml`. En el detalle de la presentación de ejemplo, `secc` venía a false y `urlHtml` a null: el HTML segmentado no está en todas las respuestas de presentación aunque el PDF exista.

El maestro actual no tiene dónde guardar estas URL. Las ilustraciones de `/images/catalog-proposal/` son dibujos genéricos de formato (tubo, spray, comprimido no identificado) y siguen siendo válidas para `FF-GEN`. No sustituyen la foto del envase ni deben mezclarse con ella.

---

## 7. Arquitectura propuesta

Un solo identificador interno por presentación comercial. El medicamento AEMPS es el padre, cuando existe. `FF-GEN` sigue siendo el catálogo de tipos genéricos. No se crea un segundo maestro de tipos ni se clona `pharmacy_products`.

```text
ff_master_catalog_products          tipos genéricos FF-GEN (se conserva)
        │
        │  pharmacy_products.master_catalog_id   (modo generic, ya existe)
        ▼
pharmacy_products                   surtido, precio, stock, destacado
        │
        │  pharmacy_products.catalog_presentation_id   (nuevo, nullable)
        ▼
ff_catalog_presentations            identidad comercial única
        │
        ├── ff_catalog_identifiers  CN, EAN, SKU proveedor, SKU programa de gestión
        ├── ff_catalog_source_facts hechos por fuente, con prioridad
        └── ff_catalog_medicines    padre AEMPS (nregistro), 1—N presentaciones
                └── identificador aemps_nregistro
```

### 7.1 Grano

| Objeto | Identidad | Ejemplo |
|---|---|---|
| Medicamento | `nregistro` AEMPS, texto | `42956` |
| Presentación | UUID interno FarmaFácil | el id que enlaza la farmacia |
| Código Nacional | identificador externo de la presentación | `700693` |
| EAN/GTIN | identificador externo, solo si una fuente lo trae | nunca derivado del CN |
| Tipo genérico | `FF-GEN-###` | «Crema de manos» |

El CN no se guarda en la columna EAN. El `nregistro` no se guarda en `national_code`.

### 7.2 Clase regulatoria

Valores cerrados: `PARAPHARMACY`, `OTC`, `PRESCRIPTION`, `UNKNOWN`.

| Situación | Clase |
|---|---|
| CIMA devuelve el CN o el registro y `receta = false` | `OTC` |
| CIMA devuelve el CN o el registro y `receta = true` | `PRESCRIPTION` |
| CIMA no devuelve el producto | `UNKNOWN` |
| Una fuente no farmacéutica, o una persona autorizada, clasifica parafarmacia y no hay coincidencia CIMA | `PARAPHARMACY` |

`UNKNOWN` no se promociona a `PARAPHARMACY` por ausencia. Si un Excel dice parafarmacia y el CN existe en CIMA con receta, gana CIMA y el producto queda en `PRESCRIPTION`, con un conflicto registrado.

`cpresc`, triángulo negro, conducción, psicótropo, estupefaciente, uso hospitalario, biosimilar y genérico se guardan como atributos. No amplían el enumerado.

`public_commerce_allowed` nace en false. Una restricción de base impide ponerlo a true si la clase no es `PARAPHARMACY`. Una presentación enlazada a un medicamento CIMA no puede pasar a `PARAPHARMACY`.

### 7.3 Fuentes, prioridad y conflictos

Tabla de fuentes con código estable: `cima`, `excel_ff`, `pms_export`, `laboratory`, `wholesaler`, `manual`, y más adelante `medipim`, `pharmadb`, `bot_plus`, `aecoc`, `fedefarma`. Cada fuente tiene prioridad, ámbito de licencia y si puede pisar la clase regulatoria.

Regla de partida, pendiente de aprobación:

1. La clase regulatoria la dicta CIMA cuando hay coincidencia por CN o por registro.
2. Un valor validado a mano gana en nombre comercial, marca y categoría de parafarmacia.
3. El EAN solo se acepta si la fuente lo trae como EAN. Un CN de 6–7 dígitos no rellena el EAN.
4. Dos fuentes en desacuerdo sobre un campo abren fila en `ff_catalog_conflicts` (`open`). El maestro conserva el valor de la fuente prioritaria y la otra versión queda visible para revisión.
5. La coincidencia automática exige identificador (CN, EAN o registro). El nombre parecido solo propone un duplicado potencial; no fusiona.

Hechos append-only por fuente (`field`, valor, hash, `observed_at`). Reimportar el mismo payload no crea otra versión.

### 7.4 Separación del surtido

`pharmacy_products` conserva `price`, `stock`, `min_stock`, `is_featured`, `availability_status` y el modo de catálogo. El maestro no tiene PVP ni existencias.

Enlazar una presentación al surtido de una farmacia no la publica. Hace falta, además, `public_commerce_allowed` y la clase `PARAPHARMACY`.

El modo `generic` sigue proyectando los 100 tipos. Esos tipos no se convierten en medicamentos.

### 7.5 Imágenes y licencia

Cada foto es una fila: origen, tipo, URL remota, fecha de actualización que vino en el JSON, hash si algún día se copia, y `license_status`. El estado inicial de las imágenes CIMA es `reference_only`: se puede registrar la URL para uso interno, y no se copia al storage ni se muestra en kiosko o QR.

La ilustración SVG actual sigue cubriendo los tipos genéricos y la parafarmacia sin foto.

---

## 8. Reutilización de componentes existentes

Se amplía lo que ya hay. No se añade una ruta paralela de «maestro CIMA».

| Pieza actual | Uso en el diseño |
|---|---|
| `/catalogo` y `MasterCatalogPanel` | Misma cabecera, mismas tarjetas y badges. Encima del listado `FF-GEN`, los contadores y el estado de sincronización |
| `/catalogo/taxonomia` y `TaxonomyAdminPanel` | Sigue siendo la taxonomía de parafarmacia. Los medicamentos no se fuerzan en las 26 categorías comerciales |
| `PageHeader`, `Card`, `Badge`, `Button`, `Dialog`, `Select` | Sin kit visual nuevo |
| Importador Excel y jobs 090 | Al resolver un CN contra el maestro, la fila de farmacia guarda `catalog_presentation_id`. Precio y stock siguen escribiéndose solo en `pharmacy_products` |
| `looksLikeNationalCode` / `looksLikeEan13` | Se mantienen. El maestro reutiliza la misma regla y no inventa EAN |
| Kiosko y catálogo QR | Añaden el filtro de `public_commerce_allowed`. El resto del aislamiento por `pharmacy_id` y `catalog_mode` se queda |
| Permisos 074 | Sin cambios de matriz. La sincronización CIMA y la validación manual usan `platform.pharmacies.write`, que ya escribe el maestro |
| Ilustraciones `product-illustration.ts` | Siguen para tipos sin foto de envase |

Contadores que caben en el panel actual, leídos de las tablas nuevas:

- Presentaciones totales.
- Parafarmacia, OTC, prescripción, pendientes (`UNKNOWN` y conflictos abiertos).
- Sin imagen de envase.
- Duplicados potenciales abiertos.
- Fuentes registradas.
- Últimas importaciones (jobs ya modelados).
- Estado del último trabajo CIMA, error y botón de sincronización manual que encola un job. El botón no llama a CIMA por cada fila pintada.

La navegación ya tiene «Catálogo» → `/catalogo` y «Taxonomía» → `/catalogo/taxonomia`.

---

## 9. Migraciones que serían necesarias

Ninguna de estas migraciones forma parte de esta fase. Números libres a partir de 107. Aplicación futura solo en una base aislada, con autorización aparte.

| Número propuesto | Contenido |
|---|---|
| 107 | `ff_catalog_medicines`, `ff_catalog_presentations`, `ff_catalog_identifiers`, `ff_catalog_sources`, `ff_catalog_source_facts`, `ff_catalog_conflicts`. Checks de clase y de `public_commerce_allowed`. Unicidad de CN y de `nregistro` activos |
| 108 | `pharmacy_products.catalog_presentation_id` nullable, sin backfill masivo. Índice por farmacia. El precio y el stock no se mueven |
| 109 | `ff_cima_sync_runs` y `ff_cima_change_log`, con cursor y unicidad para idempotencia. Bloqueo lógico de una sola ejecución `running` |
| 110 | RLS y ajuste de las funciones de kiosko/QR (055 y búsqueda 043) para excluir presentaciones con comercio público desactivado. Grants sin DELETE de negocio |

RLS de partida:

- Escritura del maestro y de los trabajos CIMA: `platform.pharmacies.write`.
- Lectura de una presentación por una farmacia: solo si está enlazada a un `pharmacy_products` de esa farmacia, o si el usuario tiene permiso de plataforma.
- El rol `anon` y las RPC públicas no ven medicamentos ni `UNKNOWN`.
- `catalog.manage` y `catalog.stock.update` no cambian. El trigger de 074 sigue impidiendo que el farmacéutico edite el precio.

No se modifica la matriz de `PHARMACY_OWNER`, `PHARMACY_ADMIN`, `PHARMACIST` ni `STAFF`.

---

## 10. Impacto sobre las funcionalidades actuales

| Superficie | Efecto si se implementa el diseño |
|---|---|
| Modo `generic` y los 100 `FF-GEN` | Se mantienen. La sincronización CIMA no adjunta medicamentos a las farmacias |
| Modo `own` e importación | El import sigue creando filas de farmacia. Si el CN existe en el maestro, se enlaza. Si no existe, la fila queda `UNKNOWN` y fuera del público |
| Kiosko y QR | Dejan de poder listar, añadir al carrito o reservar una presentación de medicamento, aunque alguien la haya importado |
| Pedidos ya creados | No se reescriben. El guardia actúa en alta y en lectura de catálogo |
| Precios y stock | Siguen en la fila de la farmacia. CIMA no trae PVP |
| Taxonomía de 26 categorías | Sigue para parafarmacia. Un medicamento no se publica colocándolo en «Salud digestiva» |
| Permisos | Iguales |
| Promociones de producto | El módulo aún no existe. Cuando exista, la misma bandera de comercio público lo excluye |
| Rendimiento del catálogo abierto por un cliente | Ninguna llamada a CIMA en esa petición |

Riesgo de regresión principal: las RPC públicas de 055 filtran por `is_active`, `catalog_mode` y origen, y hoy una fila importada activa es visible. El guardia de medicamentos tiene que vivir en esa SQL, no solo en el componente React. Si solo se filtrara en pantalla, un cliente de la API seguiría leyendo el medicamento.

---

## 11. Conflictos con otras ramas

| Rama o árbol | Relación con esta línea | Riesgo |
|---|---|---|
| `integration/farmafacil-staging-2026-11-24` | Es la base, en `c6b76fd`. La otra sesión sigue commiteando en ella | Los commits posteriores no están en esta rama. Integrar exigirá un merge autorizado |
| `feat/catalog-taxonomy-import-b` | Antepasado de la base. Su código ya está aquí | Si su worktree `.worktrees/catalog-fase-b` sigue editando importación, taxonomía o el SQL 089, chocará con 107+ en `pharmacy_products` y en el importador |
| `feature/catalogo-maestro-sa-move` (`0e41782`, 29 oct 2026) | No es antepasado. El traslado de Tarifas a `/catalogo` ya está resuelto en esta base por otro camino | Mergear ese commit encima de la base actual repetiría el move de `master-catalog-panel.tsx` y de `lib/navigation.ts` |
| Directorio original `/Users/pilar/Desktop/Proyectos/FarmaFacil-App` | Sigue en `main` local (`d07cc1b`), con cambios sin commit | `lib/pharmacies/product-import.ts` y `lib/catalog/category-icons.ts` no son idénticos a los de esta rama. `product-illustration.ts` sí coincide. No se han copiado, mezclado ni guardado en stash |
| `integration/farmafacil-release` y el staging de Vercel | Línea que la otra sesión despliega y prueba | Esta fase no despliega y no aplica 089/090 ni 107 |
| Números 089 y 090 duplicados | Catálogo frente a launch seats y email | Un `db push` futuro puede ordenar mal dos archivos con el mismo prefijo. El SQL de CIMA no debe usar esos números |

---

## 12. Estrategia futura de integración

El catálogo que ve una farmacia o un cliente lee Postgres. CIMA se consulta solo desde el trabajo de sincronización.

### 12.1 Carga inicial

1. Recorrer `presentaciones?comerc=1` (104 páginas) y crear o actualizar presentación por CN.
2. Recorrer `medicamentos?comerc=1` (81 páginas) y crear el medicamento por `nregistro`, enlazando las presentaciones que ya traigan ese registro.
3. Guardar `receta`, `cpresc`, `comerc`, laboratorio titular, documentos y URL de fotos como hechos de la fuente `cima`.
4. Clasificar `OTC` o `PRESCRIPTION`. Dejar `public_commerce_allowed` en false.
5. El ATC y el detalle completo se rellenan en un segundo paso, con cursor por `nregistro`, reanudable. No bloquean la identidad CN/`nregistro`.
6. No descargar los JPEG ni los PDF en la carga inicial.

Cada página avanzada confirma el cursor (`recurso`, `pagina`, `totalFilas`). Repetir la carga es un upsert. La clave natural es (`cima`, `cn`) o (`cima`, `nregistro`), más el hash del fragmento relevante.

### 12.2 Incremental diario

`registroCambios?fecha={ayer}`. Colapsar por `nregistro` antes de volver a pedir fichas. Tratar `cambio`:

| Valor | Acción |
|---|---|
| `estado` | Actualizar autorización. Una baja o revocación no borra la fila; marca la presentación y obliga revisión |
| `comerc` | Actualizar comercialización de medicamento y, si hace falta, de sus presentaciones |
| `prosp`, `ft` | Actualizar URL y fecha del documento |
| `psum` | Refrescar `psuministro` de esos CN |
| `notasSeguridad` | `GET notas?nregistro=` |
| `matinf` | Registrar el hecho. No volver a bajar la ficha completa si no hay otro cambio en la misma fila |
| `otros` | Marcar revisión y refrescar la ficha |

El 24/11/2026 el listado tenía 2.156 filas y la primera página era casi toda `matinf`. Sin este colapso, el incremental diario repetiría miles de fichas inútiles. El 25/11/2026, a la hora de la prueba, el mismo método devolvió 7 filas: el volumen depende del día.

### 12.3 Reconciliación periódica

Una vez por semana, o tras un corte, comparar el conjunto de CN comercializados de CIMA con el conjunto local marcado `source=cima` y `comerc=true`.

- CN nuevo: alta.
- CN que ya no viene como comercializado: no se borra. Pasa a no comercializado y a revisión. Las filas de farmacia enlazadas se quedan; el público sigue cerrado.
- Recuento local distinto de `totalFilas`: el job queda en `attention` y no marca la reconciliación como cerrada.

`psuministro` se refresca en el mismo ciclo (932 filas declaradas, 5 páginas de 200). Es un estado de presentación, visible en el interno de la farmacia, no una invitación a comprar.

### 12.4 Idempotencia, concurrencia, reintentos y recuperación

- Una sola ejecución en `running`, mediante índice único parcial en `ff_cima_sync_runs`.
- El cursor vive en la fila del job. Si el proceso muere, el siguiente retoma la página siguiente a la última confirmada.
- Reintento con pausa creciente ante 204 inesperado, timeout o 5xx. Un 204 en la página siguiente al último total conocido es fin de listado, no reintento infinito.
- Cada cambio aplicado se inserta en `ff_cima_change_log` con unicidad `(nregistro, fecha, tipo_cambio, cambio)`. Repetir el día no duplica el efecto.
- El job no abre transacción única de 100 páginas. Cada página confirma su upsert y su cursor.
- La sincronización manual del SuperAdmin crea el mismo tipo de job. Si ya hay uno `running`, el botón informa y no lanza otro.

### 12.5 Dónde ejecutarlo

En el repositorio no hay `supabase/functions` ni `vercel.json` con cron. Sí hay `supabase/config.toml` con el soporte de Edge Functions sin funciones creadas.

Opción recomendada cuando se autorice la implementación:

1. Edge Function de Supabase, invocada con el service role, que solo escribe el maestro.
2. Programación con el cron de Supabase (o `pg_cron` + `pg_net` si el proyecto ya lo tiene habilitado), una vez al día, más la reconciliación semanal.
3. El botón manual llama a la misma función.

No usar una ruta de Next en el despliegue de staging ni un cron de Vercel del proyecto que está probando la otra sesión. No consultar CIMA desde el render de `/catalogo`, del kiosko ni del QR.

La primera ejecución real va a una base aislada. Staging `dazfdcjscnpfvhcyjddt` y producción quedan fuera hasta una autorización específica.

---

## 13. Riesgos técnicos y legales

### Técnicos

- El PDF v1.23 se queda corto: `cambio` frente a `cambios`, fotos y ATC solo en detalle, 204 en vez de error, registros alfanuméricos, epoch negativo.
- La cobertura de fotos no es uniforme. Mostrar «sin imagen» será el caso normal en una parte del fichero.
- Un día de `matinf` puede superar las 2.000 filas. El diseño lo absorbe solo si no se trata cada fila como una descarga de ficha.
- Dos migraciones con el mismo número 089 y 090 ya están en el árbol. Añadir CIMA con otro 089 rompería el orden.
- `pharmacy_products` mezcla identidad y PVP. Copiar medicamentos ahí para «tenerlos en el maestro» los acercaría al kiosko en cuanto `is_active` sea true.
- Emparejar por nombre generaría fusiones falsas entre genéricos del mismo principio.

### Legales y de seguridad

El aviso legal de la AEMPS en `https://www.aemps.gob.es/informa/aviso-legal/` (leído el 25 de noviembre de 2026) dice que los contenidos, el diseño, los logos y los signos distintivos pertenecen a la AEMPS y están protegidos por propiedad intelectual e industrial, y autoriza la reproducción total o parcial **citando el origen** y **la fecha de la última actualización** de los documentos reutilizados. También advierte de que la información tiene carácter orientativo y de que no garantiza actualización permanente ni ausencia de errores.

Ese texto es el aviso de la web institucional. No es una licencia de explotación comercial ilimitada de las fotografías de envase ni de los PDF de ficha técnica y prospecto dentro de un catálogo de venta. Esta fase no interpreta que el HTTP 200 de la API conceda ese derecho.

Consecuencias de diseño, hasta dictamen jurídico:

- Los medicamentos no entran en el catálogo público, ni en el carrito, ni en el pago, ni en promociones, ni en reservas.
- La información CIMA queda para usos internos autorizados (SuperAdmin y personal de la farmacia sobre el surtido de su farmacia).
- Las imágenes se registran como referencia. No se copian al storage y no se pintan en kiosko ni en QR.
- Si en el futuro se mostrara un dato CIMA, la pantalla tendría que poder citar origen AEMPS/CIMA y la fecha de actualización guardada.
- El aislamiento entre farmacias se mantiene: una farmacia no lista el maestro global ni el surtido de otra.

Controles en los tres sitios: check de tabla, RLS y RPC públicas, y acciones de servidor del carrito. El filtro de interfaz no basta.

---

## 14. Costes estimados de infraestructura

No hay tarifa en las respuestas de CIMA. El acceso de lectura probado no pidió clave.

Volumen observado, suficiente para el proyecto Supabase ya existente:

| Pieza | Orden de magnitud comprobado o calculado desde lo comprobado |
|---|---|
| Listas de medicamentos y presentaciones comercializados | 81 + 104 páginas, cerca de 270 KB cada una. Unas decenas de MB por carga completa de listas |
| Filas de maestro | Del orden de 16.000 medicamentos comercializados y 21.000 presentaciones comercializadas, más identificadores. Irrelevante para Postgres |
| Incremental | 7 filas el día de la prueba; 2.156 el día anterior. Una función programada al día cubre ese rango |
| Fotos si algún día se copiaran los thumbnails | El JPEG de muestra pesa 2,5 KB. Hace falta el dictamen antes de estimar una factura de storage, y esta fase no recomienda copiarlos |
| Servicio nuevo de pago | No hace falta para la fase de sincronización interna |

El coste que de verdad condiciona el proyecto es jurídico (qué se puede mostrar y vender) y operativo (revisión de conflictos y de `UNKNOWN`), no un servidor adicional.

La base de la primera carga tiene que ser una instancia aislada. Eso puede ser el Supabase local cuando Docker esté disponible, o un proyecto desechable. No se carga esta sincronización en la base de staging ni en la de producción.

---

## 15. Plan de implementación por fases

Cada fase espera autorización propia. Ninguna se ejecuta con este diagnóstico.

| Fase | Entrega | Fuera de la fase |
|---|---|---|
| B. Aislamiento de datos | Proyecto o instancia vacía. Aplicar ahí, y solo ahí, 089/090 de catálogo si siguen haciendo falta, y luego 107–110 | Staging, producción, Vercel |
| C. Identidad y clasificación | Tablas, checks, tests de «CN no fabrica EAN», «ausente de CIMA = UNKNOWN», «receta true = PRESCRIPTION» | Pantallas nuevas |
| D. Carga CIMA de listas | Job reanudable de presentaciones y medicamentos comercializados. Registro de ejecuciones | Descarga de fotos y de PDF. ATC masivo |
| E. Enlace con el importador | Si el CN importado existe, enlazar `catalog_presentation_id`. Precio y stock solo en la farmacia | Publicar medicamentos |
| F. SuperAdmin | Contadores, fuentes, historial, estado CIMA, errores, cola de validación y botón de sync en `/catalogo` | Ruta duplicada |
| G. Guardia de comercio | RLS, RPC de kiosko/QR y acciones de carrito. Prueba de que un medicamento importado no se lista ni se pide | Cambiar permisos de roles |
| H. Incremental y reconciliación | Cron diario y reconciliación semanal, en la instancia aislada | Activar el cron en staging |
| I. Dictamen y, solo si se aprueba, superficie pública de algún subconjunto | Decisión jurídica sobre OTC, imágenes y documentos | Asumir que el acceso público de la API ya vale como licencia |

El ATC, las notas de seguridad y los problemas de suministro se muestran en el interno de SuperAdmin a partir de la fase D/H. No son requisito para impedir la venta: la clase `OTC`/`PRESCRIPTION` ya cierra el comercio.

---

## 16. Plan de pruebas y criterios de aceptación

Pruebas automáticas, sin red, sobre fixtures grabados de las respuestas de esta fase (el medicamento `42956`, la presentación `700693`, una página de `registroCambios` con `matinf`):

| Criterio | Aceptación |
|---|---|
| CN y registro | `700693` y `42956` quedan en filas distintas, enlazadas. Ninguno se escribe en EAN |
| EAN inventado | No existe función que fabrique `847000…` ni ningún otro EAN a partir del CN |
| Clase | `receta false` → `OTC`. `receta true` → `PRESCRIPTION`. CN desconocido → `UNKNOWN`. Nunca `PARAPHARMACY` por silencio de CIMA |
| Conflicto | Excel «parafarmacia» + CN con receta en CIMA → `PRESCRIPTION` y conflicto abierto |
| Comercio | `public_commerce_allowed` false para OTC, prescripción y desconocido. El check impide el true |
| Público | La RPC de catálogo público y la de kiosko no devuelven esas presentaciones. El alta de pedido las rechaza |
| Aislamiento | La farmacia A no lee presentaciones enlazadas solo a la farmacia B |
| Roles | Un fixture de `PHARMACIST` sigue sin poder cambiar el precio. `STAFF` sigue en solo lectura. La matriz 074 no cambia de claves |
| Idempotencia | Procesar dos veces la misma página y el mismo `registroCambios` deja un solo hecho y un solo log |
| Cursor | Un job interrumpido en la página 40 continúa en la 41 y no reescribe las anteriores como altas nuevas |
| Concurrencia | Un segundo job sale rechazado mientras el primero está `running` |
| `matinf` | Un cambio cuyo único valor es `matinf` no dispara una descarga de ficha |
| UI | `/catalogo` muestra los contadores con los componentes actuales. No aparece una ruta nueva de maestro |
| Maestro genérico | Siguen existiendo 100 `FF-GEN` y el modo `generic` proyecta tipos, no medicamentos |
| Precio | Ninguna columna de PVP o stock en las tablas del maestro |

Criterio de la propia prueba de API, ya cumplido en esta fase para el diagnóstico: cada total del apartado 5 cita el filtro y separa lo comprobado de la muestra de imágenes.

Antes de cualquier cron en un entorno compartido: repetir la carga en la instancia aislada, comprobar el cuadre 16.142 / 20.613 del día en que se ejecute (los totales se mueven) y revisar que el kiosko de una farmacia de prueba con un CN importado no ofrece el medicamento.

---

## 17. Decisiones pendientes de aprobación

1. Confirmar que el maestro comercial nuevo es la presentación (`ff_catalog_presentations`) y que `FF-GEN` se conserva como catálogo de tipos. Es la forma de no crear un segundo maestro de tipos y de no meter 20.000 medicamentos en la tabla de los 100 genéricos.
2. Confirmar la prioridad de fuentes del apartado 7.3, en particular «CIMA gana siempre la clase regulatoria».
3. Confirmar que OTC y prescripción quedan ambos fuera del comercio hasta dictamen, no solo la prescripción.
4. Encargar la revisión jurídica del aviso de la AEMPS y del uso de thumbnails, fichas técnicas y prospectos antes de cualquier copia o pantalla pública.
5. Elegir la instancia aislada de la fase B (Supabase local o proyecto desechable) y prohibir explícitamente staging y producción en esa fase.
6. Aprobar los números de migración 107–110 y el arreglo, en un cambio aparte, de la colisión de nombres 089/090.
7. Aprobar que el incremental ignore la refetch de ficha cuando el único `cambio` sea `matinf`.
8. Decidir si el ATC masivo entra en la primera carga o en un enriquecimiento posterior. El diagnóstico recomienda dejarlo para después de la identidad.
9. No fusionar `feature/catalogo-maestro-cima` ni desplegar hasta una autorización distinta de este diagnóstico.

---

## Apéndice — Consultas realizadas

Solo GET. No se han guardado volcados masivos en el repositorio.

```text
GET /cima/rest/medicamentos?receta=0&comerc=1&autorizados=1
GET /cima/rest/medicamentos?receta=0&comerc=1&autorizados=1&pagina=2
GET /cima/rest/medicamentos?receta=0&comerc=1&autorizados=1&pagina=6
GET /cima/rest/medicamentos?receta=0&comerc=1&autorizados=1&pagina=99999
GET /cima/rest/medicamentos?receta=1&comerc=1&autorizados=1
GET /cima/rest/medicamentos?receta=0&autorizados=1
GET /cima/rest/medicamentos?receta=1&autorizados=1
GET /cima/rest/medicamentos?autorizados=1
GET /cima/rest/medicamentos?autorizados=0
GET /cima/rest/medicamentos?comerc=1
GET /cima/rest/medicamentos?comerc=0&autorizados=1
GET /cima/rest/medicamentos
GET /cima/rest/medicamento?nregistro=42956
GET /cima/rest/medicamento?cn=700693
GET /cima/rest/presentaciones?comerc=1
GET /cima/rest/presentaciones?comerc=1&pagina=50
GET /cima/rest/presentaciones?comerc=1&pagina=103
GET /cima/rest/presentaciones?comerc=1&pagina=1..104  (recuento A.1 del campo receta; no se guardó el JSON)
GET /cima/rest/presentaciones?comerc=1&receta=0     (el parámetro no filtra; totalFilas 20613)
GET /cima/rest/presentaciones?comerc=1&receta=1     (el parámetro no filtra; totalFilas 20613)
GET /cima/rest/presentaciones
GET /cima/rest/medicamentos?comerc=1&autorizados=0
GET /cima/rest/medicamentos?comerc=1&receta=0
GET /cima/rest/medicamentos?comerc=1&receta=1
GET /cima/rest/presentacion/700693
GET /cima/rest/presentacion/000000
GET /cima/rest/registroCambios?fecha=25/11/2026
GET /cima/rest/registroCambios?fecha=24/11/2026
GET /cima/rest/registroCambios?fecha=18/11/2026
GET /cima/rest/registroCambios?fecha=01/11/2026
GET /cima/rest/psuministro
GET /cima/rest/notas?nregistro=42956
GET /cima/rest/maestras?maestra=1&nombre=PARACETAMOL
GET /cima/rest/maestras?maestra=3
GET /cima/rest/maestras?maestra=4
GET /cima/rest/maestras?maestra=6&nombre=CINFA
GET /cima/rest/maestras?maestra=7&codigo=N02BE01
GET https://cima.aemps.es/cima/fotos/thumbnails/materialas/42956/42956_materialas.jpg
```

Texto jurídico leído en `https://www.aemps.gob.es/informa/aviso-legal/`.
