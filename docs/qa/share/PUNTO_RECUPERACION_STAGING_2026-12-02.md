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
| HEAD addendum QA | `784198b` — pedidos SELECT, token QR, consultas digest, FarmaBot |
| HEAD Fase 1 docs | `ce91560` / `528b996` |
| Base previa verificada | `86aaea2` (confirmación seguimiento QR) |
| Fecha | 2026-12-02 |

> **Congelado estable:** pendiente de aceptación manual de la checklist addendum. Tras OK, no avanzar integración CIMA/Cartera sin nueva autorización.

---

## 2. Despliegue Vercel STAGING

| Campo | Valor |
|-------|--------|
| Deployment READY (alias) | `dpl_93uu7q51GrnaziCHBFm5voHk24nj` |
| URL alias | https://farmafacil-staging.vercel.app |
| URL deployment | https://farmafacil-staging-p2rc7hpjv-pilars-projects-4b376277.vercel.app |
| Inspector | https://vercel.com/pilars-projects-4b376277/farmafacil-staging/93uu7q51GrnaziCHBFm5voHk24nj |
| Creado | 2026-12-02 (addendum QA estabilización) |
| Target | production **del proyecto staging** (no app de producción FarmaFácil) |
| Rollback candidato previo | `dpl_AMLcCVvwDrSHA9W43PgWG9JaBgo3` (Fase 1) |

**Recuperación rápida (solo STAGING, con autorización):** promover/redeploy el deployment candidato o `vercel rollback` sobre el proyecto `farmafacil-staging` — **nunca** sobre producción.

---

## 3. Migraciones clave presentes en tip + DB staging (verificado)

Funciones/columnas comprobadas en staging DB el 02/12:

- `ff_get_order_by_access_token_v1`
- `ff_kiosk_issue_order_access_token_v1`
- `ff_public_qr_issue_order_access_token_v1`
- `ff_public_qr_set_order_origin_v1`
- Columnas `pharmacy_orders.origin_surface`, `origin_device_class`, `customer_profile_id`

Archivos tip (extracto): `105`–`108`, `119`–`124` (hueco `109`–`118` reservado / conflictivo con CIMA).  
Estabilización addendum: `123` (GRANT pedidos + entrypoint `is_active`) y `124` (`extensions.digest` en consultas portal) **aplicadas en DB staging**.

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
