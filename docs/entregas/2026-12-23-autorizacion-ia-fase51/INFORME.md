# FASE 5.1 — Autorización de procesamiento con IA

Fecha: 23/12/2026
Entorno: STAGING `https://farmafacil-staging.vercel.app`
Despliegue: `dpl_Ce5TVKyhonAgWLzGRYN3LjkYdkVP`
Migración: `191_catalog_ai_processing_authorization_v1.sql` aplicada solo en STAGING

## Qué queda disponible

La revisión de un catálogo muestra una casilla independiente, desmarcada por defecto:

«Autorizo el procesamiento de este catálogo mediante la API de OpenAI para completar las fichas de productos».

La autorización de IA queda separada de los derechos de textos e imágenes y de la aceptación del presupuesto. Guardarla no envía el catálogo. El envío ocurre solo al procesar o enriquecer después de autorizar.

Los documentos reales siguen bloqueados hasta esa autorización expresa. Un catálogo autorizado puede analizarse aunque los derechos de publicación sigan pendientes, siempre que el tratamiento no esté denegado.

## Información enviada

Se envían solo datos de producto: nombre, marca, laboratorio, presentación, CN o EAN si constan, descripción, uso, ingredientes, categoría y PVPR.

Quedan fuera precios de compra, descuentos, condiciones comerciales, datos personales y documentación auxiliar.

## Derechos

Los desplegables muestran:

- Sin revisar
- Autorizado para uso interno
- Autorizado para una farmacia concreta
- Autorizado para todas las farmacias de FarmaFácil
- Uso denegado

Correspondencia interna:

- uso interno → `internal_only_attribution_required` (`tenant_owned` existente se muestra igual)
- farmacia concreta → `tenant_supplied` (sigue sin entrar al Maestro común)
- todas las farmacias → `commercial_cleared`
- uso denegado → `denied` (no se envía a OpenAI y no se incorpora)

## Comprobación con documentación ficticia

Importación nueva: `9cfb4742-9267-4a13-9352-f2fb78b3ecf9`
Archivo: `catalogo-ficticio-fase51.csv`
Derechos: Sin revisar / Sin revisar

1. El análisis inicial no llamó a OpenAI. Motivo: falta la autorización de IA.
2. «Enriquecer campos incompletos» sin autorización tampoco llamó a OpenAI.
3. La autorización se registró desde la interfaz, sin enviar el catálogo.
4. Tras autorizar, el enriquecimiento hizo 2 llamadas a `gpt-6-luna`: 1215 tokens de entrada, 401 de salida, 0,000307 €.
5. El libro de consumo registró usuario, catálogo, archivo, autorización, modelo y coste. El acumulado del Maestro quedó en 0,001697 €, por debajo de 2 €.

Dermmia no se ha importado ni procesado. Sweet y Olyvia sigue con 17 aprobados. Hefame sigue `analyzed`. Maestro 46.771, publicados 0, `pharmacy_products` 4233. Producción no se ha modificado.

## Capturas

- `01-ia-configurada.png`
- `02-revision-sin-autorizacion.png`
- `03-derechos-simplificados.png`
- `04-bloqueo-sin-autorizacion.png`
- `05-autorizacion-registrada.png`
- `06-enriquecimiento-autorizado.png`

## Siguiente paso

Cuando el catálogo real de Dermmia esté cargado en STAGING, la autorización de procesamiento con IA puede hacerse desde la revisión. Esa autorización la realiza Pilar personalmente.
