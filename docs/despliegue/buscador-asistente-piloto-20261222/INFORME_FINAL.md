# Informe — buscador y asistente, piloto Taurá (22/12/2026)

## Causa raíz

La búsqueda vigente en producción (`dpl_HdBd`) era subcadena literal. No había sinónimos. El kiosko no ignoraba tildes. El panel profesional no buscaba subcategoría. Descripción, laboratorio y familia de origen no entraban en el filtro. El asistente enumeraba productos en el texto. La detección de marca aislada de `dpl_2teH` no estaba en `dpl_HdBd`.

Por eso `preservativos` no encontraba referencias cuyo nombre contiene `PROFILACTICO`.

El zip `FarmaFacil_Taura.zip` no estaba disponible en la sesión. La implementación sigue el prompt. No se incorporó inventario real.

## Funcionalidades implementadas

- Motor compartido: nombre, marca, laboratorio, categoría, subcategoría, descripción, CN, EAN, SKU, familia, sinónimos.
- Normalización de mayúsculas, tildes, plural, prefijo y orden de palabras.
- Consultas con `o`, AND implícito y reescrituras de lenguaje natural.
- Búsqueda progresiva con debounce de 200 ms y cancelación de respuestas obsoletas.
- Mensajes de ayuda en kiosko y app móvil, sin afirmar stock ni ausencia.
- Asistente conversacional; las tarjetas presentan hasta 6 productos y «Ver más resultados».
- Diccionario en tablas, ampliable después desde SuperAdmin.

## Diccionario

Grupos exactos: pintalabios, pintauñas/esmalte, rímel, maquillaje, preservativo/condón/profiláctico, dentífrico, colutorio, cabello, facial, lentillas, pomada, antiedad, champú, solar, higiene, infantil, óptica, ortopedia, nutrición, botiquín, deporte, manos y pies.

Grupos relacionados, no equivalentes: líquido/solución/loción/fluido; cuidado facial; cuidado corporal.

## Pruebas

Motor TypeScript con catálogo ficticio: 9/9. 50.000 referencias ficticias en ~287 ms.

SQL en STAGING, datos ficticios de Farmacia Aurelia:

- `crema` → AVENE CICALFATE
- `cre` tras borrar caracteres → el mismo resultado
- `xyzzyqq` → sin coincidencias, sin afirmar agotado
- `preservativos` encuentra `PROFILACTICOS DUREX…` en el matcher; el catálogo público de Aurelia no lo muestra porque el stock visible es 0. No se han cambiado las reglas de stock.

Referencias del prototipo (10 champús Vichy, 15 preservativos, etc.) corresponden al inventario piloto de 2.868 filas. En STAGING las cantidades son otras por visibilidad y catálogo ficticio.

El asistente de STAGING respondió: «El asistente no puede consultar el modelo en este momento.» No se pudo validar en vivo tarjetas y continuidad. Las pruebas unitarias cubren la respuesta conversacional y la ausencia de asteriscos.

## Versiones

| Entorno | Antes | Ahora |
|---|---|---|
| Producción app | `dpl_HdBdRr4cwwTj83diSb2wTnTSzfkv` | sin cambio |
| STAGING app | `dpl_2xHDeH2RQGMiAJsvBEwTb5gJtRS1` (Maestro) | `dpl_CgQhaTPw69qqmPJ6SvuFkYfJBkMJ` |
| STAGING BD | motor 161 lento | migración 178, Maestro 100 referencias intacto |
| Producción BD | sin 161/162 | sin cambio |

`origin/main` no coincide con producción.

## Recuperación

1. Reasignar `farmafacil-staging.vercel.app` a `dpl_2xHDeH2RQGMiAJsvBEwTb5gJtRS1` si hay que volver al STAGING inmediatamente anterior.
2. El respaldo de producción sigue siendo `dpl_HdBd` y la rama `backup/produccion-dpl-HdBd-20261220`.
3. Restaurar RPC desde `backup/` solo con autorización.

## Pruebas personales en farmacia

1. Kiosko: champú Vichy, Vichy champú, preservativos, pintauñas, maquillaje.
2. Borrar letras y comprobar que el listado se actualiza.
3. App móvil: el mismo término y el mensaje de ayuda.
4. Asistente: «Busco una crema hidratante» y comprobar tarjetas, sin listas ni asteriscos.
5. Confirmar que pedidos, clientes e inventario de Taurá no cambian.

## Inteligencia de búsqueda

Diseño en `INTELIGENCIA_BUSQUEDA.md`. Sin recogida de datos reales ni migración de analítica.
