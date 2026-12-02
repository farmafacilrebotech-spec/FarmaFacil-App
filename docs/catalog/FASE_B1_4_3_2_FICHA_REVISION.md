# B.1.4.3.2 — Ficha de revisión

Usabilidad sobre `feature/catalogo-maestro-cima`, base `farmafacil_cima_a1` y puerto 3080. No se ha repetido ninguna evaluación externa ni se ha llamado a OpenAI. `OPENAI_CATALOG_ENABLED` sigue en 0.

Capturas: `docs/catalog/b1432/listado.png` y `docs/catalog/b1432/ficha.png`.

## Resultado

| Comprobación | Resultado |
| --- | --- |
| El detalle se abre en una ficha lateral y no al final del listado | PASS |
| La dirección no cambia y no se abre otra pestaña | PASS |
| Cierre con el botón Cerrar y con Escape | PASS |
| Filtro `q=DUSOL`, orden y scroll 665 se conservan al abrir y cerrar | PASS |
| Limpiar filtros vuelve a los 212 productos y a la paginación | PASS |
| Dos `DUSOL FPS 50 50 ML` siguen separados, con `INT-1F733D94` e `INT-5E65A5CA` | PASS |
| La referencia interna indica que no es un CN ni un EAN | PASS |
| Seleccionar elegibles marca 7 y ninguno venía marcado | PASS |
| Deseleccionar todas las deja sin marcar | PASS |
| Aceptar el lote sin confirmación no escribe y avisa | PASS |
| Aceptar Unidad deja el valor `ML` y el estado Aceptada | PASS |
| Desconocidos y no aplicables salen plegados; «Ningún tipo FF-GEN» queda como desconocido | PASS |
| Marca recuperada de caché se muestra como Reglas; `50 ML` queda como origen histórico no registrado | PASS |
| Presupuesto simulado visible como `1,00` euros, equivalentes a los 100 céntimos ya usados | PASS |
| Pruebas de presentación, motor y navegación | PASS, 10 pruebas |

## Efecto de la prueba de aceptación

Se aceptó un solo atributo sintético, Unidad `ML` del producto `INT-1F733D94`, método `prior`. El valor no cambió y no se insertó diccionario. Las propuestas aceptadas pasan de 1 a 2 y las pendientes de 4.687 a 4.686. `is_protected` sigue en 0 en todo el histórico: no se ha marcado nada como verificado ni se ha rellenado la protección a posteriori.

## Aislamiento

46.771 referencias, 100 FF-GEN, 0 publicaciones, 3 programaciones y 0 activas, Hefame `validated` / `unreviewed` con 8.050 filas. El puerto 3080 sigue en escucha.
