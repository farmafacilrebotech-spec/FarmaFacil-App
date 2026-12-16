# Informe — FAR-07 etiquetas + FAR-12 manuales (STAGING)

**Fecha:** 2026-12-16  
**Entorno:** solo STAGING. Producción intacta.  
**No tocados:** CON-05/06/07/08, FAR-05, CLI-15; diagnósticos push / caducidad / IA quedan como pendientes de producto.

## FAR-07

- Etiquetas UI: `public_qr` → Área cliente / QR; `kiosk` → Kiosko; `request_pending` → Pendientes de confirmar (KPI + actividad reciente).
- Otros códigos: `pending_payment`, `ready` (Listo para recoger), `online` / `counter` / `other`.
- Operaciones FarmaFácil: **acumulado histórico**; solo `payment_status = paid` en canales QR / kiosko / online. **Sin recálculo** de importes.

## FAR-12

**Causa:** `fs.readFile` sobre `docs/manuales/**` no llega al lambda de Vercel (NFT no empaqueta rutas dinámicas de forma fiable pese a `outputFileTracingIncludes`).

**Fix:** cuerpos de Manual farmacia y Manual cliente (y SuperAdmin) embebidos en `lib/help/bodies/*.ts` y cargados vía `loadHelpDocBody`. El kiosko sigue `planned` (sin embed de contenido cerrado).

**Validación:** unit test de carga embebida; en STAGING, propietario debe abrir ambos manuales con texto real.
