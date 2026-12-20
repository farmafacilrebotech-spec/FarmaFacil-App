# P22 — Correspondencia entre GitHub y el código desplegado

Fecha de comprobación: 20/12/2026, noche.

Este documento no autoriza ningún despliegue, alias ni cambio de base de datos.

## Producción en el momento de la comprobación

| Dato | Valor |
|---|---|
| Alias | `https://app.farmafacil.solutions` |
| Build info | `production · dpl_HdBd` |
| Despliegue vigente | `dpl_HdBdRr4cwwTj83diSb2wTnTSzfkv` |
| URL | `https://farmafacil-qho2b4mie-pilars-projects-4b376277.vercel.app` |
| `/cartera` | 404 |
| `/cima` | 404 |

La petición P22 nombra `dpl_Gmqc` como producción vigente. En la comprobación, el alias de producción apunta a `dpl_HdBd`. `dpl_Gmqc` sigue READY y se ha respaldado como instantánea exacta.

## Instantáneas respaldadas

| Despliegue | Rama GitHub | Commit del código exacto | Archivos `src/` | Coincidencia SHA-1 |
|---|---|---|---|---|
| `dpl_GmqcxyEjdhkmHtP6SNM6Ajab1p1y` | `backup/produccion-dpl-Gmqc-20261220` | `96c1288` | 1712 | 1712 / 1712 |
| `dpl_2teHDnvV33MqTEpCN8VaS3uHKbmX` | `backup/produccion-dpl-2teH-20261220` | `e302e6d` | 1718 | 1718 / 1718 |
| `dpl_HdBdRr4cwwTj83diSb2wTnTSzfkv` | `backup/produccion-dpl-HdBd-20261220` | `58857ab` | 1700 | 1700 / 1700 |

Método: el `uid` de cada archivo de Vercel es el SHA-1 de los bytes del archivo. Se descargó el árbol completo de cada despliegue, se copió al worktree y se recalculó el SHA-1. `tsconfig.tsbuildinfo` y `next-env.d.ts` coinciden en disco y quedan fuera de Git por `.gitignore`.

`origin/main` (`53e0512`) no describe estas producciones. No se ha usado el `main` local sucio.

## Qué contiene cada instantánea

### `dpl_Gmqc`

- Migración `supabase/migrations/158_assistant_pharmacist_consult_ai_plan_v1.sql`
- Recuperación `docs/despliegue/consulta-ia-piloto-20261220/158_DOWN.sql` y copias en `backup/`
- Horario de consulta humana: `lib/assistant/pharmacy-hours.ts`
- Consultas digitales en el panel, el área cliente y el kiosko
- B55: `lib/kiosk/kiosk-keyboard-inset.ts`
- B56: `ASSISTANT_KIOSK_VOICE_DICTATION` apagado en el kiosko
- No incluye P05 ni B45: no hay `orders.manage` para STAFF en `seed.sql`, ni «Me encargo»
- No incluye la búsqueda por marca (`Vichy`, `Avène`, `ISDIN`, `La Roche-Posay`)

### `dpl_2teH`

Conserva consultas digitales, migración 158 de consultas, B55 y B56, y añade:

- Migración `159_staff_orders_manage_and_assignment_v1.sql`
- P05 y B45: `orders.manage` para STAFF y «Me encargo»
- Búsqueda del asistente por marca y `agua micelar`
- `docs/despliegue/p05-b45-20261220/159_DOWN.sql`

### `dpl_HdBd` (alias vigente)

- P05 y B45
- Migración `158_staff_orders_manage_and_assignment_v1.sql` (P05/B45; el número 158 aquí no es la migración de consultas)
- Migración `159_hide_order_assignment_from_customers_v1.sql`
- B55 posterior: `components/kiosk/use-kiosk-keyboard-inset.ts`
- B56: dictado del kiosko apagado
- No incluye `158_assistant_pharmacist_consult_ai_plan_v1.sql`
- No incluye `lib/assistant/pharmacy-hours.ts`
- No incluye `158_DOWN.sql` de consultas
- La búsqueda por marca de `dpl_2teH` no está en este árbol

La base de datos de producción sí conserva la tabla de respaldo `_ff_158_consult_backup`, las columnas de asignación y `orders.manage` para STAFF. El código vigente y el esquema no coinciden en la migración de consultas.

## Cómo repetir la comprobación

1. Clonar la rama de respaldo.
2. Obtener el árbol del despliegue: `GET /v6/deployments/<id>/files`.
3. Para cada archivo bajo `src/`, calcular SHA-1 de los bytes y compararlo con `uid`.
4. Confirmar el alias con `https://app.farmafacil.solutions/api/build-info`.

No usar el SHA de blob de Git: Vercel identifica el archivo por SHA-1 del contenido, no por el objeto Git.
