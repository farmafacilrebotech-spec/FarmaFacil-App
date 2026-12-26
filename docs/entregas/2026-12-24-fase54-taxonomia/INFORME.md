# Fase 5.3 validada en STAGING y fase 5.4 local

Fecha de trabajo: 24/12/2026. Reconfirmación de conservación: 26/12/2026.

## Entornos

- STAGING vigente: `dpl_3Ee6GacfHYjTvfwdnXcCbSNdSkcv` · https://farmafacil-staging.vercel.app
- Producción: `dpl_3eCrDnHtRVFn1uHeXjn74JWeurUt` · sin cambios
- Fase 5.4: solo local. No desplegada. Migración 194 no aplicada.

## STAGING — fase 5.3

Migración 193 revisada y aplicada solo en STAGING, tras respaldo de recuentos y esquema.

Enlaces:

- Gestión de taxonomía: https://farmafacil-staging.vercel.app/catalogo/taxonomia
- Árbol: https://farmafacil-staging.vercel.app/catalogo/taxonomia#arbol
- Revisión Dermmia: https://farmafacil-staging.vercel.app/catalogo/revision/48142b0d-062d-48a6-9c48-9874d05ec192
- Propuestas pendientes: https://farmafacil-staging.vercel.app/catalogo/taxonomia#propuestas
- Historial: https://farmafacil-staging.vercel.app/catalogo/taxonomia#historial

Validación ficticia:

- Propuesta `FF-TEST UI Persistencia 53` persistió tras recargar.
- Aceptación, reversión e historial `propose` / `accept` / `revert` quedaron registrados.
- Las subcategorías propuestas de 5.3 no se crearon.
- SuperAdmin puede gestionar. El propietario de farmacia no puede escribir.

Conservación reconfirmada el 26/12/2026:

- 46.771 referencias comerciales, 0 con `category_id`
- 100 FF-GEN
- 27 categorías (26 comerciales + pendiente)
- 5 subcategorías activas
- Dermmia: 31 referencias, 0 aprobadas
- Sweet: 17 aprobadas
- Todas las referencias siguen `publication_status = internal`

## Dermmia

Comparativa 5.3 en STAGING: 13 correctas, 4 dudosas, 14 pendientes de subcategoría, 31 sin CN/EAN, 0 aprobadas.

Pendientes de subcategoría: AG3 Intense Supreme, Capix Reactive Hair, Age Control, Gel Post Laser, Hair Control, Hair Control Intensive, Hair Nutrition, Hair Nutrition Maternity, Inmunostar, Intense Antiaging Polvos, Intense Regeneration, Rejuvenecete-C-T-P, Skin Cell Nutrition, Skin Cell Protección.

Dudosas: Crema Equal Día, Delicat Nutrition, Lumiere Boost, Renewal Skin.

Complementos sin finalidad documentada: Inmunostar, Intense Regeneration, Rejuvenecete-C-T-P.

Lumiere Seboregulating queda en Hidratación facial / piel mixta o grasa. La finalidad documentada es hidratar y regular sebo. La clasificación es usable, pero poco específica: encajaría mejor en una subcategoría de piel grasa cuando el árbol esté validado.

Pure Scrub queda en Cuidado cosmético específico / Exfoliante facial suave, con propuesta de Exfoliación facial. La clasificación actual es insuficiente: el producto es un exfoliante, no un cuidado cosmético genérico.

Revisión integral con IA: preparada, no ejecutada. Incluiría campos ya informados. Coste estimado de las 31 referencias: el de la fase 5.3, sin llamadas nuevas.

## Fase 5.4 — taxonomía completa

Se conservan las 26 categorías. No se crean categorías redundantes.

- Categoría: familia oficial.
- Subcategoría: agrupación de productos.
- Tipo: forma concreta.
- Necesidad: hidratación, antiedad, piel grasa, piel sensible, exfoliación, reparación, fotoprotección, caída, descanso, digestión.
- Atributo: finalidad, zona, público, tipo de piel o cabello, formato, ingredientes, necesidades, sinónimos, términos de búsqueda.

Excel: `docs/entregas/2026-12-24-fase54-taxonomia/taxonomia-completa-26-categorias.xlsx`

- 289 combinaciones
- 94 actuales
- 195 propuestas

Nada de este árbol se ha creado en base de datos.

## Correcciones manuales

Cada corrección registra valor anterior, valor nuevo, producto, marca, laboratorio, evidencia, autor, fecha y motivo si se informa.

La corrección queda como ejemplo. No se convierte sola en regla universal. El alcance puede ser producto, gama, marca, laboratorio o regla general. La regla general exige motivo. Las reglas se revisan, aprueban, desactivan y revierten. No se entrenan modelos externos.

La persistencia de estas reglas está propuesta en `supabase/proposed/194_catalog_correction_rules_v1.sql`. No aplicada.

## Ficha inteligente

Bloques separados: identificación, clasificación, características, finalidad, modo de empleo, ingredientes, necesidades, sinónimos, términos de búsqueda, imágenes, procedencia, derechos e historial.

Se normalizan unidades. Se detecta presentación repetida en el nombre y duplicados entre sinónimos y búsqueda. Si falta finalidad, uso o ingredientes, no se inventan.

## Maestro — 46.771 referencias

| Grupo | Recuento |
| --- | ---: |
| Total sin `category_id` | 46.771 |
| Medicamento con receta | 39.146 |
| De ellos, receta ordinaria | 26.886 |
| Condiciones especiales de dispensación | 12.260 |
| Medicamento sin receta | 2.950 |
| Efecto y accesorio SNS | 4.675 |
| Con `medicine_id` | 42.096 |
| Con `family_label` | 4.675 |
| Marca informada | 0 |
| Finalidad informada | 0 |

Plan, no ejecutado:

1. Clasificación determinista de los 4.675 accesorios por `family_label`.
2. Reutilizar CIMA: receta, condiciones, forma y ATC. La IA no asigna clase regulatoria.
3. Aplicar solo reglas validadas.
4. IA solo para parafarmacia ambigua.
5. Revisión humana de excepciones y de cualquier publicación.

Estimación: 2 h deterministas, 8 h de revisión de reglas. Techo hipotético de enriquecimiento interno OTC: 0,3933 €, techo 1,2643 €. No se ha lanzado.

Reversión: no escribir `category_id` hasta validar el árbol; guardar valor anterior; revertir por lote, laboratorio o regla; no borrar referencias ni FF-GEN.

## Medicamentos

Se conservan todas las referencias, con receta y sin receta.

Naturalezas: parafarmacia, medicamento sin receta, medicamento sujeto a prescripción, medicamento con condiciones especiales de dispensación.

La clase procede solo de AEMPS/CIMA por presentación.

Circuitos públicos actuales: catálogo, carrito, asistente, pedidos y pagos siguen cerrados para medicamentos.

Configuración futura por canal (kiosko, QR, aplicación) y por función (visibilidad, disponibilidad, solicitud, precio, pago anticipado, validación farmacéutica, receta, dispensación presencial) queda pendiente de validación jurídica. Hasta entonces, todo cerrado.

Impacto posterior: matriz de canal, colas de solicitud, comprobación de receta, validación farmacéutica y dispensación presencial. Nada de eso está habilitado.

## Pruebas locales 5.4

26 pruebas unitarias correctas, incluidas taxonomía oficial, propuesta 5.3, migración 193, árbol completo, correcciones, ficha y política de medicamentos.

## Pendiente de tu revisión

- Árbol completo del Excel
- Subcategorías propuestas
- Plan de clasificación
- Arquitectura de medicamentos
- Cualquier despliegue de 5.4 o migración 194
