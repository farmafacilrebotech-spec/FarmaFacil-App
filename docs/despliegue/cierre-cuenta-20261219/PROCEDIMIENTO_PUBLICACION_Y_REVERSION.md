# Procedimiento de publicación y reversión — cierre 19/12/2026

Estado: preparado. **No ejecutar en producción hasta autorización expresa de Pilar.**
No promocionar el alias completo de STAGING.
No sustituir las imágenes de producción.

Producción actual: `https://app.farmafacil.solutions` · deploy `dpl_8CKAzQCvfWZV8b93Khugro5Uu4UD`.
STAGING actual: `https://farmafacil-staging.vercel.app` · deploy `dpl_CKAJFqNrRTGxyao5HVhRe7MBNqQi`.

Ubicaciones persistentes:

- STAGING validado: `.worktrees/cierre-staging-cuenta-20261219`
- Candidato A: `.worktrees/candidato-prod-bloque-a-20261219`
- Candidato B: `.worktrees/candidato-prod-bloque-b-20261219`
- Copias SQL: `docs/despliegue/cierre-cuenta-20261219/`

No desplegar `/tmp`, `main` sucio ni `.worktrees/cierre-cliente-ia-20261219`.

## Compatibilidad con el código publicado

El código actual de producción (`dpl_8CKAzQCvfWZV8b93Khugro5Uu4UD`) no tiene 153, 154 ni 155 profesional.

- 155 crea `ff_pharmacy_catalog_list_v1`. El código actual no la usa. Aplicar 155 antes o junto al bloque A es compatible.
- 154 cambia el runtime del asistente. El código actual ya llama a esas RPC. Aplicar 154 sin publicar el código del asistente cambiaría el modo de Integral a `trial_personalized` en el runtime, pero el canal web de producción seguiría apagado por flags. Aun así, 154 queda pendiente de autorización final.
- 153 concede UPDATE de columnas de perfil. El código actual de producción no puede guardar el perfil porque authenticated no tiene UPDATE. Publicar el bloque B **sin** 153 dejaría el guardado de perfil fallando. Aplicar 153 **antes** de publicar B.

Orden de migraciones entre bloques: 153, 155 y 154 son independientes entre sí. El número 153 es menor, pero no es prerrequisito de 154/155. Cada bloque aplica solo su migración.

No mezclar A y B en el mismo despliegue.

## Bloque A — catálogo, dashboard, asistente IA, 154 y 155

Candidato: `.worktrees/candidato-prod-bloque-a-20261219`
Imagen `tubo.svg`: 534129 bytes.
Incluye 154 parcheada y 155. No incluye 153, recuperación, perfil, direcciones ni botón Instalar.

### Publicación, si se autoriza

1. Confirmar alias de producción = `dpl_8CKAzQCvfWZV8b93Khugro5Uu4UD`.
2. Confirmar `tubo.svg` de producción = 534129 bytes.
3. Volver a volcar las funciones actuales de producción a `backup-produccion/`.
4. Aplicar `155_pharmacy_catalog_search_unaccent_v1.sql` en producción.
5. Publicar el candidato A en `farmafacil-app`. No usar `--prebuilt` de STAGING.
6. No aplicar 154 en este paso, salvo autorización expresa del piloto personalizado.
7. Si se autoriza 154: aplicarla **después** de 155. No reescribir entitlements. Confirmar Aurelia sigue `module_disabled`. Confirmar Integral pasa a `trial_personalized` solo si el piloto sigue vigente.
8. No activar flags ni consumir OpenAI en este paso.

### Reversión A

1. Reasignar el alias de producción a `dpl_8CKAzQCvfWZV8b93Khugro5Uu4UD`.
2. Restaurar funciones desde `backup-produccion/`.
3. 155 puede permanecer: el código anterior no la usa.
4. Verificar imágenes, login, catálogo público y que Aurelia e Integral no han cambiado de datos.

## Bloque B — autenticación, perfil, direcciones, PWA y 153

Candidato: `.worktrees/candidato-prod-bloque-b-20261219`
Imagen `tubo.svg`: 534129 bytes.
Parte del código actual de producción más el cierre de cuenta. No incluye 154, 155, catálogo profesional ni ilustraciones rechazadas.

### Publicación, si se autoriza

1. Confirmar alias de producción vigente. Si A ya se publicó, B debe rebasarse sobre A; no publicar B antiguo encima de A.
2. Aplicar `153_profiles_update_own_grant_v1.sql` en producción.
3. Verificar: authenticated puede UPDATE de nombre, apellidos, teléfono y consentimiento; no puede UPDATE de email, `account_kind`, `is_active` ni `id`.
4. Publicar el candidato B en `farmafacil-app`.
5. Validar recuperación profesional, bucle de reset cliente, perfil, direcciones e Instalar FarmaFácil.

### Reversión B

1. Reasignar el alias al deploy anterior a B.
2. Ejecutar `153_DOWN.sql` en modo producción: retirar UPDATE de profiles a authenticated.
3. El código anterior volverá a no poder guardar el perfil, igual que ahora.

## Si A y B se autorizan por separado

Publicar primero el bloque autorizado. El segundo candidato debe reconstruirse sobre el código ya publicado, conservando imágenes de producción. No publicar B encima de A ni A encima de B sin esa reconstrucción.

## Prohibiciones

- No publicar APK.
- No importar Maestro CIMA.
- No tocar pedidos, cobros, inventario ni pilotos históricos.
- No modificar Farmacia Aurelia.
- No activar flags de producción en este procedimiento.
