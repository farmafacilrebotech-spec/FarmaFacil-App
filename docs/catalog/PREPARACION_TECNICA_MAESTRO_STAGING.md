# Preparación técnica del Maestro para STAGING

Fecha: 07/12/2026. Trabajo hecho en `feature/catalogo-maestro-cima`. No hay merge, push ni despliegue. STAGING y producción no se han abierto. El puerto 3080 sigue en escucha.

Actualización del 07/12/2026, 08:43. La preparación queda aceptada. Los commits de cierre son `11c0ac2` y `cec06f2`. El Maestro permanece en local y no bloquea la actualización de producción con el STAGING estable. El orden acordado es primero esa actualización y después el Maestro, como bloque independiente. No hay autorización para desplegar el catálogo.

La preparación propia de la rama está terminada. La incorporación a STAGING sigue sin poder hacerse: falta elegir la punta de destino, asignar la numeración definitiva y conocer el espacio libre.

## 1. Ramas

| Rama | Commit | Cambio desde el 06/12 |
| --- | --- | --- |
| `feature/catalogo-maestro-cima` | `11c0ac2` | Este trabajo, sobre el diagnóstico `47568f5` |
| `integration/farmafacil-staging-2026-11-24` | `9f97b0e` | Sin cambios |
| `perf/global-optimization-2026-12-02` | `93bb08b` | Sin cambios desde el diagnóstico |

El ancestro común sigue siendo `c6b76fd`. El catálogo aporta 33 commits que la rama oficial de STAGING no tiene. Esa rama aporta 8. La de optimización aporta 57 y ya usa los números 107, 108 y 119 para otras migraciones, hasta la 126. Esos números no se reasignan hasta que se confirme la base de integración.

## 2. Bloqueos resueltos

- Las migraciones 107–119 originales no se han modificado. Siguen siendo el registro de `farmafacil_cima_a1` y se niegan a ejecutarse fuera de esa base.
- Hay una copia preparada en `supabase/prepared/catalog-master/`, fuera de `supabase/migrations`. Exige la autorización de sesión `preparado`, rechaza los proyectos de STAGING y de producción, y rechaza la base histórica.
- Las ocho marcas sintéticas y las cuentas locales salen de esa copia. Quedan en fixtures que solo aceptan `farmafacil_cima_a1` y un indicador explícito de fixture. La instalación limpia no los ejecuta.
- El maestro puede apuntar después a otra base local de ensayo sin el puerto 3080 y sin el nombre `farmafacil_cima_a1`. El modo de STAGING existe en `lib/catalog/catalog-target.ts` y permanece cerrado (`STAGING_INTEGRATION_OPEN = false`). La pantalla del puerto 3080 sigue usando solo la configuración aislada.
- La carga autorizada es idempotente, conserva identificadores y no copia la base completa.

## 3. Migraciones

Orden de la copia preparada, todavía sin número definitivo: 107, 108, 109, 110, 111 sin cuentas locales, 112, 113, 114, 115, 116, 117, 118 sin el alta de marcas, 119 de protección y 119 de estados automáticos. La 110 deja las programaciones desactivadas. La 118 deja la automatización en falso.

Cuando se confirme la punta:

- Si es `9f97b0e`, el 107 está libre en esa rama, pero chocaría después con la rama de optimización.
- Si es `93bb08b`, 107, 108 y 119 ya están ocupados. El primer número libre es el 127.

Hasta entonces los archivos preparados no se copian a `supabase/migrations`.

## 4. Datos sintéticos

La migración original 118 conserva el alta de NUBEL, ORALIN, BEBELIN, NUTRIA, VITANEX, SANIX, CAPILIA y DUSOL. No debe aplicarse en STAGING. La copia preparada no la contiene. Las constantes de `lib/catalog/intelligence/synthetic-set.ts` siguen sirviendo a las pruebas locales y no se ejecutan en la instalación limpia.

La base histórica no se ha vaciado. Sigue con sus trabajos, su diccionario y sus correcciones de prueba.

## 5. Configuración portable

`resolveCatalogTarget` distingue tres modos:

- Aislado: la base `farmafacil_cima_a1` en `127.0.0.1:54540`, como hasta ahora.
- Ensayo local: una base `farmafacil_cima_prep_AAAAMMDD` en `127.0.0.1`, con confirmación `preparado` y un secreto de al menos 32 caracteres.
- STAGING: solo si en una fase posterior se abre la constante y se confirman a la vez el nombre `staging`, la confirmación y la URL del proyecto. Producción queda rechazada en todos los modos.

No se activa la IA de catálogo, ni las programaciones, ni la automatización. El cargador no llama a un proveedor externo.

## 6. Almacenamiento

Medición del 06/12, no repetida tabla por tabla. La base local ocupa 446 MB. Las relaciones del maestro suman 437 MB. Los dos bloques grandes son las respuestas originales, 182 MB, y los hechos extraídos, 175 MB. Índices incluidos en esas cifras. Las referencias comerciales ocupan 26 MB y sirven para la búsqueda. Los hechos y las respuestas sirven para auditoría y para una sincronización posterior. Los trabajos, la caché, las filas de Hefame y las cuentas locales son históricos de esta base y no entran en la carga.

