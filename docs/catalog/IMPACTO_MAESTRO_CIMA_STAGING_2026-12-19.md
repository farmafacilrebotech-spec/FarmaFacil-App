# Maestro CIMA — impacto antes de integrar en STAGING

Fecha: 19/12/2026. Rama recuperada: `feature/catalogo-maestro-cima` en `8c24d69`. Base de integración: árbol desplegado en STAGING, commit local `42b194a`.

## Colisiones

La punta de STAGING llega a la migración 155. No existe la 153. Los números del Maestro chocan con migraciones ya presentes:

| Número del Maestro | Uso actual en STAGING |
| --- | --- |
| 107 | `107_price_pending_closed_orders_corrective_v1.sql` |
| 108 | `108_public_order_returns_on_access_token_v1.sql` |
| 119 | `119_assistant_customer_portal_channel_stt_v1.sql` |

109–118 también están ocupados por migraciones posteriores del producto. El primer número libre, después de la cartera 156, es 157.

## Por qué no se aplica todavía

- Las copias de `supabase/prepared/catalog-master/` rechazan el proyecto de STAGING y exigen una autorización de sesión que esta fase no abre.
- `STAGING_INTEGRATION_OPEN` sigue en falso.
- La carga autorizada ocupa unos 417 MB. El espacio libre de STAGING no se ha medido en esta pasada.
- Las migraciones originales 107–119 se niegan a ejecutarse fuera de `farmafacil_cima_a1`. La 118 original da de alta marcas sintéticas y no debe aplicarse.
- El código del Maestro no está en el árbol desplegado de STAGING. Traerlo exige un bloque propio, separado de la cartera.

## Condiciones que se conservan

- No publicar medicamentos en el catálogo público.
- No incorporar la sesión Hefame ni datos sintéticos.
- Fotografías solo si `license_status = commercial_cleared`. Hoy no hay ninguna.
- Automatización, programaciones e IA de catálogo permanecen apagadas.
- Trazabilidad, clasificación y derechos de fuente se mantienen en la rama local.

## Decisión

El bloque CIMA no supera las comprobaciones de integración. No se aplica ninguna migración del Maestro y no se despliega en STAGING. La cartera puede seguir por separado.
