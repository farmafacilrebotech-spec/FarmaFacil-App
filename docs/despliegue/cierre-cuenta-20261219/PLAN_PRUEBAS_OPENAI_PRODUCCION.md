# Plan de pruebas reales y limitadas de OpenAI en producción

Estado: preparado. **No activar flags. No consumir API. No aplicar 154.**

## Estado actual de producción

- `OPENAI_API_KEY`: presente
- `OPENAI_MODEL`: presente
- `ASSISTANT_CUSTOMER_WEB`: ausente
- `ASSISTANT_VOICE_DICTATION`: ausente
- Integral: asistente `demo`, cupo 50, consumo 0
- Aurelia: sin asistente

No copiar la clave de producción a STAGING.

## Orden, solo con autorización final

1. Publicar el bloque A si aún no está publicado.
2. Aplicar 154 si se autoriza el piloto personalizado de Integral.
3. Activar `ASSISTANT_CUSTOMER_WEB=on`.
4. Activar `ASSISTANT_VOICE_DICTATION=on`.
5. No usar `activate_contracted`.
6. No modificar Farmacia Aurelia.

## Datos ficticios de prueba, solo en Integral y con autorización

No cargar estos datos hasta la autorización de pruebas reales.

- Horario: lunes a viernes 09:00-14:00 y 17:00-20:30. Sábados 09:30-13:30. Domingo cerrado. Dato ficticio QA.
- FAQ: «¿Cuál es el horario de prueba?» → «Horario ficticio QA: lunes a viernes 9:00-14:00 y 17:00-20:30.»
- FAQ: «¿Hacéis SPD de prueba?» → «Sí, el SPD ficticio de Integral QA se consulta en el mostrador.»
- Instrucciones: «Responde con datos ficticios de esta farmacia de prueba. No inventes precios.»
- Servicios: «SPD ficticio QA. Medición de tensión ficticia QA.»

## Pruebas limitadas

1. FAQ u horario publicados: respuesta determinista, sin OpenAI y sin incrementar cupo.
2. Una pregunta abierta de producto ficticio: respuesta real de GPT, modelo configurado, incremento de consumo solo en Integral.
3. Dictado: una frase ficticia con Whisper, revisar el texto y enviarlo a mano.
4. Confirmar que no aparece una respuesta simulada presentada como GPT.
5. Farmacia sin IA, por ejemplo Aurelia: `module_disabled`.
6. Aislamiento: Integral no lee FAQs, horarios ni catálogo de otra farmacia.
7. Cupo: no agotar el cupo real de 50 en la primera prueba. Como máximo 2 o 3 llamadas de pago.
8. Caducidad: un piloto vencido no consume OpenAI. Volver a demo solo aplica a farmacias que nunca tuvieron piloto `ai_personalized` o cuyo entitlement demo sigue vigente de forma independiente. Un piloto personalizado vencido pierde el acceso; no degrada a demo.

## Reversión de la activación

1. Devolver `ASSISTANT_CUSTOMER_WEB` y `ASSISTANT_VOICE_DICTATION` a ausente u off.
2. Si 154 se aplicó y hay que revertir el modo personalizado, restaurar las funciones de `backup-produccion/`.
3. El consumo ya registrado no se borra.
