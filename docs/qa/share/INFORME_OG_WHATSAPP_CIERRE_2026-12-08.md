# INFORME — Cierre ajuste estético WhatsApp `/o` `/q` (08/12/2026)

**Entorno:** STAGING (`dazfdcjscnpfvhcyjddt` / `farmafacil-staging`) · región **dub1**  
**Producción / main:** no tocados

## Resultado del experimento sin `og:image`

| Prueba | Resultado |
|--------|-----------|
| HTML sin `og:image` / `twitter:image` | OK (favicon y títulos presentes) |
| Vista previa en WhatsApp | **FALLO**: elimina **toda** la preview |

Conclusión: WhatsApp requiere una imagen Open Graph; no basta el favicon.

## Estado final (cerrado)

- `CUSTOMER_OG_INCLUDE_IMAGE = true`
- Miniatura: `/images/og/farmafacil-og-v2-200.png` (200×200, circular, alfa real)
- `twitter:card=summary`
- Títulos/descripciones dinámicos de `/o` y `/q` conservados
- Optimizaciones de rendimiento previas conservadas
- Sin revertir commits: flag restaurado en commit incremental

## Commits relevantes

| Commit | Nota |
|--------|------|
| `e8cd1e1` | Títulos dinámicos + OG propio |
| `6afc78e` | Miniatura circular transparente v2 |
| `a7e848d` | Experimento sin imagen (fallido en WA) |
| `fe75aec` | Restaura imagen v2; cierra ajuste estético |

## Deploy STAGING

- Preview: `https://farmafacil-staging-b1kedpzzp-pilars-projects-4b376277.vercel.app`
- Alias: `https://farmafacil-staging.vercel.app` → `dpl_EcgYoHfeWhHp8wQxwJrqfJ4gACjZ`
- HTML verificado: `og:image` = `…/farmafacil-og-v2-200.png`, `twitter:card=summary`
