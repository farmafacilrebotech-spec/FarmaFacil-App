# Inteligencia de búsqueda — propuesta independiente

Estado: **diseño únicamente**. No hay recogida de datos reales, ni migración de analítica, ni envío a IA externa. Esta propuesta no forma parte del despliegue del buscador y del asistente.

Ruta prevista: **Productos y proveedores → Inteligencia de búsqueda**.

## 1. Objetivo

Detectar qué buscan los usuarios, qué términos comerciales no encuentran resultados y cómo mejorar el diccionario común de FarmaFácil, siempre con revisión de SuperAdmin.

## 2. Privacidad y seguridad

- No registrar cada pulsación. Solo búsquedas finalizadas, tras debounce o envío.
- No almacenar conversaciones completas ni la consulta libre original.
- No almacenar nombre, email, teléfono, dirección, IP, identificador de cliente, sesión ni dispositivo.
- No usar hashes de búsquedas sensibles como sustituto de la anonimización.
- Excluir consultas clínicas, patologías, síntomas, medicación y cualquier contenido potencialmente sensible **antes** de persistir.
- Persistir únicamente términos comerciales permitidos, categorías controladas y recuentos agregados.
- Umbral mínimo: no mostrar un término hasta 5 búsquedas finalizadas del mismo término normalizado en 7 días, sumando canales.
- Una búsqueda de cliente **nunca** modifica el diccionario global.
- Toda asociación nueva queda `pending` hasta aprobación, rechazo, edición o desactivación.
- No enviar estos datos a servicios externos de IA.

## 3. Qué se registra

Solo cuando la búsqueda ha terminado y el término supera el filtro comercial:

1. Registro agregado de búsquedas sin resultados.
2. Frecuencia de términos comerciales normalizados.
3. Detección de sinónimos potenciales, por coocurrencia agregada y revisión humana.
4. Detección de errores ortográficos frecuentes respecto a términos ya existentes.
5. Categorías con muchas búsquedas y pocos resultados.
6. Productos ausentes del maestro, propuestos para revisión, nunca dados de alta solos.
7. Propuestas pendientes.
8. Aprobación, rechazo, edición y desactivación.
9. Historial de modificaciones.
10. Reversión de asociaciones incorrectas, restaurando el estado anterior del grupo.

## 4. Esquema propuesto (no aplicado)

```sql
-- NO EJECUTAR sin autorización expresa.
CREATE TABLE public.search_intel_term_daily (
  day date NOT NULL,
  channel text NOT NULL CHECK (channel IN ('kiosk', 'customer_app', 'pharmacy_panel')),
  term_norm text NOT NULL,
  category_key text,
  searches integer NOT NULL DEFAULT 0,
  with_results integer NOT NULL DEFAULT 0,
  without_results integer NOT NULL DEFAULT 0,
  PRIMARY KEY (day, channel, term_norm)
);

CREATE TABLE public.search_intel_proposals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  kind text NOT NULL CHECK (kind IN ('synonym', 'typo', 'category', 'missing_product')),
  source_term text NOT NULL,
  target_term text,
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'approved', 'rejected', 'disabled')),
  created_at timestamptz NOT NULL DEFAULT now(),
  reviewed_at timestamptz,
  reviewed_by uuid
);

CREATE TABLE public.search_intel_proposal_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  proposal_id uuid NOT NULL REFERENCES public.search_intel_proposals(id),
  action text NOT NULL CHECK (action IN ('create', 'approve', 'reject', 'edit', 'disable', 'revert')),
  snapshot jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
```

Las tablas `search_synonym_groups` y `search_synonym_terms` ya permiten ampliar el diccionario sin cambiar el código de los canales. SuperAdmin editará esas tablas en esta fase posterior.

## 5. Indicadores

- Total de búsquedas finalizadas
- Porcentaje con resultados
- Porcentaje sin resultados
- Términos comerciales sin coincidencias
- Sinónimos pendientes de aprobación
- Evolución de la eficacia del buscador
- Diferencias agregadas por canal

Ningún indicador baja a una farmacia, un cliente o un dispositivo concreto.

## 6. Flujo SuperAdmin

1. Lista de propuestas `pending`.
2. Aprobar: escribe el término en el diccionario y deja historial.
3. Rechazar: no toca el diccionario.
4. Editar: corrige origen o destino antes de aprobar.
5. Desactivar: retira una asociación ya publicada.
6. Revertir: restaura el snapshot anterior.

## 7. Coste estimado

- Almacenamiento: recuentos diarios, no eventos. Menos de 5 MB/mes con el umbral de 5.
- Cómputo: un incremento en el RPC de búsqueda ya existente, sin llamada extra de IA.
- Revisión humana: SuperAdmin. Sin altas automáticas al diccionario.
- Coste de IA externa: 0 €. Los términos no salen de FarmaFácil.

## 8. Qué no se hace ahora

- No se activa recogida.
- No se ejecuta esta migración.
- No se crea todavía la pantalla de SuperAdmin.
- No se envían términos a servicios externos de IA.
