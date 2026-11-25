# Fase A.1 — Arquitectura del catálogo maestro

**Rama:** `feature/catalogo-maestro-cima`  
**Worktree:** `/Users/pilar/Desktop/Proyectos/FarmaFacil-App-catalogo-maestro-cima`  
**Fecha:** 25 de noviembre de 2026  
**Estado:** arquitectura y restricciones listas. Sin importación CIMA, sin cron, sin cambios de kiosko ni de QR, sin despliegue y sin merge.

## 1. Aclaración de cifras CIMA

Medicamentos y presentaciones son conjuntos distintos. Las consultas son del 25 de noviembre de 2026, sobre `https://cima.aemps.es/cima/rest/`, sin autenticación.

### 16.142 frente a 16.139

| Filtro | `totalFilas` | Qué cuenta |
|---|---:|---|
| `medicamentos?comerc=1` | 16.142 | Medicamentos con alguna presentación comercializada, autorizados o no |
| `medicamentos?comerc=1&autorizados=1&receta=0` | 1.067 | Autorizados, comercializados, sin receta |
| `medicamentos?comerc=1&autorizados=1&receta=1` | 15.072 | Autorizados, comercializados, con receta |
| Suma de las dos filas anteriores | 16.139 | Solo autorizados y comercializados |
| `medicamentos?comerc=1&autorizados=0` | 3 | Comercializados que no están autorizados |

1.067 + 15.072 + 3 = 16.142. El hueco son tres medicamentos, no tres presentaciones. La página única de `autorizados=0` los identifica:

| `nregistro` | Nombre | `receta` | Estado además de la autorización histórica |
|---|---|---|---|
| 47622 | TUSELIN DESCONGESTIVO 2 mg/ml + 1 mg/ ml JARABE | false | suspendido (`susp`) |
| 69333 | MENINGITEC SUSPENSION PARA INYECCION EN JERINGA PRECARGADA | true | suspendido (`susp`) |
| 05312001 | XYREM 500 MG/ML SOLUCION ORAL | true | revocado (`rev`) |

CIMA sigue enviando `comerc=true` en esos tres. El corte `autorizados=1` los deja fuera. Por eso la suma de autorizados comercializados no alcanza 16.142.

Comprobación adicional: `comerc=1&receta=0` devuelve 1.068 (1.067 + TUSELIN) y `comerc=1&receta=1` devuelve 15.074 (15.072 + MENINGITEC + XYREM). 1.068 + 15.074 = 16.142.

### Presentaciones comerciales sin receta

`presentaciones?comerc=1` declara **20.613** presentaciones. El parámetro `receta=0` y `receta=1` en ese endpoint no filtra: las tres llamadas devolvieron el mismo `totalFilas` 20.613.

Se recorrieron las 104 páginas (`tamanioPagina` 200) y se contó el campo `receta` de cada fila:

| Campo `receta` de la presentación | Filas vistas |
|---|---:|
| false | 1.395 |
| true | 19.218 |
| Suma | 20.613 |

**1.395 son presentaciones comerciales sin receta.** Los medicamentos comercializados sin receta son 1.068. Un medicamento puede tener varias presentaciones, cada una con su Código Nacional.

El detalle queda también en `docs/catalog/CIMA_MASTER_CATALOG_DIAGNOSTICO_V1.md`.

## 2. Arquitectura definitiva

Sigue habiendo un solo catálogo de tipos genéricos (`ff_master_catalog_products`, 100 `FF-GEN`) y un solo surtido por farmacia (`pharmacy_products`, con precio, stock y disponibilidad). La fase A.1 añade una capa de identidad de referencias comerciales en el mismo módulo. No es un segundo maestro de tipos ni una pantalla nueva.

