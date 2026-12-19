# Manual de usuario — Cliente (pilotos)

**Versión documentada:** STAGING `https://farmafacil-staging.vercel.app` (producción solo tras validación).  
**Actualizado:** 2026-12-16.  
**Audiencia:** clientes finales (QR, web, PWA).  
**Índice:** [INDICE_PANTALLAS.md](INDICE_PANTALLAS.md) · **Pruebas:** [../pruebas/PLAN_MAESTRO_PRUEBAS.md](../pruebas/PLAN_MAESTRO_PRUEBAS.md)

Flujos vigentes en STAGING. Lo pendiente de prueba está al final.

> Use `publicId` en `/e/[publicId]/…`. El panel profesional `/f/[pharmacyId]/…` no es para clientes.

**Capturas (anonimizadas para documentación):** [capturas/cliente/](capturas/cliente/) · [capturas/historico/](capturas/historico/)  
**Originales con PII (solo equipo):** `docs/pruebas/evidencias/interno/` (**excluido de Git** vía `.gitignore`)  
**SQL anonimizado:** [../pruebas/evidencias/sql/](../pruebas/evidencias/sql/)

**Control de versiones:**

| Ámbito | Estado |
|---|---|
| Pedido QR «Usar mis datos» (#0011) | Probado en producción |
| Pedido QR invitado con sesión (#0013) | Probado — no vincula a Mis pedidos |
| Etiquetas Mis pedidos | Corregidas y verificadas (INC-QR-001/002) |
| Valoración / preparación / cobro / entrega | Pendiente de prueba |

---

## 1. Registro

SCR-CLI-003 / SCR-CLI-007 · **TC-CLI-001**

## 2. Confirmación de email

**TC-CLI-002**

## 3. Inicio de sesión

SCR-CLI-006 · **TC-CLI-003**

![Login cliente](capturas/cliente/SCR-CLI-006_login_cliente_prod.png)

1. Abrir `/e/[publicId]/cuenta/entrar`.  
2. Email y contraseña.  
3. **Iniciar sesión**.

## 4. Recuperación de contraseña

**TC-CLI-004**

## 5. Hub, perfil y cuenta en farmacia

| Sección | Pantalla | Prueba | Captura |
|---|---|---|---|
| Hub PWA | SCR-CLI-001 | TC-CLI-010 | — |
| Cuenta contextual | SCR-CLI-005 | TC-CLI-012 | [cuenta](capturas/cliente/SCR-CLI-005_cuenta_farmacia_prod.png) |
| Perfil | SCR-CLI-008 | TC-CLI-011 | — |

## 6–9. Direcciones, Mis farmacias, QR, catálogo

SCR-CLI-009 · SCR-CLI-004 · SCR-PUB-001 · SCR-PUB-002  

![Catálogo QR](capturas/cliente/SCR-PUB-002_catalogo_qr_prod.png)

![Carrito](capturas/cliente/SCR-PUB-002_carrito_prod.png)

---

## 10. Dos modos de solicitud QR (con sesión)

| Modo | Mis pedidos | Panel farmacia | Prueba | Evidencia |
|---|---|---|---|---|
| **Usar mis datos** | Sí | Sí | TC-CLI-030 · #0011 | Confirmación + Mis pedidos + SQL |
| **Pedir como invitado** | No | Sí | TC-CLI-031 · #0013 | Confirmación + ausencia Mis pedidos + SQL |

![Elegir modalidad](capturas/cliente/SCR-PUB-002_resumen_elegir_modalidad_prod.png)

### 10.1 «Usar mis datos» (#0011)

![Formulario vinculado](capturas/cliente/SCR-PUB-002_formulario_vinculado_0011_prod.png)

![Confirmación #0011](capturas/cliente/SCR-PUB-002_confirmacion_0011_prod.png)

SQL: [SQL-0011_vinculado_anonimizado.txt](../pruebas/evidencias/sql/SQL-0011_vinculado_anonimizado.txt)

### 10.2 «Pedir como invitado» (#0013)

![Confirmación #0013](capturas/cliente/SCR-PUB-002_confirmacion_invitado_0013_prod.png)

![Mis pedidos sin #0013](capturas/cliente/SCR-CLI-010_mis_pedidos_sin_0013_prod.png)

SQL: [SQL-0013_invitado_anonimizado.txt](../pruebas/evidencias/sql/SQL-0013_invitado_anonimizado.txt)

---

## 11. Mis pedidos

SCR-CLI-010 · **TC-CLI-032**

![Mis pedidos #0011](capturas/cliente/SCR-CLI-010_mis_pedidos_0011_prod.png)

- **Pendiente de confirmar** / **Importe pendiente de confirmar** en #0011.  
- El #0013 (invitado) **no** aparece.  
- Histórico INC: [antes corrección](capturas/historico/SCR-CLI-010_mis_pedidos_0011_antes_correccion.png) · [preview rama](capturas/historico/SCR-CLI-010_mis_pedidos_0011_corregido_preview_rama.png)

---

## 12–13. PWA y privacidad

**TC-CLI-040/041** · **TC-CLI-050**

En la PWA instalada, si hay una versión nueva aparece el aviso **«Nueva versión disponible» → Actualizar**. No hace falta reinstalar ni cerrar sesión. En **Mi perfil** se muestra la versión/build y si estás en PWA o navegador (útil para QA).

---

## 14. Navegación, asistente y consultas al farmacéutico (STAGING)

Disponible en STAGING (`farmafacil-staging`). Pendiente de validación en farmacia (15/12/2026) antes de producción.

1. Barra inferior: **Catálogo | Farmacias | Asistente | Cuenta**. El asistente (turquesa) se abre desde cualquier pantalla del área cliente con farmacia seleccionada.
2. **Asistente virtual**: ayuda automatizada (catálogo, información). No sustituye al farmacéutico.
3. **Consultar al farmacéutico**: mensaje directo a un profesional. No comparte el historial de la IA; solo el texto que envíes. No es atención urgente.
4. **Mis consultas** (`/e/[publicId]/cuenta/consultas`): listado con número, farmacia, estado, último mensaje, fecha/hora e indicador de no leídos. Botón **+ Nueva consulta al farmacéutico** sin pasar por el catálogo ni por la IA.
5. Conversación bidireccional: la primera respuesta no cierra la consulta. Puedes continuar, finalizar o reabrir según el estado.
6. Estados visibles: si el último mensaje es tuyo → **Pendiente de respuesta**; si responde la farmacia → **Respondida** (el hilo sigue abierto). Solo **Finalizar** cierra la consulta (salvo caducidad).
7. En hilos largos, la vista abre en los mensajes recientes. Si estás leyendo mensajes antiguos y llega uno nuevo, verás **Nuevos mensajes ↓**.
8. Con la app abierta, las respuestas nuevas se actualizan solas (pausa en segundo plano; al volver a la app se refresca). Aviso visual y **sonoro** ante mensaje nuevo del farmacéutico (respeta silencio del dispositivo y permisos del navegador). Un aviso discreto aparece si estás en otra sección (sin mostrar el contenido del mensaje).
9. La farmacia activa se identifica en cabecera (nombre + logo) sin cambiar tus datos globales de cliente.

---

## Pendiente

| Tema | Estado |
|---|---|
| Valoración / confirmación importe / preparación / cobro / entrega | Pendiente E2E |
| TC-CLI-033 token invitado | Pendiente |
| Circuito consultas bidireccionales + nav Asistente | STAGING — pruebas farmacia 15/12/2026 |
| Redacción manual fina de PNG públicos (si se requiere pixel-perfect) | Bandas aplicadas; originales en `evidencias/interno` |
