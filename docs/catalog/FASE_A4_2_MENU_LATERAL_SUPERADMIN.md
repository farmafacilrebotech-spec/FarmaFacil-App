# Fase A.4.2 — Menú lateral de SuperAdmin

Entorno: worktree `FarmaFacil-App-catalogo-maestro-cima`, rama `feature/catalogo-maestro-cima`, base `farmafacil_cima_a1`, `http://127.0.0.1:3080`.

No se ha copiado código de otras ramas. No hay push ni fusión. La fase B.0 no se ha iniciado.

## Commits

| Commit | Contenido |
| --- | --- |
| `74c87d2` | A.4.1. Ordenación, formato español, indicadores y texto de imágenes. |
| El de esta entrega | Agrupación del menú lateral, sin mezclarlo con el maestro. |

## Inventario en la rama actual

| Opción | Ruta | Permiso de menú | Protección de servidor | Estado |
| --- | --- | --- | --- | --- |
| Dashboard | `/dashboard` | SuperAdmin | El layout exige sesión de plataforma | Pantalla existente |
| Farmacias | `/farmacias` | SuperAdmin y soporte | El layout exige sesión de plataforma | Pantalla existente |
| Inventario de kioskos | `/inventario-kioskos` | SuperAdmin y soporte | El layout exige sesión de plataforma | Pantalla existente |
| Clientes | `/clientes` | Solo SuperAdmin | El layout exige sesión de plataforma | Pantalla existente, solo lectura |
| Maestro de productos | `/catalogo` | Solo SuperAdmin | En este entorno exige SuperAdmin aislado | Operativo |
| Taxonomía | `/catalogo/taxonomia` | Sin entrada propia | En este entorno redirige a la pestaña del maestro. Fuera de él exige acceso de plataforma | Ruta conservada |
| Proveedores | `/proveedores` | Solo SuperAdmin | El layout exige sesión de plataforma | Pantalla existente |
| Pedidos | `/pedidos` | SuperAdmin | El layout exige sesión de plataforma | Pantalla existente. En esta base aislada la página consulta Supabase y no puede completarse |
| Promociones | `/promociones` | SuperAdmin | El layout exige sesión de plataforma | Pantalla existente, sin esquema de campañas |
| Contratos | `/contratos` | SuperAdmin | El layout exige sesión de plataforma | Suscripciones. Los PDF siguen pendientes |
| Tarifas y simulador | `/tarifas` | SuperAdmin | El layout exige sesión de plataforma | Pantalla existente |
| Emails | `/emails` | Solo SuperAdmin | El layout exige sesión de plataforma | Plantillas y borradores |
| Usuarios | `/usuarios` | Solo SuperAdmin | El layout exige sesión de plataforma | Pantalla de preparación, sin listado real |
| Configuración | `/configuracion` | SuperAdmin | El layout exige sesión de plataforma | Pantalla existente |
| Centro de ayuda | `/ayuda` | Quien entra al shell, incluido soporte | El layout exige sesión de plataforma. La página además consulta audiencias | Antes estaba al pie. Ahora está en Sistema |
| Perfil | `/perfil` | Menú de usuario, no lateral | El layout exige sesión de plataforma | Conservado fuera del lateral |

Los roles de plataforma de esta rama son `PLATFORM_SUPERADMIN` y `PLATFORM_SUPPORT`. No existe un rol SuperAdmin Comercial. La matriz de permisos no se ha modificado. Soporte sigue viendo Farmacias, Inventario de kioskos y Centro de ayuda.

## Comparativa con otras ramas

Inspección de solo lectura. Nada se ha fusionado ni copiado.

| Funcionalidad | Dónde aparece | Ruta | Estado | En esta rama | Conflicto si se integra |
| --- | --- | --- | --- | --- | --- |
| Facturación, facturas emitidas y recibidas | Documento de requisitos del 25 de noviembre en `integration/farmafacil-staging-2026-11-24` | No hay | No implementado. El documento dice que no autoriza código | No | Habría que crear pantallas y permisos. No hay ruta que enlazar |
| Tesorería y movimientos bancarios | El mismo documento. La migración 076 concede permisos de compras solo a SuperAdmin | No hay pantalla de tesorería | Parcial en permisos de compras, sin conciliación | No | El menú no debe anticipar una pantalla que no existe |
| Estadísticas | El documento las sitúa en un dashboard enriquecido | No hay `/estadisticas` | No implementado | No | Los indicadores del maestro no son ese módulo |
| Historial de incidencias de kioskos | Worktree `kiosk-error-history`, rama `feature/kiosk-error-history` | `/historial-errores-kioskos` | Archivos sin commit. Permiso nuevo `platform.kiosk_errors.read`, visible también para soporte | No | Integrarlo cambiaría permisos y el menú de soporte. Queda fuera |
| Calendario de citas y Calendly | Índice de pantallas y el documento del 25 de noviembre | No hay | `FUT-AGENDA`, no publicado | No | No hay integración que reutilizar |
| Cartera de farmacias | Worktree `cartera-farmacias-import-template` y el documento del 25 de noviembre | No hay ruta de cartera. El menú de ese worktree sigue siendo el plano anterior | `FUT-CARTERA`, no publicado | No | No sustituye a Farmacias |
| Gestión comercial y contratos | `/contratos` ya está en esta rama. El worktree `commercial-contracts-v1` no añade otra ruta de menú | `/contratos` | Suscripciones existentes. PDF pendiente | Sí, la pantalla actual | El trabajo de PDF no está fusionado |

