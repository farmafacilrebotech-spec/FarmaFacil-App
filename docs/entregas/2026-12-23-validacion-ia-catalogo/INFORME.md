# Fase 5 — Validación real de la IA del catálogo maestro

Fecha: 23/12/2026
Entorno: STAGING `https://farmafacil-staging.vercel.app`
Despliegue vivo: `dpl_9UhQrrs4fk5MnxSoaf2zkdoXc3UA`
Producción: no modificada.

La prueba real de IA se hizo solo con un catálogo ficticio de 10 productos. El coste real fue **0,001390 €**, por debajo del tope autorizado de 0,10 €.

## 1. Despliegue y variables

El alias `https://farmafacil-staging.vercel.app` apunta a `dpl_9UhQrrs4fk5MnxSoaf2zkdoXc3UA`, en estado READY.

En el proyecto Vercel `farmafacil-staging` están presentes las cuatro variables, sin leer ni registrar la clave:

| Variable | Estado |
|---|---|
| `OPENAI_CATALOG_API_KEY` | presente, tipo secreto |
| `OPENAI_CATALOG_MODEL` | presente |
| `OPENAI_CATALOG_ENABLED` | presente, tipo secreto |
| `OPENAI_CATALOG_MAX_BUDGET_EUR` | presente, tipo secreto |

El asistente de importación muestra: «IA del Maestro configurada con presupuesto máximo de 2 €». Esa frase solo aparece cuando hay clave, `ENABLED=1` y presupuesto informado no superior a 2 €. El libro de consumo registró el modelo `gpt-6-luna`. `OPENAI_API_KEY` de farmacias no aparece en este proyecto.

## 2. Conservación de bloques previos

| Bloque | Comprobación |
|---|---|
| B45 | Pruebas de aislamiento y desplegable «Asignar a»: 5/5. Pedidos SuperAdmin en solo lectura. |
| P05 | Prueba: STAFF conserva `orders.manage` y no abre catálogo ni usuarios. |
| Cartera | 25 farmacias de cartera. |
| Maestro | 46.771 referencias, todas `internal`. 0 publicadas. 0 productos ficticios incorporados. |
| Importador Fase 5 | Asistente, revisión independiente y enriquecimiento de campos incompletos. |
| Buscador | Catálogo público `/e/2mo6cq0yjss6ratr/catalogo`. |
| Kiosko de laboratorio | Inventario: 1 dispositivo de laboratorio. |

Sweet y Olyvia `73f95830-f772-4fa4-a40b-6f1cde0cb907`: 17 filas `approved`, importación `analyzed`, sin confirmar. Hefame `3e570586-155c-41f5-977c-8fea7126cb02`: `analyzed`. `pharmacy_products`: 4233. Autorizaciones de reutilización: 0.

## 3. Conexión real con OpenAI

Las 10 llamadas usaron Responses API (`/v1/responses`), `store: false`, modelo `gpt-6-luna`. Las 10 respondieron y se registraron en `ff_catalog_doc_ai_ledger`.

La clave no se extrajo de Vercel. No se hizo una llamada extra a otro modelo, para no gastar de más. El bloqueo de la clave restringida a un único modelo queda comprobado de forma parcial: la clave pudo usar `gpt-6-luna` por Responses API.

## 4. Control de presupuesto

Antes de las llamadas se añadió el control de gasto acumulado: si el gasto ya registrado más la estimación supera el presupuesto de entorno o el tope de la prueba, la llamada se bloquea. La prueba unitaria de ese corte pasó.

Antes de la prueba, el libro estaba a 0 €. El tope de esta importación fue 0,10 €. El gasto final fue 0,001390 €.

## 5. Catálogo ficticio

Archivos: `catalogo-ficticio-ia-10.csv`, `catalogo-ficticio-ia-10-convencional.csv` y `fotos-ficticio-ia-10.zip`.

Incluye descripciones con modo de empleo, categorías vacías, productos con y sin CN, variantes de 50 ml y 100 ml, fotos individuales y de grupo, y productos con información insuficiente.

Importaciones, sin confirmar y con derechos sin revisar:

- Convencional: `0e7dd1ab-4063-4a37-865a-1861b03faceb`
- IA: `f2e2ea60-7310-41fd-9127-828ca2a8cbcd`

