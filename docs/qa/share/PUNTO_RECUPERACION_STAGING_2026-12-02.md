# Punto de recuperación STAGING — 02/12/2026

**Ámbito:** solo metadatos técnicos · **sin** credenciales, connection strings, tokens ni datos personales  
**Proyecto Vercel:** `farmafacil-staging` (`prj_lKBTzanBx9CVrzqQTvWhRXg2wYCj`)  
**Supabase:** ref `dazfdcjscnpfvhcyjddt` (staging · ≠ producción)

---

## 1. Código web (tronco)

| Campo | Valor |
|-------|--------|
| Worktree | `.worktrees/integration-staging-merge` |
| Rama | `feature/assistant-multichannel-dictation` |
| HEAD verificado | `86aaea25ca3139c3c3709b477906810a46e9dae1` (`86aaea2`) |
| Mensaje | `fix(build): arrow functions en confirmación de seguimiento QR` |
| Fecha commit | 2026-12-02 12:32:05 +0100 |

> Cualquier commit de estabilización **posterior** a este SHA debe listarse en el informe de entrega del día. Este archivo se actualizará al **congelar** la versión estable tras aceptación manual.

---

## 2. Despliegue Vercel STAGING

| Campo | Valor |
|-------|--------|
| Deployment READY (alias) | `dpl_BfNmXNegYkfAVNpCbRKL7g9WFPNP` |
| URL alias | https://farmafacil-staging.vercel.app |
| URL deployment | https://farmafacil-staging-3nnc69zb7-pilars-projects-4b376277.vercel.app |
| Inspector | https://vercel.com/pilars-projects-4b376277/farmafacil-staging/BfNmXNegYkfAVNpCbRKL7g9WFPNP |
| Creado | 2026-12-02 ~12:32 CET |
| Target | production **del proyecto staging** (no app de producción FarmaFácil) |
| Rollback candidato | sí (`isRollbackCandidate: true`) |
| Candidato anterior READY | `dpl_FaEcatBbNEx4xoMYAk4GQ9uMMRtv` (Bloque 3B / FAQs) |

**Recuperación rápida (solo STAGING, con autorización):** promover/redeploy el deployment candidato o `vercel rollback` sobre el proyecto `farmafacil-staging` — **nunca** sobre producción.

---

## 3. Migraciones clave presentes en tip + DB staging (verificado)

Funciones/columnas comprobadas en staging DB el 02/12:

- `ff_get_order_by_access_token_v1`
- `ff_kiosk_issue_order_access_token_v1`
- `ff_public_qr_issue_order_access_token_v1`
- `ff_public_qr_set_order_origin_v1`
- Columnas `pharmacy_orders.origin_surface`, `origin_device_class`, `customer_profile_id`

Archivos tip (extracto): `105`–`108`, `119`–`122` (hueco `109`–`118` reservado / conflictivo con CIMA).

---

## 4. APK TEST 0.2.18

| Campo | Valor |
|-------|--------|
| Código en tip | `android-kiosk` · `versionName=0.2.18` · `versionCode=19` · suffix `-staging` |
| Binario local | `~/Desktop/FarmaFacil-APK-TEST/FarmaFacil-TEST-0.2.18-staging.apk` |
| SHA-256 | `4ea5c7cbb90578cb95443e61091a39cde211267b9fac2e07cba0f7dd2a1421a9` |
| Tamaño aprox. | ~13,5 MB |
| Correspondencia | Misma línea de versión que el árbol staging; **no** se regenera APK en esta fase salvo autorización |

---

## 5. Qué no incluir en Git

- `.env*`, service role, Resend, OpenAI, passwords E2E  
- Dumps SQL con PII  
- Listados de clientes reales  

Credenciales de prueba: solo en secretos locales (p. ej. `.env.e2e.local` / kit privado).
