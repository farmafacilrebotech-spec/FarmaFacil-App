# Inventario de pruebas manuales pendientes — estabilización Fase 1

**Fecha:** 02/12/2026 · **Entorno:** https://farmafacil-staging.vercel.app  
**Tip código de referencia:** actualizar tras deploy addendum (ver `INFORME_ESTABILIZACION_ADDENDUM_QA_2026-12-02.md`)  
**Deploy anterior Fase 1:** `dpl_AMLcCVvwDrSHA9W43PgWG9JaBgo3`  
**DB staging:** migraciones estabilización `123` + `124` aplicadas  
**APK:** `FarmaFacil-TEST-0.2.18-staging.apk` (sin nueva APK)

Contraseñas: **no** en este documento · usar kit E2E / `.env.e2e.local`.

---

## 1. Usuarios QA (emails)

| Rol | Email | Uso en esta fase |
|-----|-------|------------------|
| SuperAdmin | `emails.sa.075-emails-stage@farmafacil.test` | Presupuestos PDF, contratos, menú SA |
| Owner | `catalog.owner.074@farmafacil.test` | Pedidos, notifs, valoración |
| Pharmacist | `catalog.pharmacist.074@farmafacil.test` | Consultas / notifs |
| Staff | `catalog.staff.074@farmafacil.test` | Permisos pedidos (si aplica) |
| Cliente | `cliente.test3070@farmafacil.test` | Seguimiento con cuenta (opcional) |
| Anónimo | — | Catálogo QR invitado |

---

## 2. Farmacias y enlaces

### Fase7 QR Requests (principal)

- Nombre: **TEST Fase7 QR Requests 20261021**  
- `pharmacy_id`: `98ea2742-5b57-4271-8448-b132cae70598`  
- `publicId`: `2mo6cq0yjss6ratr`

| Función | URL |
|---------|-----|
| Login | https://farmafacil-staging.vercel.app/login |
| Catálogo QR (invitado) | https://farmafacil-staging.vercel.app/e/2mo6cq0yjss6ratr/catalogo |
| Home pública | https://farmafacil-staging.vercel.app/e/2mo6cq0yjss6ratr |
| Pedidos panel | https://farmafacil-staging.vercel.app/f/98ea2742-5b57-4271-8448-b132cae70598/pedidos |
| Dashboard farmacia | https://farmafacil-staging.vercel.app/f/98ea2742-5b57-4271-8448-b132cae70598/dashboard |
| Consultas | https://farmafacil-staging.vercel.app/f/98ea2742-5b57-4271-8448-b132cae70598/asistente/consultas |
| Kiosko web | https://farmafacil-staging.vercel.app/k |
| Presupuestos SA | https://farmafacil-staging.vercel.app/presupuestos |
| Contratos SA | https://farmafacil-staging.vercel.app/contratos |

### Contraste catálogo propio

- Piloto Integral: https://farmafacil-staging.vercel.app/e/8132f4yiijl5igfr/catalogo

### Pedido histórico de referencia

- Pedido **0201** (Fase7) — útil para listado/origen histórico (metadatos origen pueden ser NULL si es anterior a mig 122).

### Presupuesto de referencia PDF

- `FF-PRE-20261201-GVFH` (u otro aceptado visible en `/presupuestos`).

---

## 3. Checklist de aceptación (pendiente de Pilar)

### 3.1 Pedidos invitados / seguimiento

| # | Prueba | Resultado |
|---|--------|-----------|
| P1 | Como anónimo, crear solicitud en catálogo Fase7 | ☐ |
| P2 | Pantalla confirmación: farmacia, nº, líneas, estado, importe/pendiente | ☐ |
| P3 | Botón **Consultar mi pedido** abre `/o/{token}` | ☐ |
| P4 | **Copiar enlace** / compartir; enlace válido tras cerrar pestaña | ☐ |
| P5 | Login voluntario ofrecido; **no** obligatorio | ☐ |
| P6 | Página pública **sin** datos personales sensibles de más | ☐ |
| P7 | No reaparece claim por teléfono | ☐ |

