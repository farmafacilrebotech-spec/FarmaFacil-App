# Kit de aceptación — Bloque 3 · Asistente multicanal + dictado (2026-12-02)

**Entorno:** solo STAGING · Supabase `dazfdcjscnpfvhcyjddt` · app https://farmafacil-staging.vercel.app  
**Sin producción · sin Cartera · sin CIMA · sin llamadas de pago OpenAI hasta autorización expresa.**

---

## 1. Deployment activo y commit

| Ítem | Valor |
|------|--------|
| Alias | https://farmafacil-staging.vercel.app |
| Deployment | `dpl_Djr12j3yWLaSn2bBZi4B1X8CTH7Y` |
| Inspector | https://vercel.com/pilars-projects-4b376277/farmafacil-staging/Djr12j3yWLaSn2bBZi4B1X8CTH7Y |
| Rama | `feature/assistant-multichannel-dictation` |
| Commit tip | `ff2ec66` (incluye P0 QR + P1 SA + panel/FAQs `7ec5322` + base multicanal `95483bb`) |
| Conserva bloques 1+2 | Sí (ancestro `e979db0`) |

---

## 2. Migraciones aplicadas (staging)

| Mig | Estado | Backup / log |
|-----|--------|----------------|
| `119_assistant_customer_portal_channel_stt_v1.sql` | **Aplicada** 2026-12-02 | `docs/qa/share/backups/pre-mig-119-120-2026-12-02.txt`, `apply-119-2026-12-02.log` |
| `120_assistant_public_context_defaults_faqs_v1.sql` | **Aplicada** 2026-12-02 | `apply-120-2026-12-02.log` |

Verificado: existen `ff_customer_assistant_runtime_status_v1` y `ff_assistant_pharmacy_public_context_v1`.

---

## 3. Flags de entorno (Vercel farmafacil-staging)

| Variable | Valor | Notas |
|----------|-------|--------|
| `ASSISTANT_CUSTOMER_WEB` | `on` | Canal `/e` |
| `ASSISTANT_VOICE_DICTATION` | `on` | UI mic; **sin** `OPENAI_API_KEY` → STT no llama al proveedor |
| `NEXT_PUBLIC_APP_ENV` | `staging` | Aísla QR (`publicFacingAppBaseUrl`) |
| `FF_APP_ENV` | ya presente (staging) | Idem |
| `OPENAI_API_KEY` | **Ausente** | Sin llamadas de pago hasta autorización + techo 2 € |

---

## 4. Enlaces directos por funcionalidad (Fase7)

Farmacia QA principal: **TEST Fase7 QR Requests 20261021**  
`pharmacy_id` `98ea2742-5b57-4271-8448-b132cae70598` · `publicId` `2mo6cq0yjss6ratr`

| Función | URL |
|---------|-----|
| Home / QR cliente + asistente | https://farmafacil-staging.vercel.app/e/2mo6cq0yjss6ratr |
| Catálogo cliente | https://farmafacil-staging.vercel.app/e/2mo6cq0yjss6ratr/catalogo |
| Login | https://farmafacil-staging.vercel.app/login |
| Panel farmacia asistente | https://farmafacil-staging.vercel.app/f/98ea2742-5b57-4271-8448-b132cae70598/asistente |
| Bandeja consultas | https://farmafacil-staging.vercel.app/f/98ea2742-5b57-4271-8448-b132cae70598/asistente/consultas |
| SuperAdmin ficha (pestaña Asistente) | https://farmafacil-staging.vercel.app/farmacias/98ea2742-5b57-4271-8448-b132cae70598 |
| Kiosko web | https://farmafacil-staging.vercel.app/k |
| Kiosko asistente | https://farmafacil-staging.vercel.app/k/asistente |

Catálogo propio (contraste precios): Piloto Integral  
https://farmafacil-staging.vercel.app/e/8132f4yiijl5igfr/catalogo

---

## 5. Usuarios de prueba (sin contraseñas)

Kit E2E (pass en `.env.e2e.local` vía `npm run test:e2e:prepare`). Detalle ampliado en `docs/qa/STAGING_MODULOS_PRUEBA_2026-11-23.md`.

| Rol | Email | Farmacia asignada |
|-----|-------|-------------------|
| SuperAdmin | `emails.sa.075-emails-stage@farmafacil.test` | Plataforma |
| Owner | `catalog.owner.074@farmafacil.test` | Fase7 |
| Admin | `catalog.admin.074@farmafacil.test` | Fase7 |
| Pharmacist | `catalog.pharmacist.074@farmafacil.test` | Fase7 |
| Staff | `catalog.staff.074@farmafacil.test` | Fase7 |
| Dual | `catalog.dual.074@farmafacil.test` | Fase7 (PHARMACIST) + Staging1 |
| Cliente | `cliente.test3070@farmafacil.test` | Pedidos Fase7 |
| Cliente B | `lab.cliente.b.clientsqr@farmafacil.test` | Aislamiento |
| Anónimo | — | `/e/2mo6cq0yjss6ratr` sin login |
| Outsider | `catalog.outsider.074@farmafacil.test` | Sin membership |