Revisión IA: [https://farmafacil-staging.vercel.app/catalogo/revision/f2e2ea60-7310-41fd-9127-828ca2a8cbcd](https://farmafacil-staging.vercel.app/catalogo/revision/f2e2ea60-7310-41fd-9127-828ca2a8cbcd)

Revisión convencional: [https://farmafacil-staging.vercel.app/catalogo/revision/0e7dd1ab-4063-4a37-865a-1861b03faceb](https://farmafacil-staging.vercel.app/catalogo/revision/0e7dd1ab-4063-4a37-865a-1861b03faceb)

## 6. Comparación por producto

Nombres, marcas, laboratorios, formatos, PVPR, CN y EAN coinciden en ambos modos. La IA solo rellenó campos vacíos. No sobrescribió datos literales.

La ficha de revisión muestra el laboratorio de la importación cuando el producto no lo trae. En base de datos, el producto sin ficha y la colonia siguen sin laboratorio.

### 1. Crema hidratante ficticia 50 ml — CN 990001

| Campo | Convencional | IA |
|---|---|---|
| Nombre | Crema hidratante ficticia | igual |
| Marca / laboratorio | MarcaFicticia / Lab Ficticio | igual |
| Categoría / subcategoría | vacío | vacío |
| Descripción | Crema para el cuidado diario de la piel. Aplicar una capa fina sobre la piel limpia. | igual |
| Para qué sirve | el cuidado diario de la piel | igual |
| Modo de empleo | Aplicar una capa fina sobre la piel limpia. | igual |
| Ingredientes | vacío | vacío |
| Sinónimos / búsqueda | marca, nombre, formato y palabras del nombre | igual |
| Fotografía | 990001.png | igual |
| Pendiente | categoría, ingredientes | igual |

### 2. Crema hidratante ficticia 100 ml — CN 990002

Igual que la variante de 50 ml, con foto `990002.png` y formato 100 ml.

### 3. Gel de ducha ficticio 250 ml — sin CN

| Campo | Convencional | IA |
|---|---|---|
| Nombre | Gel de ducha ficticio | igual |
| Marca / laboratorio | MarcaFicticia / Lab Ficticio | igual |
| Categoría / subcategoría | Higiene personal / hidratacion-corporal | igual |
| Descripción | Gel de higiene corporal. Usar una pequena cantidad y aclarar con agua. | igual |
| Para qué sirve | vacío | Higiene corporal |
| Modo de empleo | Usar una pequena cantidad y aclarar con agua. | igual |
| Ingredientes | vacío | vacío |
| Fotografía | sin foto | igual |
| Pendiente | CN, ingredientes, foto | CN, ingredientes, foto |

### 4. Champu suave ficticio 200 ml — CN 990004, EAN 840000000004

| Campo | Convencional | IA |
|---|---|---|
| Nombre | Champu suave ficticio | igual |
| Marca / laboratorio | MarcaFicticia / Lab Ficticio | igual |
| Categoría / subcategoría | Cuidado capilar / champu | igual |
| Descripción | Champu de uso frecuente. Contiene avena ficticia y glicerina. Aplicar sobre el cabello mojado y aclarar. | igual |
| Para qué sirve | vacío | Uso frecuente |
| Modo de empleo | Aplicar sobre el cabello mojado y aclarar. | igual |
| Ingredientes | vacío | avena ficticia y glicerina |
| Fotografía | 990004.png | igual |
| Pendiente | ingredientes y para qué sirve | ninguno de esos dos |

### 5. Producto ficticio sin ficha — sin CN

| Campo | Convencional | IA |
|---|---|---|
| Nombre | Producto ficticio sin ficha | igual |
| Marca / laboratorio | vacíos en el dato extraído | vacíos en el dato extraído |
| Categoría / subcategoría | vacío | vacío |
| Descripción | vacío | vacío |
| Para qué sirve | vacío | vacío |
| Modo de empleo | vacío | vacío |
| Ingredientes | vacío | vacío |
| Sinónimos | palabras del nombre | igual |
| Fotografía | sin foto | igual |
| Pendiente | casi toda la ficha | casi toda la ficha |

### 6. Spray solar ficticio 150 ml — CN 990006

| Campo | Convencional | IA |
|---|---|---|
| Categoría / subcategoría | Protección solar / fotoproteccion | igual |
| Para qué sirve | proteccion solar | igual |
| Modo de empleo | Aplicar abundantemente 30 minutos antes de la exposicion. | igual |
| Ingredientes | vacío | vacío |
| Fotografía | sin foto individual; la foto de grupo no se asoció | igual |
| Pendiente | ingredientes y foto | igual |

### 7. Aftersun ficticio 200 ml — CN 990007

| Campo | Convencional | IA |
|---|---|---|
| Categoría / subcategoría | vacío | vacío |
| Para qué sirve | despues del sol | igual |
| Modo de empleo | Aplicar sobre la piel y masajear. | igual |
| Ingredientes | vacío | vacío |
| Fotografía | sin foto; la foto de grupo no se asoció | igual |
| Pendiente | categoría, ingredientes, foto | igual |

### 8. Pasta dentifrica ficticia 75 ml — CN 990008

| Campo | Convencional | IA |
|---|---|---|
| Categoría / subcategoría | Salud bucodental / pasta-dental | igual |
| Para qué sirve | higiene bucal | igual |
| Modo de empleo | vacío | Cepillar dos veces al dia. |
| Ingredientes | vacío | vacío |
| Fotografía | 990008.png | igual |
| Pendiente | modo de empleo e ingredientes | ingredientes |

### 9. Colonia ficticia 50 ml — sin CN

| Campo | Convencional | IA |
|---|---|---|
| Marca | MarcaFicticia | igual |
| Laboratorio | vacío en el dato extraído | vacío en el dato extraído |
| Categoría / descripción / uso / ingredientes | vacíos | vacíos |
| Fotografía | sin foto | igual |
| Pendiente | laboratorio, CN, descripción, uso, categoría, foto | igual |

### 10. Serum facial ficticio 30 ml — CN 990010

| Campo | Convencional | IA |
|---|---|---|
| Categoría / subcategoría | Dermocosmética / hidratacion-facial | igual |
| Para qué sirve | vacío | vacío |
| Modo de empleo | Aplicar 2 o 3 gotas sobre el rostro limpio. | igual |
| Ingredientes | vacío | acido hialuronico ficticio |
| Fotografía | 990010.png | igual |
| Pendiente | para qué sirve | para qué sirve |

Fotos: 5 individuales asociadas por CN en ambos modos. `grupo-solar.png` y sus dos recortes quedaron sin asignar, porque el nombre no contiene CN ni EAN.

## 7. No invención

- No se inventó ningún CN ni EAN. Los productos 3, 5 y 9 siguen sin CN.
- El producto sin ficha no recibió descripción, uso, ingredientes, marca ni categoría.
- La colonia no recibió descripción, laboratorio ni uso.
- Los ingredientes añadidos por IA salen del texto: «Contiene avena ficticia y glicerina» y «Contiene acido hialuronico ficticio».
- El modo de empleo de la pasta sale de «Cepillar dos veces al dia.»
- «Higiene corporal» y «Uso frecuente» salen de las descripciones documentadas.
- No aparecieron indicaciones, tratamientos, posologías ni propiedades sanitarias nuevas.

## 8. Consumo y estimación

| Concepto | Valor |
|---|---|
| Llamadas | 10 |
| Modelo | gpt-6-luna |
| Tokens de entrada | 5.789 |
| Tokens de salida | 1.761 |
| Coste real | 0,001390 € |
| Media por producto | 578,9 entrada + 176,1 salida |

Tarifa usada: entrada 0,10 USD/millón, salida 0,50 USD/millón, 1,05 USD por euro.

| Volumen | Estimación |
|---|---|
| 100 productos | 0,0139 € |
| 1.000 productos | 0,139 € |
| 10.000 productos | 1,39 € |

Con esta media, 10.000 productos caben en el presupuesto de 2 €. Catálogos con textos más largos pueden costar más.

## Capturas

- `01-ia-configurada.png`
- `02-revision-convencional.png`
- `03-revision-ia.png`
- `04-ficha-champu-ia.png`
- `04c-ficha-champu-ia-ingredientes.png`
- `05-buscador-publico.png`
- `06-cartera.png`
- `07-maestro.png`
- `08-kioskos.png`
- `09-ficha-sin-ficha-ia.png`
- `10-pedidos-b45.png`
