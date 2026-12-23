# Importador inteligente — Fase 2. Enriquecimiento automático

Fecha: 23/12/2026  
Entorno: STAGING `https://farmafacil-staging.vercel.app`  
Producción: no modificada.

## Base comprobada antes de empezar

- STAGING vivo: `dpl_GBEYpNdnsmjUF1Hom9eEgrUN1sxi`
- Producción viva: `dpl_E4b8w8hrii17bADn8XJ5LJnkmZZM` (solo lectura)
- Worktree: `.worktrees/importador-ia-staging-20261223`
- Rama: `integration/importador-ia-staging-20261223` @ `7dd2a62`
- Última migración previa: `186_catalog_pharmacy_enrich_haystack_v1.sql`
- No existían `187+` en otros worktrees. El buscador conserva 179 y 182.

## 1. Activación de IA

La IA del Maestro sigue separada de las farmacias. Lee solo:

- `OPENAI_CATALOG_API_KEY`
- `OPENAI_CATALOG_MODEL`
- `OPENAI_CATALOG_ENABLED`
- `OPENAI_CATALOG_MAX_BUDGET_EUR`
- opcionales: `OPENAI_CATALOG_BASE_URL`, `OPENAI_CATALOG_TIMEOUT_MS`

Estado actual en STAGING y en local:

- No hay `.env.catalog.local`
- `.env.staging.local` no contiene `OPENAI_CATALOG_*`
- El proyecto Vercel de STAGING no tiene esas variables
- `OPENAI_CATALOG_ENABLED` no está en `1`
- Coste real de esta fase: **0 €**. No se ha llamado a IA.

Costes estimados con tarifa de referencia de `gpt-6-luna` (1/12/2026):

- Texto, 31 referencias: ~0,0041 €
- Visión, 31 referencias: ~0,0068 €
- ISDIN 441 referencias, texto: ~0,06 €
- Techo previsto: 2 €

Pendiente para activar interpretación textual y visual:

1. Crear una clave exclusiva del Maestro, distinta de `OPENAI_API_KEY` de farmacias
2. Cargar las cuatro variables en STAGING
3. Autorizar el envío de documentos comerciales reales
4. Aceptar estimación y límite máximo antes de cada lote

## 2. Extracción inteligente de imágenes

- Recorte local de fotografías de grupo, planogramas y páginas con varios productos
- Conserva proporciones y añade margen sin alterar el envase
- Guarda original y recorte por separado, con página, caja y confianza
- Las coincidencias dudosas quedan sin asignar
- Excel con fotografías incrustadas sigue extrayendo `xl/media/`

Prueba unitaria de grupo: 2 recortes sobre fondo blanco.

Fotografías ISDIN locales de un solo producto: 0 recortes, se conserva el original. Es el resultado esperado.

## 3. Búsqueda en internet

Opción de SuperAdmin en Seguimiento y cobertura.

Prioridad: Maestro, documentación del laboratorio, web oficial, distribuidor autorizado, otras fuentes públicas como candidatas de revisión.

Registra URL, fecha, fuente y derechos. No publica imágenes. No sobrescribe fotografías validadas.

## 4. Imágenes genéricas

Reutiliza `resolveProductIllustration`. Si no hay fotografía autorizada, muestra formato, categoría o placeholder ilustrado.

Aplicado en Maestro, kiosko, catálogo móvil, asistente, carrito, detalle y búsqueda de pedidos.

## 5. Enriquecimiento de fichas

Completa solo con fuentes literales. No inventa CN, EAN, indicaciones ni instrucciones.

Sinónimos y etiquetas se generan a partir del nombre, marca y formato, y se guardan en `synonyms` y `search_tags` del buscador.

## 6. Productos sin CN

Una referencia de proveedor sin CN puede quedar como alta pendiente. Identificador estable: proveedor + referencia original (`distributor_ref` + issuer).

Si después aparece el CN, `ff_catalog_merge_cn_into_supplier_ref` enriquece o manda a revisión si el CN ya pertenece a otra ficha.

## 7. PVPR

El Maestro puede guardar solo PVPR de fabricante, con fecha, moneda, procedencia y vigencia.

Siguen ignorados: PVP de farmacia, precio de compra, base imponible, IVA, stock, descuentos y condiciones comerciales.

Nunca se escribe `pharmacy_products.price`.

## 8. Panel de seguimiento

Nueva sección SuperAdmin → Catálogo → **Seguimiento y cobertura**.

Indicadores STAGING al cierre de la prueba de base de datos:

| Indicador | Valor |
|---|---|
| Total de referencias | 46.771 |
| Fotografía real autorizada | 0 |
| Fotografía pendiente de autorización | 0 |
| Imagen genérica | 46.771 |
| Sin imagen disponible | 0 |
| Sin descripción | 46.770 |
| Sin categoría | 42.096 |
| Sin CN | 0 |
| Pendientes de revisión | 1 |
| Fichas completas | 0 |
| Cobertura | 0 % |

## 9. Pruebas reales

Archivos pedidos y no encontrados en el equipo:

- Dermmia, 31 referencias
- Sweet y Olyvia, 17 referencias
- Bayer, 115 referencias
- ISDIN, 441 referencias

Material local usado sin enviarlo a servicios externos:

- PDF `Compra Productos Isdin _ F+Online.pdf`: 7 páginas, texto web, 0 CN/EAN, 0 altas
- 2 fotografías ISDIN de producto único: original conservado, sin recorte
- Maestro STAGING: 67 referencias ISDIN y 458 Bayer ya existentes, no publicadas

No se confirmó Hefame. No se publicó ningún producto. Taurá sigue en 0 productos. Maestro 46.771. Publicados 0.

## Migraciones

- Aplicada solo en STAGING: `187_catalog_enrichment_phase2_v1.sql`

## Éxito por proceso

| Proceso | Resultado |
|---|---|
| Auditoría de IA | 100 % del inventario; activación pendiente de variables |
| Recorte local de grupo sintético | 100 % (2/2) |
| Fotos ISDIN de un producto | 100 % conserva original |
| PDF ISDIN F+ sin identificadores | 0 % de altas; no inventa CN |
| PVPR frente a PVP | 100 % en prueba unitaria |
| Referencia sin CN con código de proveedor | 100 % en prueba unitaria |
| Imagen genérica | 100 % de las 46.771 referencias |
| Catálogos reales 31/17/115/441 | 0 %: archivos no localizados |
| Guardas STAGING | 100 % |

## Limitaciones

- Sin clave `OPENAI_CATALOG_*` no hay interpretación visual por IA
- El recorte local funciona con contraste de fondo; un planograma fotográfico complejo puede quedar en revisión
- El PDF de F+Online no es el catálogo ISDIN de 441 referencias
- La búsqueda web deja candidatas; no descarga ni publica imágenes
- Los catálogos reales pedidos no estaban en el disco de trabajo
