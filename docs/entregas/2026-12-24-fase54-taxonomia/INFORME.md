# Fase 5.3 en STAGING y fase 5.4 en local

Actualizado el 26/12/2026. Sustituye a la versión anterior de este informe, que daba por correctos datos del árbol que no lo eran.

## Entornos

- STAGING: `dpl_3Ee6GacfHYjTvfwdnXcCbSNdSkcv` · https://farmafacil-staging.vercel.app · migración 193 aplicada.
- Producción: `dpl_3eCrDnHtRVFn1uHeXjn74JWeurUt` · sin cambios.
- Fase 5.4: solo local, rama `fix/fase54-taxonomia-aprendizaje-20261224`. Migración 194 sin aplicar.

## Datos conservados en STAGING

46.771 referencias (0 con `category_id`), 100 FF-GEN, 27 categorías (26 y la de pendientes), 5 subcategorías activas, Dermmia con 31 referencias y 0 aprobadas, Sweet con 17 aprobadas.

## Taxonomía

Excel: `taxonomia-completa-26-categorias.xlsx`.

| Estado | Tipos de producto |
| --- | ---: |
| Actual, en el mismo sitio | 88 |
| Actual, con cambio de sitio propuesto | 12 |
| Propuesto | 205 |
| Total | 305 |

- Los 100 tipos actuales aparecen una sola vez. «Actual» significa que está en el Maestro de 100 tipos, no que exista en la base de datos.
- En la base de datos solo existen 5 subcategorías. La hoja «Ya en base de datos» indica su sitio propuesto.
- Los 12 cambios de sitio: lactancia y maternidad (3), repelentes (2), higiene menstrual (4), salud sexual (2) y exfoliante facial suave (1).
- La hoja «Decisiones» reúne 13 parejas de tipos parecidos que debe resolver Pilar.
- Nada del árbol se ha creado en la base de datos.

## Correcciones manuales y reglas

1. Al cambiar la clasificación de un producto en la revisión, se guarda el valor anterior y el nuevo, producto, marca, laboratorio, evidencia, autor y fecha.
2. La corrección no crea ninguna regla. El SuperAdmin puede proponerla para un producto, gama, marca, laboratorio o de forma general.
3. Marca, laboratorio y general exigen indicar palabras del nombre, para que una regla no clasifique toda una marca. La general exige además un motivo.
4. Solo se aplican las reglas aprobadas, en importaciones posteriores o al volver a enriquecer. No cambian un valor validado por una persona ni un medicamento excluido.
5. Si dos reglas del mismo alcance se contradicen, no se aplica ninguna.
6. Las reglas se pueden desactivar, reactivar y revertir. Revertir una regla no cambia los productos ya clasificados hasta que se vuelve a enriquecer la importación.

Necesita la migración 194. Sin ella, la aplicación funciona como en la 5.3 y la pantalla de reglas indica que falta.

También se ha corregido un fallo previo: los cambios de clasificación en bloque no quedaban marcados como validados y un enriquecimiento posterior podía sobrescribirlos.

## Ficha de producto

Pantalla de solo lectura, con enlace «Ver ficha» en la revisión de cada importación. Separa los bloques, normaliza la presentación, quita repetidos y muestra «No documentado» cuando falta un dato. El bloque de historial todavía no recibe datos.

## Maestro: plan de clasificación, no ejecutado

| Grupo | Referencias | Método |
| --- | ---: | --- |
| Receta ordinaria | 26.886 | Clase de CIMA, uso interno |
| Receta con condiciones especiales | 12.260 | Condiciones de CIMA, uso interno |
| Efectos y accesorios SNS | 4.675 | Familia del nomenclátor |
| Sin receta | 2.950 | Clase de CIMA, uso interno |
| Total | 46.771 | |

1. **Accesorios SNS.** Sus 114 familias ya tienen correspondencia calculada: 110 familias (4.670 referencias) tienen un sitio único y 4 familias (5 referencias) van a revisión humana. Hay que revisar 114 filas, no 4.675. Hoja «Familias SNS».
2. **Medicamentos (42.096).** Se conserva la clase oficial. Falta decidir con qué criterio se agrupan internamente; ATC es la opción natural.
3. **Reglas validadas**, cuando exista la 194.
4. **IA.** Hoy no hay ninguna referencia que la necesite: coste 0 €.
5. **Revisión humana** de excepciones y de cualquier publicación.

El tiempo de proceso se medirá en una prueba con una familia pequeña antes de seguir. Las horas que daba la versión anterior no tenían base y se han retirado.

