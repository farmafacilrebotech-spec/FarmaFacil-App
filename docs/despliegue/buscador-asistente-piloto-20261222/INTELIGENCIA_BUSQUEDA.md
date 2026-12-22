# Inteligencia de búsqueda — diseño previo (bloque 7)

Estado: **diseño únicamente**. No hay recogida de datos reales, ni migración de analítica, ni envío a IA externa.

## Objetivo

Detectar términos comerciales sin resultados y proponer mejoras del diccionario común, siempre con revisión de SuperAdmin.

Ruta prevista: **Productos y proveedores → Inteligencia de búsqueda**.

## Privacidad

- No registrar cada pulsación.
- No almacenar conversaciones ni la consulta libre original.
- No almacenar nombre, email, teléfono, dirección, IP, cliente, sesión ni dispositivo.
- No usar hashes de búsquedas sensibles como anonimización.
- Excluir consultas clínicas, síntomas, patologías y medicación **antes** de persistir.
- Persistir solo términos comerciales permitidos, categorías controladas y recuentos agregados.
- Umbral mínimo de frecuencia (propuesta: 5 búsquedas finalizadas del mismo término normalizado en 7 días) antes de mostrar un término.
- Una búsqueda de cliente **nunca** modifica el diccionario global.
- Toda asociación nueva queda `pending` hasta aprobación, rechazo, edición o desactivación.

## Esquema propuesto (no aplicado)

```sql
-- NO EJECUTAR sin autorización expresa.
CREATE TABLE public.search_intel_term_daily (
  day date NOT NULL,
  channel text NOT NULL CHECK (channel IN ('kiosk', 'customer_app', 'pharmacy_panel')),
  term_norm text NOT NULL,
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
  action text NOT NULL,
  snapshot jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
```

Las tablas de diccionario ya creadas en la migración 161 (`search_synonym_groups`, `search_synonym_terms`) permiten ampliar asociaciones más adelante sin cambiar el código de los canales. SuperAdmin podrá editarlas en una fase posterior.

## Indicadores

- Total de búsquedas finalizadas
- Porcentaje con / sin resultados
- Términos comerciales sin coincidencias
- Sinónimos pendientes
- Evolución de eficacia
- Diferencias agregadas por canal

## Coste estimado

- Almacenamiento: recuentos diarios, no eventos. Orden de magnitud: < 5 MB/mes con umbral.
- Cómputo: incremento en el RPC de búsqueda ya existente, sin llamada extra de IA.
- Revisión humana: SuperAdmin, sin automatizar altas al diccionario.

## Qué no se hace en este bloque

- No se activa recogida.
- No se ejecuta esta migración.
- No se envían términos a servicios externos de IA.