```text
ff_master_catalog_products          100 tipos genéricos (sin cambios de filas)
        ^
        | generic_type_id opcional
ff_catalog_commercial_refs          UUID de la referencia comercial
        | medicine_id opcional
ff_catalog_medicines                padre AEMPS, clave nregistro
        |
ff_catalog_identifiers              CN, EAN, GTIN, nregistro, refs de fabricante,
                                    distribuidor y programa de gestión
ff_catalog_sources                  CIMA, Excel, farmacia, laboratorio, distribuidor,
                                    Medipim, PharmaDB, BOT PLUS, AECOC, other
ff_catalog_source_facts             campo, valor, fuente, fecha, hash
ff_catalog_conflicts                desacuerdo abierto entre fuentes
ff_pharmacy_catalog_bindings        farmacia + referencia + producto de esa farmacia
pharmacy_products                   precio, stock, disponibilidad (sin columnas nuevas)
```

La referencia comercial es la unidad que una farmacia puede vincular. El medicamento agrupa presentaciones que comparten `nregistro`. El Código Nacional cuelga de la referencia, no del medicamento. El número de registro no se guarda como CN. Ninguna función fabrica un EAN.

Clase regulatoria, comercialización y publicación van en columnas distintas:

| Eje | Valores | Regla de esta fase |
|---|---|---|
| `regulatory_class` | `PARAPHARMACY`, `OTC`, `PRESCRIPTION`, `UNKNOWN` | `UNKNOWN` si no hay dato. La ausencia de CIMA no implica parafarmacia. Un `medicine_id` no puede ser `PARAPHARMACY` |
| `commercialization_status` | `unknown`, `commercialized`, `not_commercialized`, `suspended`, `revoked` | Independiente de la clase y de la publicación |
| `publication_status` | `internal`, `blocked`, `pending_legal_review`, `published` | El valor `published` existe para el futuro |
| `legal_publication_grant` | boolean, default false | Ninguna fila puede ponerlo a true |
| `validation_status` | `pending`, `confirmed`, `conflict`, `rejected` | Un desacuerdo de fuentes abre `conflict` |

El candado `ff_catalog_ref_publication_locked_chk` impide `published` y impide la concesión jurídica. Cuando haya autorización legal, el cambio será retirar ese candado, no rediseñar las tablas. Aunque se retire, `ff_catalog_ref_publish_requires_grant_chk` sigue exigiendo `PARAPHARMACY` y concesión, y `ff_catalog_ref_no_grant_for_medicine_or_unknown_chk` sigue negando la concesión a OTC, prescripción y desconocido.

`ff_catalog_commercial_flow_allowed(uuid)` devuelve true solo si la referencia es parafarmacia, está publicada y tiene concesión. Con el candado, devuelve false para todas. El trigger de `ff_pharmacy_catalog_bindings` rechaza `customer_visible = true` cuando esa función es false. Ese rechazo cubre visibilidad, reserva, promoción y venta: no hay un camino de base para marcar la referencia como ofrecible al cliente.

Las imágenes nacen con `license_status = not_commercially_cleared` y un check impide `commercial_cleared`.

### Diagrama

```mermaid
erDiagram
  ff_master_catalog_products ||--o{ ff_catalog_commercial_refs : "generic_type_id"
  ff_catalog_medicines ||--o{ ff_catalog_commercial_refs : "medicine_id"
  ff_catalog_commercial_refs ||--o{ ff_catalog_identifiers : "CN EAN GTIN refs"
  ff_catalog_medicines ||--o{ ff_catalog_identifiers : "aemps_nregistro"
  ff_catalog_sources ||--o{ ff_catalog_source_facts : "trazabilidad"
  ff_catalog_commercial_refs ||--o{ ff_catalog_source_facts : "hechos"
  ff_catalog_commercial_refs ||--o{ ff_catalog_conflicts : "revisión"
  ff_catalog_medicines ||--o{ ff_catalog_media : "fotos sin licencia comercial"
  ff_catalog_medicines ||--o{ ff_catalog_alerts : "alertas"
  ff_catalog_commercial_refs ||--o{ ff_catalog_supply_issues : "suministro"
  pharmacies ||--o{ ff_pharmacy_catalog_bindings : "aislamiento"
  ff_catalog_commercial_refs ||--o{ ff_pharmacy_catalog_bindings : "misma referencia"
  pharmacy_products ||--o{ ff_pharmacy_catalog_bindings : "precio y stock propios"
```

