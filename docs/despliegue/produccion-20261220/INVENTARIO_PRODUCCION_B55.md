# Inventario de producción — B55 teclado del kiosko, 20/12/2026

Fecha de comprobación: 20/12/2026, noche.

Este inventario no autoriza ningún despliegue adicional. La aceptación física en KSK-0001 / Farmacia Integral queda pendiente de la comprobación de Pilar, tras recargar la aplicación web.

## Producción vigente

| Dato | Valor |
|---|---|
| Alias | `https://app.farmafacil.solutions` |
| Despliegue | `dpl_6BGg3gLzodEDtQNyFeTTagmV8ZGR` |
| URL del despliegue | `https://farmafacil-mr878mb21-pilars-projects-4b376277.vercel.app` |
| Estado | READY, origen CLI, alias de producción |
| Build info | `production · dpl_6BGg` |
| Base inmediata anterior | B56 `6eb8b1d` / `dpl_CPqEBVcfST5RJnKeufGhdbT86yCo` |
| Primer B55 de esta noche | `dpl_F2nYgxPnpCZdYLNCms5Fn5vmnJF1` |
| Migraciones de producción | 153, 154, 155 y 157. Este bloque no aplica migraciones. La 156 sigue fuera de producción |

El árbol publicado parte de la producción B56 y añade solo la corrección B55 del teclado. No incluye Cartera ni Maestro CIMA. `/cartera` en producción responde 404.

## Qué queda publicado

- El kiosko reserva espacio cuando el teclado Android se superpone sin redimensionar el WebView a pantalla completa.
- El recorte también fija `minHeight`, porque `min-h-[100dvh]` impedía que el compositor subiera.
- El micrófono del kiosko sigue oculto. El campo usa `Escribe tu consulta…`.
- `ASSISTANT_KIOSK_VOICE_DICTATION` permanece apagado. `ASSISTANT_VOICE_DICTATION=on` sigue activo en el área cliente.
- No requiere actualizar la APK 0.2.18. Hay que recargar la aplicación web en la tablet.

## Recuperación

1. Reasignar el alias de producción a `dpl_CPqEBVcfST5RJnKeufGhdbT86yCo` (B56) o, si solo hay que retirar el ajuste de `minHeight`, a `dpl_F2nYgxPnpCZdYLNCms5Fn5vmnJF1`.
2. No usar force push sobre `main`.
3. No desplegar STAGING, cartera comercial, migración 156 ni Maestro CIMA sobre producción.

## STAGING

| Dato | Valor |
|---|---|
| Alias | `https://farmafacil-staging.vercel.app` |
| Despliegue | `dpl_3cLqHUz859Uv48KEtow5Xx6em9kb` |
| Build info | `staging · dpl_3cLq` |
| Cartera | Sigue en `https://farmafacil-staging.vercel.app/cartera` |

STAGING recibió solo el mismo ajuste de teclado sobre el árbol que ya tenía Cartera. Los datos de STAGING y producción no se han mezclado.

## Kiosko físico

`FARMACIA INTEGRAL`, vinculado el 19/12/2026, permanece activo. No se ha desvinculado. El dispositivo temporal `Verificacion B55` quedó revocado el 20/12/2026. La aceptación física en KSK-0001 sigue pendiente de Pilar, tras recargar la aplicación web.
