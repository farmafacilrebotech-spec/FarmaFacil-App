# Importador inteligente de catálogos — STAGING 23/12/2026

## Base

- Worktree: `.worktrees/importador-ia-staging-20261223`
- Rama: `integration/importador-ia-staging-20261223`
- Base: `integration/buscador-precision-staging-20261222` @ `13e49f1`
- Migraciones nuevas: `183_catalog_doc_import_v1.sql`, `184_catalog_pharmacy_maestro_enrich_v1.sql`, `185_catalog_storage_bytes_admin_v1.sql`, `186_catalog_pharmacy_enrich_haystack_v1.sql`
- No se reutilizan 160–182. El buscador conserva 179 y 182.

## Funcionalidades

- SuperAdmin → Catálogo → Importaciones y sincronización → **Importar catálogo con IA**
- Formatos: PDF con texto, PDF escaneado (OCR si hay motor local), XLSX, CSV, ZIP de fotografías por CN/EAN
- DOCX queda preparado y rechazado hasta la fase siguiente
- Originales en tablas privadas con RLS de SuperAdmin
- Análisis sin modificar el Maestro
- Coincidencias: CN, EAN, referencia de proveedor, nombre solo como revisión
- Revisión, confirmación selectiva y reversión
- Completar catálogo de farmacia desde el Maestro sin tocar precio, stock, disponibilidad ni visibilidad

## Arquitectura

1. Validación de formato, tamaño y contenido no confiable
2. Extracción convencional de hojas, texto PDF, imágenes incrustadas y ZIP
3. OCR solo si el PDF no tiene texto útil
4. IA del Maestro (`OPENAI_CATALOG_*`) separada de los asistentes de farmacia, con estimación y límite
5. Validación determinista y revisión humana
6. Trabajos en `ff_catalog_doc_jobs` con cancelar / reanudar

El análisis convencional no llama a IA. La casilla de IA queda bloqueada para documentos reales sin derechos revisados y no usa créditos de farmacias ni de pilotos.

## Coste estimado

- Análisis convencional: 0 €
- IA textual `gpt-6-luna`: ~0,0001–0,0002 USD por referencia (500 tokens de entrada + 180 de salida)
- Catálogo ficticio de 20 referencias: menos de 0,01 €
- Techo de proyecto de catálogo: 2 USD / 2 €
- No se consumen créditos de pilotos ni de farmacias
- Catálogo ficticio analizado en STAGING: coste real 0 €

## Limitaciones

- OCR depende de `tesseract.js` si está disponible; si no, el PDF escaneado queda marcado y no se inventan datos
- Las versiones de miniatura, móvil, kiosko y ficha conservan el original autorizado; no hay recorte inteligente
- No se envían documentos reales a proveedores externos sin autorización
- La interpretación visual/textual por IA está preparada y gated; en esta entrega el análisis de STAGING ha sido convencional
- DOCX no se procesa todavía
- Server Actions de Next 13.5 tienen un límite práctico de tamaño; los catálogos de prueba son pequeños
- El procesamiento de un catálogo de prueba cabe en un trabajo; los catálogos grandes deben seguir por `ff_catalog_doc_jobs` sin depender de una sola petición larga
- La correspondencia imagen-producto en páginas con varias referencias solo se asigna si hay un identificador o una única presentación

## Pruebas

Unitarias (`lib/catalog/doc-import/doc-import.test.ts`): 15/15.

- PDF con varios productos por página
- PDF escaneado sin inventar CN
- Excel con fotografía incrustada
- Excel sin encabezados estándar
- CN existente, CN nuevo, EAN contradictorio, producto sin CN
- Variantes de color y tamaño
- Fotografías duplicadas por ZIP
- Derechos pendientes bloquean IA externa
- Descripción no se toma como nombre comercial

STAGING, catálogos ficticios, sin publicar:

- Reproceso de `catalogo-ficticio.csv`: 4 detectados, 1 enriquecida, 1 nueva, 1 revisión, 1 medicamento excluido, 4 descripciones
- Importación repetida reutiliza el SHA
- Confirmación con derechos pendientes bloqueada
- Confirmación de CN ficticio 990002 dejó la referencia interna y no publicada
- Reversión conservó una modificación posterior de descripción
- Segunda edición detectó el CN ya existente
- Completar catálogo de Farmacia Piloto Integral conservó precio, stock, disponibilidad y visibilidad
- Limpieza posterior: Maestro 46.771, publicados 0, Hefame `analyzed`

## Conservado

- Maestro 46.771, publicados 0
- Hefame 8.050 en `analyzed`, sin confirmar
- Cartera, buscador, kiosko de laboratorio
- Producción y Margarita Taurá sin cambios