## 3. Tablas nuevas

Ninguna tabla existente cambia de columnas. `pharmacy_products` y `ff_master_catalog_products` no tienen `ALTER`.

| Tabla | Papel |
|---|---|
| `ff_catalog_sources` | Diez fuentes, prioridad y derechos de reutilización. CIMA queda en `internal_only_attribution_required` |
| `ff_catalog_medicines` | `nregistro` único, principios activos, dosis, forma, ATC, prescripción, autorización, comercialización, prospecto y ficha técnica |
| `ff_catalog_commercial_refs` | UUID, nombre, marca, laboratorio, formato, familia, subfamilia, vínculo opcional `FF-GEN`, clase, validación, publicación, comercialización |
| `ff_catalog_identifiers` | Varios identificadores por referencia. CN único. EAN/GTIN únicos entre sí. `aemps_nregistro` único en el medicamento |
| `ff_catalog_source_facts` | Campo, JSON, fuente, `observed_at`, hash. Reinsertar el mismo hash no duplica |
| `ff_catalog_conflicts` | Campo en disputa y candidatos. Estado `open` hasta revisión manual |
| `ff_catalog_media` | URL remota, tipo y licencia no comercial |
| `ff_catalog_alerts` | Alerta por medicamento y fuente |
| `ff_catalog_supply_issues` | Problema de suministro por referencia |
| `ff_pharmacy_catalog_bindings` | `(pharmacy_id, commercial_ref_id)`, producto de esa farmacia, referencia interna, `customer_visible` default false |

Precio, stock, disponibilidad y promociones no se copian a la identidad. El precio sigue en `pharmacy_products.price` y el stock en `pharmacy_products.stock`. El módulo de promociones de producto sigue sin existir; el mismo candado de `customer_visible` es el gancho que deberá usar cuando se autorice.

Prioridad regulatoria de partida: CIMA (10) por delante de farmacia (20), laboratorio (30), distribuidor (40) y Excel (50). Un Excel que llame parafarmacia a un CN ya clasificado por CIMA abre conflicto y no cambia la clase.

## 4. Migración

`supabase/migrations/107_catalog_commercial_identity_v1.sql`

Números ocupados o reservados que no se han usado:

| Número | Situación |
|---|---|
| 065, 076–083, 089, 090, 091 | Hay dos archivos con el mismo prefijo en `supabase/migrations` |
| 104 | Última migración de esta rama antes de A.1 |
| 105 | Reservado por la nota de catálogo del 24 de noviembre: no usar |
| 106 | Reservado para `visible_name` |
| 107 | Esta fase |

La migración aborta si `current_database()` contiene el ref de staging `dazfdcjscnpfvhcyjddt` o el de producción `gsnohwsvjxpjfcsstnfd`. En Supabase compartido el nombre de la base suele ser `postgres`, así que esa guarda no basta sola: el script de aplicación solo conecta a la base aislada descrita abajo.

Funciones nuevas, sin sustituir las de kiosko ni QR:

- `ff_catalog_class_from_receta(boolean)` — null no es parafarmacia.
- `ff_catalog_commercial_flow_allowed(uuid)` — carrito, pago, promoción y reserva.
- `ff_catalog_register_by_cn(...)` — alta idempotente por CN. Exige `platform.pharmacies.write`. No escribe EAN.
- `ff_catalog_platform_read()` y `ff_catalog_ref_visible_to_session(uuid)`.

La matriz `catalog.view`, `catalog.manage` y `catalog.stock.update` no se modifica. Las políticas nuevas solo la consultan. `anon` no recibe grants. El service role no aparece en código de cliente.