---

## 6. Estado comercial asistente · Fase7

| Campo | Valor |
|-------|--------|
| Modalidad | `contracted` / `active` |
| Consultas farmacéutico (entitlement) | **true** |
| Límite mensual | **40** |
| Nombre asistente | FarmOps |
| Cupo compartido | kiosko + `/e` |

---

## 7. Productos recomendados para pruebas de IA (Fase7)

Catálogo `own` con import. Ejemplos reales en staging:

| Producto | Uso sugerido |
|----------|--------------|
| ABRADERMOL CREMA DE MICRODERMOABRASION 45 GRAMOS (sesderma, ~15,33 €) | Buscar «crema» / «sesderma» |
| ACEITE SUBLIME 50 ML (sesderma) | Marca |
| A DESCANSAR JARABE INFANTIL (~4,93 €) | Jarabe / infantil (sin consejo clínico) |
| A RESPIRAR JARABE INFANTIL | Similar |
| ACGLICOLIC 20 CREMA GEL HIDRATANTE 30 ML | Crema hidratante |
| 074-matrix seed A manual (4,50 €) | Producto manual corto |

**Esperado en `/e`:** texto + enlaces al catálogo; sin carrito en fichas del asistente.  
**Esperado en kiosko:** fichas con añadir al carrito si la política lo permite.

---

## 8. Consultas de ejemplo (sin OpenAI / con OpenAI)

### Sin consumo OpenAI (FAQs deterministas)

| Pregunta | Resultado esperado |
|----------|-------------------|
| ¿Cuál es vuestro horario? | Horario publicado o «no tengo el horario publicado» |
| ¿Dónde está la farmacia? | Dirección o falta de dato |
| ¿Cuál es vuestro teléfono? | Contacto settings o falta |
| ¿Cómo puedo hacer un pedido? | Orientación catálogo/kiosko + confirmación recogida |
| ¿Puedo consultar al farmacéutico? | Canal digital habilitado (Fase7) + mostrador |
| ¿Cómo guardar esta farmacia en mi móvil? | Mis farmacias / PWA |

### Con OpenAI (requiere clave + techo 2 € — **aún no autorizado**)

| Pregunta | Resultado esperado |
|----------|-------------------|
| ¿Tenéis crema hidratante Sesderma? | Solo productos del catálogo autorizado; sin inventar |
| Quiero algo para la piel seca | Orientación general + productos grounded o mostrador |

Dictado: mic → texto en textarea → **enviar manual**. Sin clave: mensaje de no configurado / feature.

---

## 9. Clave OpenAI

**No configurada** en Vercel staging ni en Git.  
Presupuesto propuesto para cuando se autorice: **máx. 2,00 €** · cupo farmacia 40.

---

## 10. APK TEST

| Ítem | Valor |
|------|--------|
| Ruta | `~/Desktop/FarmaFacil-APK-TEST/FarmaFacil-TEST-0.2.17-staging.apk` |
| versionName | `0.2.17-staging-debug` |
| versionCode | 18 |
| Package | `solutions.farmafacil.kiosk.staging.debug` |
| Incluye | `RECORD_AUDIO` + `onPermissionRequest` origen staging |
| Host kiosko | `https://farmafacil-staging.vercel.app/k` |

**P0 QR:** los QR operativos del kiosko deben decodificar a `farmafacil-staging.vercel.app` (nunca `app.farmafacil.solutions`), salvo descargas «QR oficial producción» del panel SA.

---

## 11. Pruebas automatizadas superadas

```bash
npm run test:public-facing-url   # 9 — aislamiento staging/prod QR
npm run test:assistant-multichannel  # 13
npm run test:kiosk-assistant         # 70
```

---

## 12. Checklist manual pendiente

### Mac / Chrome / Safari

- [ ] `/e/2mo6cq0yjss6ratr` FAB asistente o mensaje mostrador
- [ ] FAQ horario/teléfono sin OpenAI
- [ ] Dictado UI (sin clave → error controlado; sin auto-envío)
- [ ] QR kiosko welcome → host staging

### iPhone / PWA

- [ ] Mismo `/e` + dictado/permiso mic o fallback
- [ ] Guardar farmacia / Mis farmacias

### Kiosko físico + APK 0.2.17

- [ ] Instalar APK TEST (sin tocar prod)
- [ ] QR acceso / ticket → solo staging
- [ ] Dictado: permiso mic solo al usar; origen staging
- [ ] Asistente + cupo 40 compartido

### SuperAdmin

- [ ] Fase7: estado «Contratado activo» **sin** botón «Activar contratado»
- [ ] Canales / flag OpenAI visibles; sin confusión módulo vs clave
- [ ] Guardar límites separado de cambio de estado

### Farmacia (owner)

- [ ] Panel «Asistente virtual»: sync datos, FAQs auto vs custom, sin tokens/coste

### Bloques 1+2

- [ ] Pedido kiosko + ticket QR staging
- [ ] Tarifas / presupuestos SA intactos
