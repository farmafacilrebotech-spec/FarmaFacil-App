# P22 — Recuperación del código y de la migración 158

Este procedimiento no se ejecuta sin autorización expresa de Pilar.
No usar force push sobre `main`.
No desplegar Cartera, migración 156 ni Maestro CIMA en producción.
No aplicar ningún DOWN mientras el piloto siga usando el esquema actual, salvo autorización.

Hay dos migraciones distintas numeradas 158. Hay que nombrar el archivo, no solo el número.

| Nombre | Archivo | Dónde está el código |
|---|---|---|
| 158 de consultas digitales | `158_assistant_pharmacist_consult_ai_plan_v1.sql` | `dpl_Gmqc` y `dpl_2teH` |
| 158 de P05/B45 | `158_staff_orders_manage_and_assignment_v1.sql` | `dpl_HdBd` |

## 1. Recuperar solo el código

El alias de producción se reasigna al despliegue READY elegido. Eso no revierte la base de datos.

1. Confirmar el alias actual:

```bash
curl -sS https://app.farmafacil.solutions/api/build-info
```

2. Confirmar que el despliegue destino sigue READY.

3. Reasignar el alias, solo con autorización:

```bash
vercel alias set <url-del-despliegue> app.farmafacil.solutions --scope pilars-projects-4b376277
```

Destinos de código ya publicados:

| Objetivo | Despliegue | URL |
|---|---|---|
| Consultas digitales, B55, B56, sin P05/B45 | `dpl_GmqcxyEjdhkmHtP6SNM6Ajab1p1y` | `https://farmafacil-pdqf37bdl-pilars-projects-4b376277.vercel.app` |
| Consultas + P05/B45 + búsqueda por marca | `dpl_2teHDnvV33MqTEpCN8VaS3uHKbmX` | `https://farmafacil-p90bt4stj-pilars-projects-4b376277.vercel.app` |
| Producción vigente en esta comprobación | `dpl_HdBdRr4cwwTj83diSb2wTnTSzfkv` | `https://farmafacil-qho2b4mie-pilars-projects-4b376277.vercel.app` |

4. Volver a leer `build-info` y comprobar `/cartera` = 404.

5. Si hace falta reconstruir el código desde GitHub, clonar la rama de la tabla de correspondencia y desplegar ese árbol. No desplegar `main` sucio.

Ramas:

- `backup/produccion-dpl-Gmqc-20261220`
- `backup/produccion-dpl-2teH-20261220`
- `backup/produccion-dpl-HdBd-20261220`

## 2. Recuperar la migración 158 de consultas digitales

Archivo de aplicación, presente en las ramas de `dpl_Gmqc` y `dpl_2teH`:

`supabase/migrations/158_assistant_pharmacist_consult_ai_plan_v1.sql`

Archivo de reversión:

`docs/despliegue/consulta-ia-piloto-20261220/158_DOWN.sql`

Copias previas de funciones y flags:

`docs/despliegue/consulta-ia-piloto-20261220/backup/`

La reversión restaura funciones y flags. No borra el historial de consultas. Usa la tabla `public._ff_158_consult_backup`. En esta comprobación esa tabla sigue existiendo en producción.

Orden seguro, solo con autorización:

1. Recuperar primero el código que debe quedar en el alias.
2. Si el código recuperado es `dpl_Gmqc` o `dpl_2teH`, no hace falta reaplicar la 158 de consultas: el esquema ya está aplicado.
3. Ejecutar `158_DOWN.sql` solo si hay que retirar el comportamiento de consultas del plan IA.
4. No borrar `_ff_158_consult_backup` antes de terminar la reversión: el DOWN la usa y después la elimina.
5. No tocar pedidos, productos ni historiales de clientes para revertir.

Si el alias sigue en `dpl_HdBd`, el código no incluye el archivo de la 158 de consultas. El esquema de consultas puede seguir aplicado. Recuperar consultas digitales exige volver a un código que las contenga (`dpl_Gmqc` o `dpl_2teH`), no reaplicar a ciegas la migración de P05.

## 3. Recuperar P05 y B45, si se autoriza

P05/B45 no forman parte de `dpl_Gmqc`.

- Código con P05/B45 y consultas: `dpl_2teH`
- Código vigente con P05/B45 y sin el árbol de consultas: `dpl_HdBd`
- Reversión de permiso STAFF `orders.manage`: `docs/despliegue/p05-b45-20261220/159_DOWN.sql` en la rama de `dpl_2teH`

Ese DOWN no borra columnas ni historial de asignación. No modifica pedidos.

La migración vigente `159_hide_order_assignment_from_customers_v1.sql` revoca al cliente la lectura de `assigned_to`, `assigned_at` y `assigned_by`. Revertirla exige autorización aparte.

## 4. Qué no hacer

- No force-push a `main`
- No aplicar la 156 de Cartera en producción
- No importar Maestro CIMA
- No mezclar Cartera o CIMA en una recuperación de código
- No usar el `main` local atrasado como fuente
