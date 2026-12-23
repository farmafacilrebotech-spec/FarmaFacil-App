# Importador inteligente — Fase 5. Activación de IA

Fecha: 23/12/2026
Entorno: STAGING `https://farmafacil-staging.vercel.app`
Despliegue vivo: `dpl_5L4US9gKu66gbVLczLmgm9H3Uhvd`
Producción: no modificada.

## 1. Auditoría de IA

La IA del Maestro no está configurada.

| Sitio | OPENAI_CATALOG_* |
|---|---|
| `.env.staging.local` | ausente |
| `.env.catalog.local` | ausente |
| Vercel `farmafacil-staging` | ausente |
| Vercel producción | ausente; solo existe `OPENAI_API_KEY` de farmacias, que el Maestro no lee |

Consumo STAGING: `ff_catalog_doc_ai_ledger` = 0 filas, 0 €.

Modelo previsto: `gpt-6-luna`, disponible.
Tarifas oficiales consultadas el 23/12/2026: entrada 0,10 USD / millón; caché 0,01; escritura de caché 0,125; salida 0,50. Presupuesto máximo inicial: 2 €.

### Qué configurar

1. En OpenAI, crear un proyecto aparte, por ejemplo `FarmaFacil Maestro`.
2. Generar una clave nueva en ese proyecto. No reutilizar `OPENAI_API_KEY` de farmacias.
3. En Vercel, proyecto `farmafacil-staging`, entornos Production y Preview:
   - `OPENAI_CATALOG_API_KEY` = la clave nueva
   - `OPENAI_CATALOG_MODEL` = `gpt-6-luna`
   - `OPENAI_CATALOG_ENABLED` = `1`
   - `OPENAI_CATALOG_MAX_BUDGET_EUR` = `2`
4. Redesplegar STAGING después de guardar las variables.
5. No cargar estas variables en el proyecto de producción hasta autorización expresa.

Hasta entonces, las modalidades con IA permanecen desactivadas. Los documentos reales no se envían a servicios externos.

## 2. Importación automática

Al seleccionar el archivo se propone proveedor, laboratorio, marca, edición, tipo de documento, hojas y columnas.
La hoja `Notas` queda excluida. Las hojas de condiciones, descuentos, instrucciones y documentación auxiliar también.
Los derechos permanecen `unreviewed`.

## 3. Prueba ficticia

Importación `01676820-6cff-48f7-8ec6-3a53a71d93c5`, archivo `catalogo-ficticio-fase5.csv`.
2 referencias, 0 CN inventados, derechos sin revisar, 0 incorporables.
Coste real de IA: 0 €, porque la clave del Maestro no está configurada.

Comparación campo a campo de `Crema ficticia de prueba`:

| Campo | Sin enriquecer | Convencional | IA |
|---|---|---|---|
| Nombre | Crema ficticia de prueba | igual | no ejecutada |
| CN / EAN | vacío | vacío | no ejecutada |
| Código proveedor | FF-01 | FF-01 | no ejecutada |
| PVPR | 12.50 | 12.50 | no ejecutada |
| Descripción | documentada | documentada | no ejecutada |
| Para qué sirve | vacío | el cuidado diario | no ejecutada |
| Modo de empleo | vacío | Aplicar una capa fina sobre la piel limpia. | no ejecutada |
| Sinónimos | vacío | generados desde el nombre | no ejecutada |

Pendiente en esa ficha: CN, EAN, categoría, ingredientes, fotografía.

## 4. Catálogos existentes

Sweet y Olyvia `73f95830-f772-4fa4-a40b-6f1cde0cb907` se conserva: 17 filas, 17 aprobadas, 0 CN, derechos sin revisar.
Se enriquecieron solo campos incompletos, sin reenviar el archivo y sin IA.
Dermmia no está importado en STAGING.

Maestro 46.771. Publicados 0. pharmacy_products 4233. Hefame sigue `analyzed`.
