# Kiosko de laboratorio — tablet Android convencional (STAGING)

Identificador: **KSK-LAB-001**  
Tipo: laboratorio  
Farmacia STAGING: **Farmacia Piloto Integral**  
URL: `https://farmafacil-staging.vercel.app/k`

Este procedimiento no toca el kiosko físico de Farmacia Margarita Taurá, no usa KSK-0001 y no crea dispositivos en producción.

## Qué se reutiliza

- Acceso web `/k` y vinculación `/k/pair`.
- APK de staging **FarmaFácil TEST** (`solutions.farmafacil.kiosk.staging.debug`), si se prefiere a Chrome.
- Ticket y QR de seguimiento ya visibles en pantalla tras crear el pedido.
- Emparejamiento por código de un solo uso generado en Dispositivos de la farmacia.

La impresora ICOD no es necesaria. Si no hay impresora, el pedido sigue creado y el ticket permanece en pantalla.

## Opción recomendada: Chrome en la tablet

1. En la tablet, abrir Chrome.
2. Ir a `https://farmafacil-staging.vercel.app/k`.
3. Si pide vincular, dejar esa pantalla abierta.
4. En un ordenador, entrar en STAGING como SuperAdmin.
5. Abrir Farmacias → **Farmacia Piloto Integral** → pestaña **Kiosko**  
   `https://farmafacil-staging.vercel.app/farmacias/f55f94af-2d0f-424b-81d3-a4f687abd495?tab=kiosko`
6. Pulsar **Generar código**. El código caduca a los 10 minutos.
7. En la tablet, introducir el código y un nombre, por ejemplo `KSK-LAB-001`.
8. Comprobar que carga el kiosko de Farmacia Piloto Integral.

El emparejamiento de STAGING no sirve en producción, y al revés.

## Opción APK de staging

Usar solo la APK TEST. No instalar la APK de producción en esta tablet de laboratorio.

```bash
cd android-kiosk
export JAVA_HOME=/opt/homebrew/opt/openjdk@17
./gradlew :app:assembleStagingDebug
```

Salida:

```text
android-kiosk/app/build/outputs/apk/staging/debug/app-staging-debug.apk
```

Instalar desde el explorador de archivos. La APK abre `https://farmafacil-staging.vercel.app/k` y bloquea el host de producción. Después, vincular igual que en Chrome.

## Comprobaciones

- El banner naranja de STAGING está visible.
- El catálogo, la búsqueda, el carrito y el pedido ficticio funcionan.
- Tras crear el pedido se ven el ticket y el QR, aunque no haya impresora.
- Inventario kioskos → filtro **Laboratorio** muestra KSK-LAB-001.
- El recuento **Disponibles** no incluye KSK-LAB-001.
- No se ha generado contrato ni factura.

## Prohibido

- Desvincular o modificar el kiosko de Farmacia Margarita Taurá.
- Usar KSK-0001 o códigos de producción.
- Crear KSK-LAB-001 en producción hasta revisar esta solución.