RLS de la referencia: una farmacia la lee si tiene un vínculo y `catalog.view` en esa farmacia, o si tiene permiso de plataforma. El vínculo de otra farmacia no se lee. La escritura del maestro exige `platform.pharmacies.write`. El vínculo propio puede insertarlo quien ya tiene `catalog.manage`.

## 5. Entradas de catálogo revisadas y no modificadas

Esta fase no tenía autorización para cambiar el comportamiento del kiosko ni del QR. Las RPC siguientes siguen igual. El registro en `COMMERCIAL_ENTRYPOINTS` las deja marcadas como no cableadas al guardia nuevo, para que la fase que sí esté autorizada a tocarlas no las olvide.

| Entrada | Superficie | Flujo |
|---|---|---|
| `ff_public_catalog_list_v1` | QR | Visibilidad |
| `ff_public_catalog_create_request_v1` | QR | Reserva / solicitud |
| `ff_kiosk_search_products_v1` | Kiosko | Visibilidad |
| `ff_kiosk_create_order_v1` | Kiosko | Carrito y pedido |
| `ff_update_pharmacy_order_payment_status_v1` | Pedido | Pago |

Mientras una referencia no esté volcada en `pharmacy_products` y `customer_visible` no pueda ponerse a true, el kiosko y el QR actuales no reciben medicamentos de esta capa. El bloqueo de base ya impide el flag de visibilidad. Cablear las cinco RPC es trabajo de una fase posterior, no de A.1.

## 6. Entorno de pruebas

Puerto **3080**: libre. La aplicación Next no se ha arrancado. No se ha detenido ningún servidor ajeno.

Bases que ya escuchaban y no se han usado:

| Instancia | Puerto en el host |
|---|---|
| Supabase `commercial-contracts-v1` | 54322 |
| Supabase `pharmacy-lifecycle-directory` | 54422 |
| `ff-catalog-mig-smoke` | 54532 |
| `ff-mig-chain-smoke` | 54533 |

Base de esta fase, creada vacía:

| Dato | Valor comprobado |
|---|---|
| Contenedor | `ff-cima-catalog-a1` |
| Imagen | `postgres:16-alpine` |
| Publicación | `127.0.0.1:54540` |
| `current_database()` | `farmafacil_cima_a1` |
| Credenciales | Solo dentro del contenedor local. No se han leído `.env` de staging ni de producción |
| Datos | 100 tipos sintéticos `FF-GEN` en el arnés y filas de prueba con nombres «Farmacia sintética». Esas filas se insertan y se deshacen en la transacción de `assert.sql` |

Docker del Mac está en marcha. No hacía falta Supabase CLI sobre un proyecto compartido. No se ha aplicado 107 en staging ni en producción.

## 7. Pruebas

### Unitarias — PASS

`node --experimental-strip-types --test lib/catalog/commercial-identity.test.ts lib/catalog/master-catalog.test.ts`

| Suite | Resultado |
|---|---|
| `commercial-identity.test.ts` | 13 PASS, 0 FAIL |
| `master-catalog.test.ts` | 3 PASS, 0 FAIL |

Cubren: 100 FF-GEN intactos, CN idempotente, dos presentaciones de un mismo `nregistro`, dos farmacias con precios 4,50 y 6,00, aislamiento de lectura entre farmacias en el repositorio, UNKNOWN/OTC/PRESCRIPTION fuera del flujo, candado de parafarmacia, trazabilidad y conflicto, y que el SQL de 107 no altera `pharmacy_products`, no reescribe el maestro genérico y no menciona las RPC de kiosko ni QR.

### Integración en `farmafacil_cima_a1` — PASS

`scripts/catalog-a1-isolated/assert.sql` terminó con código 0. Después del `ROLLBACK` la base quedó con 100 `FF-GEN`, 0 referencias y 0 vínculos.

Comprobado en esa sesión:

1. Los 100 `FF-GEN` siguen ahí antes, durante y después.
2. El mismo CN `700693` devuelve el mismo UUID.
3. El CN `700700` con el mismo `nregistro` `42956` es otra referencia y el mismo medicamento.
4. No aparece ningún identificador `ean` ni `gtin`.
5. `ff_catalog_commercial_flow_allowed` es false para OTC, UNKNOWN y parafarmacia.
6. Publicar UNKNOWN viola el check.
7. Publicar parafarmacia aunque se intente conceder el permiso jurídico viola el candado.
8. `customer_visible = true` termina en `commercial_flow_blocked` (`42501`).
9. Hay hecho de fuente para el alta.
10. La farmacia A lee su referencia vinculada y no lee el vínculo de la farmacia B.
11. Los precios 4,50 y 6,00 siguen en filas distintas de `pharmacy_products`.

### No ejecutado, a propósito

| Prueba | Resultado | Motivo |
|---|---|---|
| E2E de kiosko o QR | No ejecutada | Tocaría staging o el flujo que esta fase no puede cambiar |
| Suite Playwright | No ejecutada | El proyecto de pruebas apunta a entornos compartidos |
| Aplicación en el puerto 3080 | No arrancada | No hacía falta para el esquema y el puerto se dejó libre |
| Importación de las 20.613 presentaciones | No ejecutada | Reservada a la fase A.2 |

## 8. Compatibilidad

| Pieza | Efecto |
|---|---|
| 100 `FF-GEN` y modo `generic` | Sin cambios de datos ni de proyección |
| Catálogos `own` e importador Excel | Sin cambios de código. El CN de 6–7 dígitos sigue sin guardarse como EAN en el importador ya existente |
| Taxonomía 26 + pendiente | Sin cambios. `family_label` de la referencia es texto de origen, no sustituye `ff_catalog_categories` |
| Permisos de owner, admin, farmacéutico y empleado | Las claves de permiso no se reasignan |
| Kiosko, QR, pedidos y pagos | Archivos y funciones actuales sin editar |
| Precios, stock y promociones de farmacia | Siguen fuera de la identidad |
| Ramas ajenas | No fusionadas |

## 9. Conflictos pendientes

- `feature/catalogo-maestro-sa-move` no es antepasado de esta rama. El traslado a `/catalogo` ya está en la base por otro camino. Mergear aquel commit repetiría el move de la pantalla.
- `feat/catalog-taxonomy-import-b` ya está contenida en la base. Su SQL 089/090 sigue chocando de número con las migraciones de launch seats y de email. 107 no depende de que 089 esté aplicada: no añade columnas a `pharmacy_products`.
- El directorio original sigue en `main` local, por detrás de `origin/main`, con cambios sin commit. No se han copiado.
- `integration/farmafacil-staging-2026-11-24` puede haber avanzado después de `c6b76fd`. Esta rama no se ha rebasado.
- Las cinco RPC de la sección 5 hay que cablearlas en una fase autorizada antes de que un producto enlazado pueda aparecer en un pedido. Hoy el candado impide la visibilidad, y esas RPC todavía no consultan la capa nueva.
- El arnés de Postgres no reproduce la RLS histórica de `pharmacy_products`. El aislamiento comprobado en SQL es el de `ff_pharmacy_catalog_bindings` y el de la referencia. El precio distinto se comprueba porque vive en dos filas.

## 10. Git

Directorio original: sigue en `main`.

Worktree, commits de esta fase:

| Commit | Mensaje |
|---|---|
| `12645b3` | `docs(catalog): diagnóstico A.0 del maestro y de CIMA` |
| `ea62544` | `feat(catalog): identidad comercial aislada del maestro genérico` |
| El commit de este documento | `docs(catalog): arquitectura A.1 de la identidad comercial` |

No hay push ni merge.

## 11. Cómo reproducir el entorno

Desde el worktree, con Docker en marcha y el puerto 54540 libre. No reutiliza los contenedores de las otras ramas.

