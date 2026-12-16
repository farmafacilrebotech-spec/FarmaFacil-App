# Diagnóstico — Separar compromiso contractual, facturación y forma de pago

**Fecha:** 2026-12-16  
**Entorno:** solo STAGING (diseño / diagnóstico). Sin cambios de contratos históricos ni cobros automáticos.  
**Estado:** pendiente de validación legal y de producto.

## 1. Situación actual

Hoy el modelo comercial mezcla tres conceptos distintos en campos próximos:

| Concepto | Dónde vive hoy | Efecto real |
|---|---|---|
| Periodicidad de cobro / modalidad de precio | `snapshot.interval` (`monthly` \| `annual`) | Calcula cuota software (mensual vs prepago anual con **−15 %** `saasAnnualDiscountBps`) |
| Periodicidad de facturación | `snapshot.billingPeriodicity` (opcional; a menudo = `interval`) | Texto en PDF / facturación; **no** recalcula el descuento |
| Forma de pago | `snapshot.paymentMethod` | Texto / borradores de factura; sin cobro automático |

Consecuencia: elegir «anual» implica a la vez compromiso implícito de 12 meses **y** prepago anual. No existe un compromiso anual con cobro mensual que conserve el −15 %.

La cuota de uso del kiosko ya es mensual en motor y PDF (`kioskLicenseMonthlyCents`), incluso si el software es anual.

## 2. Modelo propuesto (producto)

Separar explícitamente:

1. **Compromiso contractual**  
   - `flexible_monthly` — sin permanencia de 12 meses.  
   - `annual_12m` — compromiso de 12 meses.

2. **Periodicidad de facturación**  
   - `monthly` — factura cada mes.  
   - `annual_prepaid` — factura anual anticipada del software.

3. **Forma de pago**  
   - Transferencia / domiciliación / tarjeta / otra (sin activar cobro real en esta fase).

### Regla comercial propuesta (pendiente legal)

- El **−15 % de software** se aplica al **compromiso anual (`annual_12m`)**, aunque la facturación sea mensual.  
- La **cuota de kiosko** sigue siendo **mensual** siempre.  
- Prepago anual de software: sigue siendo compatible con compromiso anual (facturación `annual_prepaid`).  
- Compromiso flexible + facturación mensual: tarifa mensual **sin** −15 %.  
- Combinación compromiso flexible + facturación anual anticipada: **no permitida** (**COM-12**, 16/12/2026).

### Condiciones contractuales futuras (texto, no cobro automático)

- Preaviso de **30 días**.  
- Compromiso anual: en baja anticipada, **liquidación de cuotas pendientes** del periodo comprometido, conforme a condiciones contractuales aprobadas (no implementadas aún).

## 3. Matriz de coherencia (objetivo)

| Compromiso | Facturación | Descuento 15 % software | Cobro software | Cobro kiosko |
|---|---|---|---|---|
| Flexible | Mensual | No | Mensual | Mensual |
| Anual 12 m | Mensual | Sí | Mensual (cuota ya con −15 %) | Mensual |
| Anual 12 m | Anual anticipada | Sí | Anual (prepago) | Mensual |

Combinaciones válidas: **solo las tres filas anteriores**. Flexible + anual anticipada queda fuera de producto (**COM-12**).

## 4. Impacto técnico (sin implementar aún)

### Motor / tarifas (`lib/tarifas/engine.ts`)
- Hoy `calculateQuote({ interval })` acopla descuento anual y modalidad de cobro.  
- Necesario: entrada `commitment` + `billingPeriodicity` (o equivalentes).  
- El −15 % debe depender de `commitment === annual_12m`, no solo de `interval === annual`.  
- Redondeos: reutilizar `annualFromMonthly` / `applySaleSurchargeBps` sin cambiar bases de céntimos.

### Snapshot / presupuestos
- Extender `CommercialQuoteSnapshot` (p. ej. `v: 2` o campos nuevos opcionales con defaults).  
- Presupuestos históricos: seguir interpretando `interval` como hoy (compatibilidad); **no reescribir** filas guardadas.

### PDF comercial
- Mostrar compromiso, facturación y forma de pago como tres líneas.  
- Héroes según **facturación real** (no anualizar kiosko).  
- Desglose fiscal neto/IVA: permanece en SuperAdmin.

### Simulador SuperAdmin
- Controles separados compromiso / facturación.  
- Previsión económica anual y neto/IVA siguen aquí.

### Contrato / condiciones
- Plantillas de condiciones: preaviso 30 días + liquidación en baja anticipada (solo texto hasta aprobación legal).  
- No generar SEPA/cobros automáticos en esta fase.

### Facturación / invoice drafts
- Alinear conceptos de línea con facturación elegida.  
- Renovaciones y cambio de año natural (2027→2028→2029+): misma proyección de cohortes; el compromiso anual no debe «resetear» el descuento de lanzamiento por error.

### Renovaciones y año natural
- Descuentos Lanzamiento 2027 siguen por **año natural / cohorte**, independientes del compromiso.  
- Al renovar un compromiso de 12 meses a mitad de año: definir si el −15 % se prorratea o se renueva a fecha aniversario (**decisión legal/producto**).

## 5. Decisiones de producto / legales

### Cerradas
1. El −15 % de software aplica al **compromiso anual**, aunque la facturación sea mensual. (**propuesta aceptada para diseño**)  
2. **COM-12:** no se permite compromiso flexible con facturación anual anticipada. Solo las tres combinaciones de la matriz.

### Pendientes de validación legal
3. Texto exacto de preaviso 30 días y de liquidación por baja anticipada.  
4. Base de liquidación: cuotas restantes al precio contratado ¿con o sin IVA? ¿incluye kiosko?  
5. Aniversario del compromiso vs año natural para renovaciones y cohortes.  
6. ¿Migración de `interval` legacy → `commitment` + `billingPeriodicity` con defaults?  
7. Momento de activación en STAGING vs producción (solo tras OK legal).

**Nota:** esta fase no implementa la nueva facturación ni modifica contratos históricos.

## 6. Fuera de alcance de esta fase

- Modificar contratos o presupuestos históricos.  
- Cobros automáticos / pasarela.  
- Cambiar porcentajes, tarifas base o impuestos.  
- Producción.

## 7. Orden de implementación sugerido (tras OK)

1. Diseño de campos + defaults de compatibilidad.  
2. Motor: desacoplar descuento 15 % del modo de cobro.  
3. Simulador + tests de redondeo.  
4. Snapshot v2 / UI presupuestos.  
5. PDF + condiciones textuales.  
6. Facturación borrador.  
7. QA STAGING (mensual/anual × con/sin kiosko × launch/normal).