Reversión: guardar valor anterior, lote, autor y fecha en cada asignación, y deshacer por lote. Ese registro por lote está por construir y es condición previa. No se borran referencias ni FF-GEN.

## Dermmia

31 referencias, 0 aprobadas. 13 se calculan como correctas, 14 sin subcategoría y 4 dudosas.

- **Sin subcategoría:** AG3 Intense Supreme, Capix Reactive Hair, Crema Age Control, Gel Post Laser, Hair Control, Hair Control Intensive, Hair Nutrition, Hair Nutrition Maternity, Inmunostar, Intense Antiaging, Intense Regeneration, Rejuvenecete-C-T-P, Skin Cell Nutrition, Skin Cell Proteccion.
- **Dudosas:** Crema Equal Día, Delicat Nutrition, Lumiere Boost, Renewal Skin.
- **Complementos sin finalidad documentada:** Inmunostar, Intense Regeneration, Rejuvenecete-C-T-P. Hay que pedirla al laboratorio.
- **Lumiere Seboregulating:** hidratante para piel mixta o grasa es compatible con «hidratar y regular el exceso de sebo».
- **Pure Scrub:** está como exfoliante facial, pero su texto no dice en qué zona se usa. Hay que confirmarlo.
- **Calculadas como correctas, pero a revisar:** Renewal Cleansing Gel (documentado para piel mixta o grasa, clasificado para normal o seca) y Ampollas Equal (documentadas para tono y manchas, clasificadas como sérum hidratante).

**Seguridad.** Hair Nutrition Maternity tiene como modo de empleo «usarlo durante el embarazo o la lactancia». El original pide consultar antes a un profesional. La causa está corregida en la 5.4, pero el dato de STAGING sigue igual: hay que corregirlo a mano antes de aprobar.

**Revisión futura con IA, no ejecutada.** Las 31 referencias, incluidos los campos rellenados automáticamente. Mostraría valor actual, propuesta y evidencia, sin sobrescribir nada. Requiere autorización del laboratorio y de Pilar. Coste según la tarifa configurada: unos 0,004 €, con un máximo de unos 0,013 €.

## Medicamentos

Se conservan todas las referencias. La clase procede de AEMPS/CIMA por presentación; la IA no la asigna.

**Cómo se bloquean hoy.** `lib/catalog/public-catalog-eligibility.ts` excluye por estado de clasificación y por el nombre del producto. La solicitud pública lo repite en la base de datos (migración 126) y el asistente bloquea consultas clínicas y compras con receta. Esta comprobación pública no consulta la clase de CIMA.

**Cambios necesarios antes de abrir cualquier circuito, tras la validación jurídica:**

1. Vincular el producto de cada farmacia con su presentación por CN y usar la clase oficial, no el nombre.
2. Configuración por farmacia, canal (kiosko, QR, aplicación), clase y función (visibilidad, disponibilidad, solicitud, precio, pago anticipado, validación farmacéutica, receta, dispensación presencial). Cerrada por defecto y comprobada en la base de datos.
3. Estados de pedido para validación farmacéutica y comprobación de receta, con autor y fecha.
4. Pago separado de la solicitud, para no cobrar antes de validar.
5. Reglas propias del asistente y del buscador por clase.
6. Bloqueo automático si CIMA cambia la clase o suspende la presentación.

`medicine-channel-policy.ts` recoge esa matriz como diseño. Ningún circuito la usa.

## Comprobaciones

- Pruebas: 1.421 en la 5.4, 1.397 correctas y 24 fallidas. Las mismas 24 fallan en la 5.3. En el catálogo se deben a archivos que buscan migraciones con numeración antigua.
- Tipos y compilación: correctos.
- Migración 194 y su reversión: probadas en una base local desechable. La propietaria de farmacia y el usuario anónimo no pueden leer ni escribir.
- HTTP: STAGING y producción responden. Las páginas privadas piden iniciar sesión.

**Sin comprobar:** guardar una corrección y verla aplicada en una importación completa (hace falta la 194), el aspecto de las pantallas de la 5.4, rechazar una propuesta en STAGING y las respuestas del asistente. La edición de una propuesta ya guardada no existe en la 5.3.

## Respaldos en GitHub

- STAGING anterior a la 5.3: `backup/staging-dpl-hXKgMres-20261224` (`3f5d9cf`).
- 5.3: `fix/fase53-taxonomia-maestro-20261223` (`9834be3`).
- 5.4: `fix/fase54-taxonomia-aprendizaje-20261224`.
- Base de datos: solo recuentos y esquema de taxonomía previos a la 193. No es una copia completa.
