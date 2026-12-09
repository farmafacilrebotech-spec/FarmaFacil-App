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

- Unit (58+ en órdenes/catálogo/cliente/kiosko): **PASS**
- Mig 131 aplicada en `dazfdcjscnpfvhcyjddt`

## Deploy / commits

_(completar tras alias)_

## Checklist Pilar

1. Farmacia: abrir campana → **Probar sonido** → crear pedido → pitido + contador; clic abre el pedido.
2. Recargar: no repite pitido de históricos.
3. Cliente registrado: Mis pedidos abierto; cambiar a «Listo» en panel → aviso ≤5 s sin F5.
4. Presupuesto expreso: aviso «por aceptar».
5. STAGING: toolbar Vercel no visible; prod sin cambio de toolbar.