La carga autorizada, sin fotografías y sin esos históricos, queda en torno a 417 MB.

| Alternativa | Efecto |
| --- | --- |
| A. Todo en PostgreSQL | Una sola copia y una sola recuperación. Cabe si el destino tiene margen por encima de esos 417 MB. |
| B. Respuestas originales fuera de PostgreSQL | Ahorra unos 182 MB. La búsqueda sigue en las referencias y los hechos. La sincronización y la recuperación pasan a depender de dos almacenes, unidos por el hash ya guardado. |
| C. Comprimir o quitar hechos repetidos | El JSON ya usa el almacenamiento auxiliar de PostgreSQL. Quitar hechos borraría la forma consultable. No se hace. |

No se ha movido ningún dato. No hay `.env.staging.local` en este worktree, así que no se ha consultado la cuota de STAGING. Hace falta, del proyecto `dazfdcjscnpfvhcyjddt`, el límite del plan, el tamaño actual de la base y el espacio libre.

## 7. Carga

`scripts/catalog-prepare/apply-clean-install.ts` crea una base temporal, aplica el esquema preparado y copia solo CIMA y el nomenclátor. La copia usa `on conflict do nothing`. Los identificadores de origen se conservan. Un tipo genérico ya presente no se reescribe. Precio y stock de farmacia no se tocan. Las fotografías entran solo con `license_status = commercial_cleared`; hoy no hay ninguna, así que entran cero. Hefame, propuestas, caché, trabajos, diccionario y cuentas locales quedan fuera. Las alertas regulatorias se copian sin el identificador de ejecución local. Nada se publica.

La base temporal `farmafacil_cima_prep_20261206` se creó, se comprobó y se eliminó. `farmafacil_cima_a1` quedó igual.

## 8. Resultados

| Prueba | Resultado |
| --- | --- |
| Esquema en una base vacía | PASS |
| 42.096 presentaciones CIMA | PASS |
| 4.675 accesorios | PASS |
| 100 FF-GEN, mismo resumen que el origen | PASS |
| Un tipo ya corregido no se sobrescribe | PASS |
| Cero publicaciones | PASS |
| Programaciones desactivadas | PASS |
| Automatización en falso | PASS |
| Cero fotografías sin derechos | PASS |
| Cero marcas sintéticas y cero correcciones SANIX | PASS |
| Cero propuestas, caché y trabajos | PASS |
| Cero filas de importación y de Hefame | PASS |
| Sin tabla de cuentas locales | PASS |
| Un producto de farmacia presente antes de la carga sigue presente | PASS |
| RLS activo en referencias, trabajos e importaciones | PASS |
| Segunda carga con los mismos conteos | PASS |
| Base histórica sin cambios: 46.771 referencias, 100 FF-GEN, 8.052 filas de revisión y 0 publicaciones | PASS |
| Llamada externa de IA | No se ha hecho |
| Puerto 3080 | Sigue en escucha |

Las 8.052 filas son todas las de revisión de la base histórica. La sesión Hefame no se ha vuelto a abrir ni se ha copiado.

## 9. Menús

Solo lectura. No se han fusionado.

- Catálogo: Maestro en `/catalogo`, y también Pedidos.
- STAGING oficial: Catálogo, Taxonomía, Pedidos, Proveedores e inventario de kioskos.
- Optimización: Catálogo, Categorías, Presupuestos, inventario de kioskos y Taxonomía. Pedidos no aparece en su `lib/navigation.ts`.

La reconciliación, cuando se elija la punta, debe conservar cada ruta que esa punta ya muestra y añadir el maestro sin retirar Taxonomía. Si la punta es la de optimización, hay que decidir aparte si Pedidos vuelve al menú: hoy está en el catálogo y en STAGING oficial, y no en esa rama. No se elige aquí la punta definitiva.

## 10. Qué impide todavía la integración

1. Confirmar si el destino es `9f97b0e` o `93bb08b`.
2. Asignar entonces los números de migración y copiar los archivos preparados a `supabase/migrations`.
3. Conocer el espacio libre de STAGING antes de cargar unos 417 MB.
4. Abrir de forma expresa el modo de STAGING. Hoy la constante lo impide.
5. Reconciliar el menú con la punta elegida.
6. Autorización expresa para aplicar el esquema y la carga en STAGING.

## 11. Git

- `47568f5` consolida el diagnóstico del 06/12.
- `11c0ac2` contiene las migraciones preparadas, los fixtures, la configuración portable y la prueba de instalación.
- `cec06f2` es el informe de esta preparación. La aceptación y el inventario de respaldo van en el commit documental siguiente.
- Sigue sin seguimiento `docs/catalog/FASE_B0_FUENTES_ABIERTAS_PARAFARMACIA.md`. No entra en estos commits.
- No hay push ni merge. B.2 no ha empezado. El catálogo no se despliega y no retiene la actualización de producción con el STAGING estable.
