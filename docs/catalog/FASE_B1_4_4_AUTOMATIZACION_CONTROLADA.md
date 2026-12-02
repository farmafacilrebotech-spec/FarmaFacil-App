# B.1.4.4 — Automatización controlada

Preparación del motor para que una importación no abra una tarea por cada atributo. La automatización general sigue desactivada y no se ha llamado a OpenAI. Base `farmafacil_cima_a1`, puerto 3080, rama `feature/catalogo-maestro-cima`.

Capturas: `docs/catalog/b144/previsualizacion.png` y `docs/catalog/b144/listado-revision.png`.

## Arquitectura del flujo

El archivo sintético recorre trece pasos, sin incorporación ni publicación:

1. Lectura del CSV.
2. Fuente y derechos. Con derechos `unreviewed` el maestro compartido permanece cerrado.
3. Mapeo de las columnas ya usadas por el importador de farmacia.
4. Validación de CN y EAN. Un código mal formado se descarta; no se inventa otro.
5. Contraste con el maestro mediante el contraste de identidad ya existente.
6. Recuperación de laboratorio cuando el nombre coincide con el oficial.
7. Reglas y diccionarios del motor actual, sin cambiar el clasificador.
8. Caché, solo si el método original sigue siendo reconocible.
9. Atributos que pedirían IA. En esta fase se sustituyen por una simulación etiquetada.
10. Excepciones: conflicto, ambigüedad, medicamento y dato obligatorio sin evidencia.
11. Previsualización de productos y de atributos por separado.
12. Revisión humana solo de lo que la política deja en `pending`.
13. Confirmación explícita. Sigue siendo obligatoria y no está activada de forma general.

Un trabajo futuro se procesa por lotes de 25, con checkpoint. Puede pausarse, reanudarse y cancelarse. Un segundo trabajo en ejecución se rechaza. Si el presupuesto no es válido, no arranca. Un fallo conserva el tramo ya procesado. La reimportación de la misma fila no abre otra tarea.

## Política por atributo

| Vía | Qué es | Resolución |
| --- | --- | --- |
| A. Original | Marca, fabricante o nombre declarados en el archivo | Se conservan. No abren tarea ni pasan a ser una identidad verificada. |
| B. Maestro | Laboratorio recuperado tras un nombre coincidente | Automática y operativa. No acredita un CN, un EAN ni una marca nueva. |
| C. Determinista | Formato, cantidad, unidad, pack o nombre normalizado por una regla inequívoca | Automática. No modifica un dato oficial. |
| D. Clasificación | Familia o subfamilia de una regla o de un diccionario autorizado | Automática si encaja en la taxonomía. La marca extraída o de diccionario sigue en revisión. |
| E. IA | Propuesta de modelo o simulación, aunque declare una confianza alta | Revisión. La confianza no aprueba. |
| F. Desconocido | Fabricante, tipo, pack o formato sin evidencia | No abre tarea y no bloquea la fila. La familia sin regla segura sí se revisa. |
| G. No aplicable | Subfamilia que no corresponde a la familia | Sin tarea. |
| H. Conflicto | Identidad contradictoria, medida ambigua o discrepancia | Revisión. |

Un medicamento queda bloqueado: no se clasifica para incorporarlo ni se publica. El precio y el stock se quedan en la farmacia de origen.

## Componentes reutilizables

- Importador universal: `lib/catalog/universal-import.ts`, `lib/catalog/import-session.ts`, `components/catalogo/master/catalog-import-wizard.tsx`. Migraciones 115 y 117.
- Catálogo de farmacia, solo lectura: `lib/pharmacies/product-import.ts`, `lib/pharmacies/product-import-batch.ts` y `components/pharmacy-catalog/product-import-dialog.tsx`. El lote ya es idempotente por `jobId` y guarda precio y stock por farmacia.
- Contraste e identidad: `lib/catalog/identity-contrast.ts`.
- Tipos FF-GEN: `ff_master_catalog_products`, separados de las referencias comerciales.
- Motor: `lib/catalog/intelligence/engine.ts`, `protection.ts` y los trabajos de `store.ts`.
- Ficha lateral aprobada en `f275bb4`. No se ha rediseñado.

