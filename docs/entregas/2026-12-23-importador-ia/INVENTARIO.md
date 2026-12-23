# Importador inteligente de catálogos — STAGING 23/12/2026

## Base

- Worktree: `.worktrees/importador-ia-staging-20261223`
- Rama: `integration/importador-ia-staging-20261223`
- Base: `integration/buscador-precision-staging-20261222` @ `13e49f1`
- Migraciones nuevas: `183_catalog_doc_import_v1.sql`, `184_catalog_pharmacy_maestro_enrich_v1.sql`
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

## Coste estimado

- Análisis convencional: 0 €
- IA textual `gpt-6-luna`: ~0,0001–0,0002 USD por referencia (500 tokens de entrada + 180 de salida)
- Catálogo ficticio de 20 referencias: menos de 0,01 €
- Techo de proyecto de catálogo: 2 USD / 2 €
- No se consumen créditos de pilotos ni de farmacias

## Limitaciones

- OCR depende de `tesseract.js` si está disponible; si no, el PDF escaneado queda marcado y no se inventan datos
- Las versiones de miniatura, móvil, kiosko y ficha conservan el original autorizado; no hay recorte inteligente
- No se envían documentos reales a proveedores externos sin autorización
- DOCX no se procesa todavía
- Server Actions de Next 13.5 tienen un límite práctico de tamaño; los catálogos de prueba son pequeños
- La correspondencia imagen-producto en páginas con varias referencias solo se asigna si hay un identificador o una única presentación

## Conservado

- Maestro 46.771, publicados 0
- Hefame 8.050 en `analyzed`, sin confirmar
- Cartera, buscador, kiosko de laboratorio
- Producción y Margarita Taurá sin cambios
