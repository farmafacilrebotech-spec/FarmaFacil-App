# Inventario de producción para la migración 154

Fecha: 19/12/2026. Solo lectura. **154 no está aplicada en producción.**

## Farmacias con módulo `assistant_ai`

| Farmacia | ID | Entitlement | Caducidad entitlement | Config | Cupo | Consumo |
|---|---|---|---|---|---|---|
| Farmacia Integral | `745cfe0e-d371-4189-8864-ff576e76ccde` | trial | 2027-01-02 20:47:28+00 | `mode: demo` | 50 | 0 filas |

Ninguna otra farmacia de producción tiene entitlement `assistant_ai`.

## Piloto comercial `ai_personalized`

Solo Farmacia Integral: estado `active`, caducidad 2027-01-02 20:47:28+00.

## Farmacia Aurelia

- ID: `82b2bfde-f7e2-4ae8-9ee0-6b11df24400e`
- Sin módulo `assistant_ai`
- Runtime actual: `module_disabled`
- Piloto comercial `general` hasta 2026-12-31 17:30:20+00
- Aplicar 154 **no** le concede asistente ni acceso inesperado

## Efecto previsto de 154, si se autoriza

- Integral pasaría de `demo` a `trial_personalized` mientras el piloto y el entitlement sigan vigentes.
- No se reescriben fechas, cupos, consumo ni `config.mode`.
- No se usa `activate_contracted`.
- Al vencer o cancelarse el piloto `ai_personalized`, el runtime devolverá `trial_expired` y `begin_turn` no incrementará consumo, salvo entitlement contratado válido e independiente.
- Una farmacia demo que nunca tuvo piloto `ai_personalized` seguiría en demo.

## Runtime actual, sin 154

- Integral: `ok` / `demo`
- Aurelia: `module_disabled`