No hace falta otro modelo de producto ni otro mapeo de columnas. La migración 119 solo añade los estados `paused`, `automatic` y `recorded` en la base aislada. No reescribe las propuestas históricas.

## Pruebas

Archivo `docs/catalog/b144/catalogo-sintetico-b144.csv`, dos farmacias, 20 filas y 2 duplicados. Quedan 18 productos y 204 atributos.

| Indicador | Productos |
| --- | --- |
| Reconocidos en el maestro | 2 |
| Resueltos mediante reglas, sin tarea | 6 |
| Nuevos candidatos | 14 |
| Propuesta de IA simulada | 2 |
| Pendientes de revisión | 12, incluidos los 2 bloqueados |
| Conflictos | 4 |
| Bloqueados | 2 |

Atributos: 72 resueltos por política, 116 archivados sin tarea y 16 pendientes. Antes, los 204 atributos habrían sido tareas. La segunda lectura del mismo archivo no añade tareas. Norte vende el protector a 10,99 € y Sur a 12,50 €; los precios no se cruzan.

Motivos de las 16 tareas, repetidos en las dos farmacias:

- La marca NUBEL sale del diccionario y no queda acreditada.
- La marca de «CHAMPU SUAVE 200 ML» se extrae del texto y no queda acreditada.
- La familia simulada de ese champú espera revisión. No hubo llamada externa.
- «LOCION 50 ML 100 G» tiene una medida ambigua y no tiene familia segura.
- El gel cuyo nombre oficial no coincide queda en conflicto y no hereda la familia.
- «ACCESORIO SIN CLASIFICAR» no tiene familia segura.

Los medicamentos quedan bloqueados y no generan una resolución automática. Los duplicados no generan tarea. Los geles, packs y el protector reconocido quedan resueltos por reglas o por el dato original.

Los 2.624 valores históricos con método resuelto y sin marca de protección persistida siguen sin poder sustituir un dato protegido. No se ha marcado ninguno como verificado. `is_protected` sigue en 0. Las propuestas aceptadas siguen siendo 2 y las pendientes 4.686.

13 pruebas de política, motor y presentación en verde. El resumen histórico sigue en 212 identidades, 2.342 atributos vigentes, 1.297 pendientes y 2 correcciones humanas.

## Aislamiento

46.771 referencias, 100 FF-GEN, 0 publicaciones, Hefame validada y sin revisar con 8.050 filas, 3 programaciones y ninguna activa. `OPENAI_CATALOG_ENABLED=0`.

## Riesgos

- La política se aplica al guardar un trabajo futuro. Los trabajos ya cerrados no se recalculan.
- La previsualización lee el CSV en memoria. No crea un trabajo ni escribe propuestas.
- La pausa y la reanudación están en el motor y cubiertas por pruebas. No se han añadido botones para no cambiar la pantalla de trabajos ya aceptada.
- Una marca sintética o una corrección de prueba no debe copiarse a un diccionario de producción.
- El coste estimado es la fórmula local. El coste medido de esta simulación es 0,00 €.

## Plan para B.2

B.2 no empieza con esta fase. Cuando se autorice, el catálogo personalizado de cada farmacia debe seguir usando `product-import` y su lote por `pharmacyId`. Después del mapeo y antes de la confirmación, el mismo flujo controlado clasifica la fila. El precio y el stock no salen de la farmacia. Una clasificación operativa solo puede compartirse si `sharedMasterAllowed` lo permite. Los FF-GEN y las referencias comerciales siguen en tablas distintas. No se fusionan ramas ni se duplica el asistente de importación.

## Git

Trabajo posterior a `f275bb4`, sin push, merge ni despliegue. La nota de B.0 sigue fuera del commit.
