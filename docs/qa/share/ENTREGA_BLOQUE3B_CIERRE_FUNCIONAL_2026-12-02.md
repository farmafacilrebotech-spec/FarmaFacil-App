# Entrega BLOQUE 3B — Cierre funcional (02/12/2026)

**Ámbito:** solo staging. Sin producción, CIMA, contratos, tarifas, cobros ni rediseño del ticket aceptado.  
**APK:** no necesaria (cambios web/PWA). Consolidar nativos solo si hubiera cambios Android posteriores.

| Campo | Valor |
|---|---|
| Commits | `1e3a775` … `2264453` (tip) |
| Deploy | `dpl_HGgKKV5pi9cUEt8BGfHuAHTg5wjL` |
| URL | https://farmafacil-staging.vercel.app |
| Inspector | https://vercel.com/pilars-projects-4b376277/farmafacil-staging/HGgKKV5pi9cUEt8BGfHuAHTg5wjL |
| Fase7 contactos | `600000000` / `fase7.contacto@farmafacil.test` aplicados en staging |

## Causas raíz verificadas

| Tema | Causa |
|---|---|
| Overflow iPhone/Safari | Layouts sin `min-w-0` / anchos rígidos en cabecera-carrito-sheet; FAB superior tapaba fichas |
| Dictado sin texto | Captura OK; STT bloqueado por ausencia de `OPENAI_API_KEY` en staging (esperado) |
| Consulta digital portal | Faltaba RPC/flujo `/e` autenticado (mig. 121) |
| Kiosko consulta digital | Cliente no debe esperar respuesta → solo mostrador + bloqueo servidor |
| Antibiótico + embarazo sin IA | Safety genérica antes de OpenAI; regex `embaraz\b` no coincidía con «embarazada» |
| C-0001 «caducada» | TTL kiosko **exacto 2 h** (10:54→12:54 Europe/Madrid). Si aparece caducada antes: sesión kiosko cerrada/idle, filtro UI o estado `resolved`/`expired` por ventana — **no** desfase TZ del panel (fechas formateadas en Madrid) |
| Bandeja en Asistente | Mezclaba config + operativa |

## Cambios realizados

1. **Responsive /e:** sheet con anchos fluidos, inputs `text-base`, FAB **abajo-izquierda** (no tapa fichas ni carrito), safe-areas, sin `overflow-x:hidden` como “arreglo”.
2. **Dictado:** mismo `VoiceDictationControl` en chat y consulta portal; mensajes de fallo captura vs STT; docs clave staging.
3. **Canales consulta:** kiosko → mostrador (UI + servidor); portal → cuenta + Mis consultas + estados.
4. **Safety:** embarazo+ITU/antibiótico → valoración médica pronta sin OpenAI; sin derivar a catálogo.
5. **Bandeja:** menú lateral `/f/.../consultas`; historial de estados; canal; filtro resetea detalle.
6. **Notificaciones:** campana + badges pedidos/consultas; polling; leído local vs gestionado (sale del snapshot); sonido off por defecto.
7. **FAQs/config:** saludo; web; servicios lista; provincia≠ciudad; promociones=módulo no contratado; bandeja fuera de ajustes; doc contactos Fase7 prueba.

## Tests

- `npm run test:assistant-multichannel` — OK  
- `lib/kiosk/assistant/safety.test.ts` — OK (embarazo+ITU)  
- `npm run test:kiosk-assistant` — OK tras fix regex  
- `tenant-nav` / isolation consults — OK  

## Instrucciones IA / STT staging

Ver `docs/qa/share/STAGING_OPENAI_DICTADO_INSTRUCCIONES_2026-12-02.md`.  
**No** llamar a proveedor de pago hasta autorización + techo de consumo.

## Contactos Fase7

Ver `docs/qa/share/FASE7_CONTACTOS_PRUEBA_SEGUROS_2026-12-02.md`.

## APK

**No generar** APK 0.2.x nueva por este bloque (solo web).