```bash
docker run -d --name ff-cima-catalog-a1 --restart no \
  -e POSTGRES_PASSWORD=ff_cima_a1_local_only \
  -e POSTGRES_DB=farmafacil_cima_a1 \
  -p 127.0.0.1:54540:5432 \
  postgres:16-alpine

docker exec ff-cima-catalog-a1 \
  psql -U postgres -d farmafacil_cima_a1 \
  -c "select current_database();"

docker exec -i ff-cima-catalog-a1 \
  psql -U postgres -d farmafacil_cima_a1 -v ON_ERROR_STOP=1 \
  < scripts/catalog-a1-isolated/bootstrap.sql

docker exec -i ff-cima-catalog-a1 \
  psql -U postgres -d farmafacil_cima_a1 -v ON_ERROR_STOP=1 \
  < supabase/migrations/107_catalog_commercial_identity_v1.sql

docker exec -i ff-cima-catalog-a1 \
  psql -U postgres -d farmafacil_cima_a1 -v ON_ERROR_STOP=1 \
  < scripts/catalog-a1-isolated/assert.sql

npm run test:commercial-identity
npm run test:master-catalog
```

Hay que abortar si `current_database()` no es `farmafacil_cima_a1`. La contraseña solo vive en ese contenedor local.

Para parar únicamente esta base, sin tocar las demás:

```bash
docker stop ff-cima-catalog-a1
```

## 12. Preparación de la fase A.2

A.2 puede importar CIMA cuando se autorice. Esta fase le deja:

- Alta idempotente por CN y medicamento padre por `nregistro`.
- Hechos de fuente con hash para no duplicar la misma observación.
- Clase `OTC` / `PRESCRIPTION` / `UNKNOWN` separada de la comercialización.
- Candado de publicación y de licencia de imagen.
- Una base local ya identificada, distinta de staging y de producción.

A.2 no debería:

- Arrancar por las cinco RPC del kiosko y del QR. Primero la carga en `farmafacil_cima_a1`.
- Copiar thumbnails ni PDF.
- Marcar `commercial_cleared` ni `legal_publication_grant`.
- Tratar los 16.142 medicamentos como si fueran las 20.613 presentaciones.
- Lanzar un cron ni un despliegue.

La carga razonable, cuando se autorice, son las 104 páginas de `presentaciones?comerc=1` y las 81 de `medicamentos?comerc=1`, con cursor, en esta misma base aislada. El filtro `receta` de presentaciones no sirve: la clase sale del campo `receta` de cada fila o de la ficha del medicamento.

## 13. Criterios de aceptación

| # | Criterio | Resultado |
|---|---|---|
| 1 | Los 100 FF-GEN permanecen | PASS en artefacto local y en `farmafacil_cima_a1` |
| 2 | Una referencia en varias farmacias | PASS en repositorio y en SQL |
| 3 | Precio y stock propios | PASS (4,50/3 y 6,00/20) |
| 4 | El mismo identificador no duplica | PASS para el CN |
| 5 | Dos presentaciones, un medicamento | PASS (`700693` y `700700`, `nregistro` `42956`) |
| 6 | UNKNOWN no se publica | PASS (check de base y test) |
| 7 | Los medicamentos no entran en el flujo comercial | PASS en la capa nueva (`commercial_flow_allowed` false y visibilidad rechazada). Las RPC antiguas no se han cableado y tampoco se han modificado |
| 8 | Trazabilidad de fuentes | PASS (hecho `cima` y conflicto con Excel) |
| 9 | RLS entre farmacias | PASS en vínculos y referencias de la base aislada |
| 10 | No se rompe lo existente | PASS en el sentido de que no hay diff sobre kiosko, QR, permisos ni `pharmacy_products`. No se ha vuelto a lanzar el E2E de staging |
| 11 | Sin staging ni producción | PASS. Base `farmafacil_cima_a1` en `127.0.0.1:54540` |
