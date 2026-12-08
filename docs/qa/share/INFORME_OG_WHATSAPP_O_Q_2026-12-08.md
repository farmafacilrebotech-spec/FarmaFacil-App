# INFORME — Vistas previas WhatsApp `/o` y `/q` (08/12/2026)

**Entorno:** STAGING únicamente (`dazfdcjscnpfvhcyjddt` / `farmafacil-staging`)  
**Base:** tip previo `95d349f` + migs **128/129** · región **dub1**  
**Commit:** `e8cd1e1`  
**Deploy:** `dpl_EC8GaboYBhUoqvtdsauaMCF4vAJy` → alias `https://farmafacil-staging.vercel.app`  
**APK / prod / main:** no tocados

## Problema

| Ruta | Antes |
|------|--------|
| `/o` | Título genérico; `og:image` logo **512×512** (~459 KB) |
| `/q` | Heredaba OG del layout raíz: «FarmaFácil · Panel de gestión» + copy comercial + `summary_large_image` |

## Correcciones

1. Miniaturas `public/images/og/farmafacil-og-{96,128,200}.png`; primario **200×200** (~24 KB).
2. `twitter:card=summary` + `og:image` absoluto con width/height/type.
3. `/o`: `Seguimiento del pedido #NNNN` (ceros conservados); genérico si token inválido.
4. `/q`: A expreso / B ordinaria / C resuelto-caducado / D inválido; layouts anulan panel staff.
5. Solo `display_number` en meta; `React.cache` evita RPC duplicado metadata+página.

## Pruebas

- Unit: `public-order-metadata`, `public-quote-metadata`, `public-quote-map` (23 PASS).
- HTML inicial (sin JS) en staging:
  - D inválido `/o` `/q`: títulos genéricos; imagen 200; **sin** «Panel de gestión».
  - `/o` #0212 → `Seguimiento del pedido #0212`.
  - `/q` A #0202 → `Acepta el presupuesto del pedido #0202`.
  - `/q` B #0202 → `Valoración del pedido #0202`.
  - `/q` C #0212 aceptado → `Consulta del pedido #0212`.
- Tokens de sonda insertados y **revocados** tras el curl (sin tramitar pedidos; `#0208` no usado).

## Tiempos (token inválido, n=5, dub1)

| Ruta | ANTES p50 | DESPUÉS p50 | DESPUÉS p95 |
|------|-----------|-------------|-------------|
| `/o/…` | 473 ms | **398 ms** | 1391 (cold) |
| `/q/…` | 340 ms | **313 ms** | 468 |

Sin regresión material; cold `/o` puntual en 1ª muestra.

## Limitación WhatsApp

WhatsApp decide el layout final. Con `summary` + PNG 200² se evita el hero del logo 512; **no se garantiza** pastilla 96 px en todos los clientes. Mejor alternativa comprobada: **200×200 + card summary + títulos diferenciados**.

## Checklist Pilar

1. Compartir enlace **nuevo** (caché WA) de `/o` y `/q`.
2. Verificar título con `#` y ceros; miniatura no hero.
3. Expreso / ordinario / resuelto / inválido según variantes.
4. `#0208` solo consultar (medicamento pre-filtro).
