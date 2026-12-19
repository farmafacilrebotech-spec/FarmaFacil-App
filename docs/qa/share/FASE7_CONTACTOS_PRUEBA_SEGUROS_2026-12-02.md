# Fase7 · Sustituir contactos reales por datos de prueba seguros

Farmacia QA: **TEST Fase7 QR Requests 20261021**  
`pharmacy_id = 98ea2742-5b57-4271-8448-b132cae70598`  
Público: `/e/2mo6cq0yjss6ratr`

## Objetivo

Evitar destinos reales de comunicación (teléfono / WhatsApp / email) en staging.  
**No sobrescribir personalizaciones de otras farmacias.**  
Identidad fiscal/titular: solo SuperAdmin.

## Valores de prueba recomendados (sin destinos reales)

| Campo | Valor seguro |
|---|---|
| Teléfono público | `600000000` |
| WhatsApp | `600000000` |
| Email público | `fase7.contacto@farmafacil.test` |
| Web (si aplica) | vacío o `https://example.test/fase7` |

## Cómo aplicar (staging DB, una sola farmacia)

El contacto público editable por la farmacia está en `pharmacy_settings` (Configuración tenant). Ejecutar **solo** en Supabase staging:

```sql
UPDATE public.pharmacy_settings
SET
  phone = '600000000',
  whatsapp = '600000000',
  email = 'fase7.contacto@farmafacil.test',
  updated_at = now()
WHERE pharmacy_id = '98ea2742-5b57-4271-8448-b132cae70598';
```

Comprobar:

```sql
SELECT pharmacy_id, phone, whatsapp, email
FROM public.pharmacy_settings
WHERE pharmacy_id = '98ea2742-5b57-4271-8448-b132cae70598';
```

Alternativa UI: Configuración de Fase7 → teléfono / WhatsApp / correo con los valores de prueba (no desde el asistente).

## No hacer

- No usar números o correos reales de la farmacia piloto.
- No propagar el UPDATE sin `WHERE id = …`.
- No tocar producción.
