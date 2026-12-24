# Fase 5.3 — Taxonomía ampliable y revisión inteligente

Fecha: 23/12/2026.
Entorno de trabajo: local, sobre el código de STAGING de la fase 5.2.
No se ha aplicado la migración 193. No se ha desplegado esta fase.
STAGING permanece en `dpl_hXKgMreskQ6ghd6MaPmW7HngspFu`.
Producción permanece en `dpl_3eCrDnHtRVFn1uHeXjn74JWeurUt`.

## Conservación

- Dermmia `48142b0d-062d-48a6-9c48-9874d05ec192`: 31 referencias, 0 aprobadas.
- Sweet y Olyvia: 17 aprobadas.
- Hefame: analyzed, sin confirmar.
- Maestro: 46.771 referencias comerciales, 100 tipos FF-GEN.
- Ledger IA de Dermmia: 1 fila, sin llamadas nuevas.

## Taxonomía actual

- 26 categorías comerciales + `pending_classification`.
- 5 subcategorías persistidas en BD.
- 35 subcategorías y 100 tipos en el Maestro FF-GEN.
- 8 alias legacy.
- 18 categorías oficiales no tienen subcategorías en el Maestro de 100 tipos.
- Las 46.771 referencias comerciales no tienen `category_id`.
- Los FF-GEN son tipos genéricos de solicitud, no la taxonomía de clasificación.

## Propuesta

Conservar las 26 categorías. Tratar como alias o agrupación los nombres pedidos que ya existen con otra denominación. Proponer subcategorías nuevas para complementos, antiedad, post-procedimiento, cuero cabelludo y exfoliación. No crear nada definitivo sin validación.

## Base de datos

La propuesta `supabase/proposed/193_catalog_taxonomy_expandable_v1.sql` añadiría tipos de producto, propuestas, auditoría y atributos. No se ha aplicado.

## Coste IA

Revisión completa estimada de las 31 referencias: 0,0068 €, techo 0,0145 €, modelo `gpt-6-luna`. No se ha ejecutado.
