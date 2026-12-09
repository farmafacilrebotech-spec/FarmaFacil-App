# INFORME — Rediseño área personal del cliente (09/12/2026)

**Entorno:** STAGING · complementa QA-151/152  
**Producción / lógica auth-pedidos-farmacias:** no alterada

## Cambios UI

- Cabecera corporativa `#0B0B0B` + acentos `#1ABBB3` / `#C5CCD3`, logo circular oficial, saludo + avatar iniciales, campana y ajustes.
- Menú en **6 fichas** (2 columnas): farmacias, pedidos, compras, consultas, perfil, direcciones + contadores.
- Avisos compactos: listo para recoger / presupuesto por aceptar / pedidos en curso.
- PWA tip descartable; Cerrar sesión; nav inferior Catálogo · Farmacias · Cuenta; safe-area iPhone; dark mode.

## Tests

- Unit hub + cliente/órdenes: **240 PASS**

## Deploy

| Campo | Valor |
|-------|-------|
| Commit | `9f6889b` |
| Deploy | `dpl_Vo9tF7ioGZXhtSQMPvx731QSFDke` READY · **dub1** |
| Alias | https://farmafacil-staging.vercel.app |
| Capturas | `docs/qa/share/screenshots/cuenta-hub-mobile.png` · `cuenta-hub-desktop.png` |

## Checklist visual

1. Móvil: cabecera + fichas sin scroll horizontal; notch OK.
2. Escritorio: max-width centrado; fichas legibles.
3. Dark mode: contraste OK.
4. Contadores y avisos solo si hay datos.
5. Subpáginas (pedidos/compras) siguen operativas.
