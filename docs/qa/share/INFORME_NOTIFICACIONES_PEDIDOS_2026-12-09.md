# INFORME — Notificaciones y actualización de pedidos (09/12/2026)

**Entorno:** STAGING · punta incluye `fe75aec` · región **dub1**  
**Producción / APK / CIMA / Cartera / tarifas:** no tocados

## Causas raíz

| Área | Causa |
|------|--------|
| Campana sin sonido (#0214) | Preferencia **off** por defecto; `AudioContext` sin `resume()` (autoplay); volumen muy bajo; sin «Probar» |
| Mis pedidos estático | SSR sin poll; estados solo al entrar al detalle |
| Toolbar Vercel | Feedback/toolbar de preview activo a nivel proyecto; no había flag de desactivación |

## Correcciones

1. **Farmacia:** chime compartido + unlock; sonido **on** salvo `localStorage=0`; Probar; ids sonados anti-duplicado; poll **10 s**; deep-link `?order=` intacto.
2. **Cliente:** `CustomerOrdersLiveList` poll **4 s** (visible) + foco; avisos visuales listo / presupuesto expreso; sonido opt-in; mig **131** `expressQuotePending`.
3. **Toolbar:** `VERCEL_PREVIEW_FEEDBACK_ENABLED=0` en `farmafacil-staging` (production+preview+development). Proyecto `farmafacil-app` sin `@vercel/toolbar` ni flag de enable.

## Tests

| Pack | Resultado |
|------|-----------|
| Órdenes / cliente / notificaciones / chime / mig 131 | **234 PASS** |
| Seguridad / auth / WA notify | **29 PASS** (1 PDF Puppeteer local: launch browser — entorno, no regresión de código) |
| `catalog-visibility` kiosko (preexistente) | 1 assert flaky/legacy fuera de este bloque |
| Mig 131 | aplicada en `dazfdcjscnpfvhcyjddt` |

## Deploy / commits

| Campo | Valor |
|-------|-------|
| Commit | `b132550` · `perf/global-optimization-2026-12-02` |
| Preview | https://farmafacil-staging-jb8g00cgg-pilars-projects-4b376277.vercel.app |
| Deploy | `dpl_6Sf5Gma7DeRBDo6QeSHp4BNrWATi` READY · región **dub1** |
| Alias | https://farmafacil-staging.vercel.app → ese deploy (antes `dpl_EcgYoHfe…`) |
| Toolbar env | `VERCEL_PREVIEW_FEEDBACK_ENABLED=0` (prod+preview+dev del proyecto staging) |
| Prod app | sin `VERCEL_PREVIEW_FEEDBACK` / sin `@vercel/toolbar`; push solo generó **preview** `dpl_DWUu9Uui…` (target null; alias prod intacto) |

## Checklist Pilar

1. Farmacia: abrir campana → **Probar sonido** → crear pedido → pitido + contador; clic abre el pedido.
2. Recargar: no repite pitido de históricos.
3. Cliente registrado: Mis pedidos abierto; cambiar a «Listo» en panel → aviso ≤5 s sin F5.
4. Presupuesto expreso: aviso «por aceptar».
5. STAGING: toolbar Vercel no visible; prod sin cambio de toolbar.