### 3.2 Origen / tipo cliente

| # | Prueba | Resultado |
|---|--------|-----------|
| O1 | Pedido nuevo móvil QR invitado → etiqueta tipo `Móvil · Acceso QR · Invitado` | ☐ |
| O2 | Pedido con cuenta → `Registrado` | ☐ |
| O3 | Pedido kiosko → `Kiosko` (sin inventar tipo cliente) | ☐ |
| O4 | Pedido 0201 histórico: no inventar dispositivo si NULL | ☐ |
| O5 | Misma etiqueta en listado y detalle | ☐ |

### 3.3 Rendimiento detalle

| # | Prueba | Resultado |
|---|--------|-----------|
| R1 | Al pulsar pedido: cabecera/skeleton inmediato | ☐ |
| R2 | Detalle usable &lt; ~2 s en caliente (anotar ms percibidos) | ☐ |
| R3 | Segunda apertura más rápida | ☐ |

### 3.4 Notificaciones

| # | Prueba | Resultado |
|---|--------|-----------|
| N1 | Nuevo pedido móvil → aviso campana | ☐ |
| N2 | Nuevo pedido kiosko → aviso | ☐ |
| N3 | Nueva consulta → aviso | ☐ |
| N4 | Sonido on solo con preferencia; off por defecto | ☐ |
| N5 | Sin ráfaga de sonidos al login por históricos | ☐ |
| N6 | Contador menú Pedidos = pendientes de atención; campana = no leídos | ☐ |
| N7 | Leer aviso **no** cambia estado del pedido | ☐ |
| N8 | Clic en aviso navega al pedido/consulta | ☐ |

### 3.5 Correspondencia APK 0.2.18

| # | Prueba | Resultado |
|---|--------|-----------|
| A1 | Instalar APK 0.2.18-staging; versionName visible | ☐ |
| A2 | Emparejar kiosko staging; catálogo/pedido smoke | ☐ |
| A3 | Ticket / impresión básica (si impresora disponible) | ☐ |

### 3.6 Comercial (regresión estabilización)

| # | Prueba | Resultado |
|---|--------|-----------|
| C1 | Descargar PDF presupuesto vía ficha (Chromium servidor) | ☐ |
| C2 | Vista previa / imprimir siguen OK | ☐ |
| C3 | Contratos → vista previa independiente `/contratos/vista` | ☐ |

### 3.7 Addendum QA físico 02/12 (prioridad)

| # | Prueba | Resultado |
|---|--------|-----------|
| Q1 | Propietario Fase7: listado Pedidos carga (no error genérico) | ☐ |
| Q2 | Detalle `#0202` o nuevo; origen móvil/QR; apertura &lt; ~2 s | ☐ |
| Q3 | Campana → clic navega al pedido | ☐ |
| Q4 | Invitado Safari: pedido nuevo → «Seguir mi pedido» + copiar `/o/…` | ☐ |
| Q5 | Consulta móvil sin sesión: aviso de login, **sin** formulario | ☐ |
| Q6 | Consulta con `cliente.test3070@…`: envío OK → panel farmacia | ☐ |
| Q7 | FarmaBot: sugeridas; horario/sábados/servicios; nunca silencio | ☐ |
| Q8 | Dictado: off sin flag/clave, o flujo mic→editar→enviar si autorizado | ☐ |

Detalle causas/fixes: `INFORME_ESTABILIZACION_ADDENDUM_QA_2026-12-02.md`.

---

## 4. Cómo registrar evidencias

- Anotar: fecha/hora, usuario (rol), farmacia, nº pedido/presupuesto, OK/KO, captura si KO.  
- **No** pegar tokens `/o/...` completos en issues públicos si exponen pedidos.  
- Tras checklist completa → autorizar **congelado** del tip estable.
