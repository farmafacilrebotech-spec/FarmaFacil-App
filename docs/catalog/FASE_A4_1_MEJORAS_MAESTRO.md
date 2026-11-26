# Fase A.4.1 — Mejoras del maestro de productos

Entorno: worktree `FarmaFacil-App-catalogo-maestro-cima`, rama `feature/catalogo-maestro-cima`, base `farmafacil_cima_a1`, `http://127.0.0.1:3080`.

No se ha modificado el menú lateral. La propuesta queda al final y espera aprobación. No hay commit, push ni fusión. Las programaciones siguen desactivadas (0 de 3). No se ha hecho una importación nueva.

## Correcciones

- Cabeceras ordenables reutilizables en `components/shared/sortable-header.tsx`. El primer clic ordena de forma ascendente y el segundo invierte el sentido. Cada cabecera es un enlace, con `aria-sort` y texto para lector de pantalla, así que se usa con teclado.
- Referencias y laboratorios se ordenan en PostgreSQL sobre el conjunto filtrado, con desempate por `id` o por nombre. La migración `113` solo acepta columnas de una lista cerrada. Un criterio no reconocido vuelve al orden por defecto.
- Tipos genéricos e historial de sincronización se ordenan en el servidor de la página sobre todas las filas que esa pantalla recibe. El historial sigue limitado a las 12 últimas ejecuciones que ya devolvía la consulta; no está paginado.
- Los filtros, la búsqueda y la página viajan en la misma dirección. Al abrir una ficha, «Volver al listado» conserva orden, filtros y página.
- Los recuentos usan el formato español con agrupación también en cuatro cifras: 1.627, 2.950, 1.145, 7.335. Los códigos nacionales y los identificadores no se agrupan. Las cantidades quedan alineadas a la derecha.
- Las fechas regulatorias se muestran como DD/MM/AAAA. Sincronizaciones, documentos y actualizaciones se muestran como DD/MM/AAAA HH:mm. Los valores de la base no cambian.
- Los indicadores ocupan menos alto. El recuento destacado de presentaciones sin receta, autorizadas y comercializadas sale de la base: 1.394. Pulsarlo aplica tipo, autorización y comercialización.
- El texto de una fotografía disponible pasa a ser «Imagen disponible. Derechos de reutilización pendientes de verificar». La ficha separa la autorización sanitaria del medicamento de los derechos de la fotografía. No se muestran imágenes de CIMA y los enlaces oficiales se mantienen.

## Pruebas

| Prueba | Resultado |
| --- | --- |
| Orden ascendente y descendente | PASS. Nombre ascendente empieza en A.A.S.; descendente, con búsqueda «paracetamol» y sin receta, empieza en YENDOL. |
| Orden numérico | PASS. Presentaciones descendente: Normon 1.577. El orden de texto habría puesto delante a Servier, con 99. |
| Orden sobre las 42.096 referencias | PASS. Total 42.096 y 1.684 páginas. La página 2 continúa en ABACAVIR/LAMIVUDINA SUN, después de la página 1. |
| Orden, búsqueda, filtros y paginación | PASS. «paracetamol» + sin receta + nombre descendente: 357 referencias, página 1 de 15, búsqueda y tipo visibles. |
| Vuelta desde la ficha | PASS. El enlace guarda `orden=nombre`, `sentido=asc` y `pagina=2`. |
| Formato numérico español | PASS. 1.627, 2.950, 42.096, 1.145, 7.335 y 1.394. El código 686580 no lleva separador. |
| Fechas | PASS. Autorización 16/07/2019 y revocación 03/02/2025. Sincronización 25/11/2026 17:29. |
| Indicadores reales | PASS. El indicador y el listado filtrado coinciden en 1.394. |
| Filtro desde el indicador | PASS. Tipo Sin receta, autorización Autorizado y comercialización Comercializado. |
| Rendimiento | PASS. Página 2 ordenada por nombre: 3,5 ms. Búsqueda filtrada: 25 ms. Indicadores en caliente: 124–151 ms. |
| Accesibilidad | PASS. `aria-sort`, enlace enfocable y activación con Intro. |
| Permisos | PASS. No se han tocado navegación ni comprobaciones de acceso. El maestro sigue exigiendo SuperAdmin aislado. |
| 100 FF-GEN | PASS. La tabla muestra las 100 filas, de FF-GEN-001 a FF-GEN-100. |
| Bloqueos comerciales | PASS. Publicadas 0, fotografías autorizadas para publicación 0, programaciones activas 0, sin imágenes de CIMA. La ficha mantiene el aviso de bloqueo. |
| Regresiones de aislamiento | PASS. Base `farmafacil_cima_a1`. Ocho pruebas unitarias del maestro en verde. |

## Propuesta de menú lateral

Inventario actual, sin cambios de código:

| Opción | Ruta | Quién la ve | Qué hace |
| --- | --- | --- | --- |
| Dashboard | `/dashboard` | SuperAdmin | Resumen general. |
| Farmacias | `/farmacias` | SuperAdmin y soporte | Gestión de farmacias. |
| Inventario de kioskos | `/inventario-kioskos` | SuperAdmin y soporte | Activos físicos. |
| Proveedores | `/proveedores` | SuperAdmin | Directorio, presupuestos y compras. |
| Clientes | `/clientes` | SuperAdmin | Cuentas PWA, solo lectura. |
| Maestro de productos | `/catalogo` | SuperAdmin | Maestro, con pestaña de taxonomía. |
| Taxonomía | `/catalogo/taxonomia` | SuperAdmin | Repite la pestaña. En este entorno redirige a `?seccion=taxonomia`. |
| Pedidos | `/pedidos` | SuperAdmin | Pedidos, solo lectura. |
| Promociones | `/promociones` | SuperAdmin | Pantalla existente, sin esquema de campañas. |
| Contratos | `/contratos` | SuperAdmin | Suscripciones. Los PDF siguen pendientes. |
| Tarifas y simulador | `/tarifas` | SuperAdmin | Tarifas y simulador. |
| Usuarios | `/usuarios` | SuperAdmin | Usuarios. |
| Emails | `/emails` | SuperAdmin | Plantillas y borradores. |
| Configuración | `/configuracion` | SuperAdmin | Configuración. |
| Centro de ayuda | `/ayuda` | SuperAdmin | Ayuda, hoy separada del resto de entradas. |

El soporte seguiría viendo solo Farmacias e Inventario de kioskos.

Grupos desplegables propuestos:

### Gestión general

- Dashboard.
- Farmacias.
- Inventario de kioskos.
- Clientes.

### Productos y proveedores

- Maestro de productos. La taxonomía permanece como pestaña, no como segunda entrada.
- Proveedores.

### Gestión comercial

- Pedidos.
- Promociones. Se conserva porque la ruta existe, aunque todavía no hay campañas.
- Contratos.
- Tarifas y simulador.

### Administración

- Usuarios.
- Emails.

### Sistema

- Configuración.
- Centro de ayuda.

No se crean Facturación, Tesorería, Estadísticas ni Historial de incidencias: no tienen pantalla. Las incidencias del maestro siguen en su pestaña. Perfil sigue en el menú de usuario, en `/perfil`. La ruta `/catalogo/taxonomia` se conserva aunque desaparezca del lateral. El grupo de la opción activa quedaría abierto y la opción, destacada.

## Capturas

![Indicadores](a41/indicadores.png)

![Orden por nombre](a41/orden-nombre.png)

![Laboratorios](a41/laboratorios.png)

El entorno de `http://127.0.0.1:3080` queda en marcha para la siguiente validación. La fase B.0 no se ha iniciado.