## Menú anterior

Lista plana: Dashboard, Farmacias, Inventario kioskos, Proveedores, Clientes, Maestro de productos, Taxonomía, Pedidos, Promociones, Contratos, Tarifas y simulador, Usuarios, Emails, Configuración. Centro de ayuda iba aparte, al pie.

## Menú implementado

Grupos desplegables. La opción activa conserva el resaltado turquesa y la barra de color primario. El grupo de la página actual se abre solo. Los grupos que el usuario abre se recuerdan durante la navegación. En el móvil el menú sigue siendo el panel lateral.

### Gestión general

Dashboard, Farmacias, Inventario de kioskos, Clientes.

### Productos y proveedores

Maestro de productos, Proveedores.

### Gestión comercial

Pedidos, Promociones, Contratos, Tarifas y simulador.

### Comunicación y análisis

Emails.

### Sistema

Usuarios, Configuración, Centro de ayuda.

No se muestra Administración y finanzas porque Facturación y Tesorería no tienen ruta. No se muestran Calendario de citas, Estadísticas ni Historial de incidencias. Usuarios conserva su nombre actual: la pantalla no gestiona todavía una matriz de permisos. Perfil sigue en el menú de usuario.

## Menú objetivo tras la futura integración

Cuando existan rutas y permisos, y solo entonces:

- Administración y finanzas: Facturación y Tesorería.
- Comunicación y análisis: Calendario de citas y Estadísticas, junto a Emails.
- Sistema: Historial de incidencias, y el nombre Usuarios y permisos si esa pantalla llega a existir.
- Cartera de farmacias, en el grupo que se decida al integrarla. Hoy no tiene ruta.

El historial de kioskos, si se integra, debe conservar el permiso `platform.kiosk_errors.read` y decidirse si soporte lo ve. Hoy soporte no tiene ese permiso en esta rama.

## Pruebas

| Prueba | Resultado |
| --- | --- |
| Navegación por las opciones existentes | PASS. Las rutas responden. Taxonomía redirige a la pestaña del maestro. Pedidos y ayuda, en esta base aislada, dependen de Supabase y muestran el error previo de cliente no configurado |
| Apertura y cierre de grupos | PASS. Gestión comercial se abre y muestra sus cuatro opciones |
| Resaltado de la ruta activa | PASS. Maestro de productos queda marcado en el catálogo y también al entrar por la ruta de taxonomía |
| Conservación del estado | PASS. Productos y Gestión comercial siguen abiertos al volver al maestro |
| Permisos | PASS. La matriz no cambia. La prueba de soporte solo deja Farmacias, Inventario de kioskos y Centro de ayuda. No hay rol Comercial que probar |
| Enlaces rotos | PASS. No se han creado enlaces sin ruta |
| Grupos vacíos | PASS. Administración y finanzas no se muestra |
| Taxonomía desde el maestro | PASS. La pestaña abre categorías y subcategorías |
| Maestro | PASS. Siguen 42.096 referencias y el indicador 1.394 |
| Móvil | PASS. El panel lateral agrupa las opciones y se desplaza si no caben |
| Teclado | PASS. Los grupos son botones con `aria-expanded` y la opción activa usa `aria-current` |

## Conflictos pendientes

- Historial de errores de kioskos está sin commit en otro worktree y usa un permiso que esta rama no tiene.
- Facturación, tesorería, estadísticas, calendario y cartera no tienen pantalla en ninguna rama inspeccionada. Están descritos como trabajo futuro en el documento del 25 de noviembre.
- Varias pantallas del shell siguen llamando a Supabase. En `farmafacil_cima_a1` eso no es un fallo del menú, pero impide recorrerlas con datos.

## Archivos

- `lib/navigation.ts`
- `lib/navigation-groups.test.ts`
- `components/layout/sidebar.tsx`
- `components/layout/app-shell.tsx`
- `lib/catalog/master-admin.test.ts`
- `docs/catalog/FASE_A4_2_MENU_LATERAL_SUPERADMIN.md`

## Capturas

![Opción activa](a42/menu-activo.png)

![Grupos](a42/menu-grupos.png)

![Maestro conservado](a42/maestro-conservado.png)

El entorno de `http://127.0.0.1:3080` queda en el maestro para la validación visual.
