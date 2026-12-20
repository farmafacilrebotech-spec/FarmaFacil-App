# Propuesta de rama principal fiable — 20/12/2026

Esta propuesta no se ejecuta en esta consolidación. No mueve `main`, no fusiona historias y no hace force push.

## Situación

- La producción vigente es `bee3dd697ce1fb49f8fe64b22f4a6b735ea0defb`, desplegada por CLI en `dpl_GgZtyH6UuYUUTQKj3kwJ4qnMLzV8`.
- Ese código está respaldado en `release/produccion-b54-dictado-20261220` y `fix/b54-dictado-kiosko-20261220`.
- `origin/main` es `53e0512`. No comparte ancestro con producción.
- El `main` local es `d07cc1b`, sucio, y no describe producción.
- GitHub sigue usando `main` como rama por defecto, aunque producción no sale de ahí.

Cualquier merge de `origin/main` o del `main` local sobre el árbol publicado mezclaría historias incompatibles y podría retirar funcionalidad viva.

## Propuesta

1. Conservar `origin/main` y el `main` local exactamente como están. Quedan como archivo de la historia antigua de GitHub.
2. Conservar todas las ramas `release/produccion-*` y los tags de versión como puntos de recuperación.
3. Cuando Pilar lo autorice, crear la rama `produccion` apuntando a `bee3dd6`, sin reescribir commits.
4. Pedir después, también con autorización expresa, que GitHub use `produccion` como rama por defecto.
5. A partir de ese momento, cada bloque nuevo debe nacer de `produccion` actualizada, seguir LOCAL → STAGING → VALIDACIÓN → PRODUCCIÓN y respaldarse en remoto.
6. No incorporar `origin/main` a `produccion`. Si algún día hiciera falta un archivo histórico, se consulta `main`; no se fusiona.
7. No borrar ramas ni worktrees en este paso. La limpieza, si se decide, será un inventario posterior y autorizado.

## Qué no hacer

- Force push a `main` o a `produccion`.
- Reset de `main` al código de producción.
- Merge de cartera, CIMA, árboles sucios o `origin/main` para «poner al día» la rama principal.
- Tomar el `main` local sucio como base de integración.

## Orden sugerido, pendiente de autorización

1. Confirmar tags y rama documental, ya preparados en esta consolidación.
2. Autorizar la creación de `produccion` en `bee3dd6`.
3. Autorizar el cambio de rama por defecto en GitHub.
4. Dejar `main` intacta y visible como historia anterior.
5. Publicar cartera solo después de su validación, en un bloque propio sobre `produccion`.
6. Retomar CIMA solo con numeración nueva y bloque separado.
