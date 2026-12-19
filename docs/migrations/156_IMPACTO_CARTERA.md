# Impacto de la migración 156 — cartera comercial

Fecha: 19/12/2026. Entorno previsto: STAGING `dazfdcjscnpfvhcyjddt`. Producción queda fuera.

## Qué crea

- Permiso `platform.commercial_portfolio.manage`, concedido solo a `PLATFORM_SUPERADMIN`.
- Tablas nuevas: cuentas, contactos, consentimientos, solicitudes y eventos.
- Función `ff_portfolio_ingest_public_request`.

## Qué no toca

- No modifica filas de `pharmacies`, memberships, trials ni entitlements.
- No reutiliza los números 107–155.
- No borra datos existentes.
- STAGING tenía 11 farmacias y ningún rol `SuperAdmin Comercial` antes de aplicar. Los roles presentes eran `PLATFORM_SUPERADMIN` y `PLATFORM_SUPPORT`.

## Duplicados

- Un CIF/NIF repetido reutiliza la misma oportunidad.
- El mismo nombre de farmacia y el mismo email reutilizan la oportunidad y el contacto.
- Un email compartido por varias oportunidades no las fusiona.
- Repetir la misma solicitud (email, instante y mensaje) no crea otra fila.

## Aplicación

Aplicada en STAGING el 19/12/2026. La prueba de humo se ejecutó dentro de una transacción y se revirtió: 2 oportunidades, 2 contactos, 3 solicitudes, 11 farmacias, permiso solo en `PLATFORM_SUPERADMIN`. Después del rollback la cartera quedó vacía.
