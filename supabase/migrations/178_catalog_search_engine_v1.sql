-- =============================================================================
-- 178_catalog_search_engine_v1.sql
-- Motor de búsqueda compartido para STAGING, numerado después del Maestro 162-176.
-- No modifica productos, stock, pedidos ni visibilidad comercial.
-- =============================================================================

-- =============================================================================
-- 161_catalog_search_engine_v1.sql
-- Motor de búsqueda compartido para kiosko, catálogo público y panel.
-- Busca sobre todo el catálogo autorizado ANTES de paginar.
-- No modifica productos, stock, pedidos ni visibilidad comercial.
-- El diccionario queda en tablas para ampliarlo después desde SuperAdmin.
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.search_synonym_groups (
  id text PRIMARY KEY,
  kind text NOT NULL CHECK (kind IN ('exact', 'related')),
  family text NOT NULL,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.search_synonym_terms (
  group_id text NOT NULL REFERENCES public.search_synonym_groups(id) ON DELETE CASCADE,
  term text NOT NULL,
  term_norm text NOT NULL,
  PRIMARY KEY (group_id, term_norm)
);

CREATE INDEX IF NOT EXISTS search_synonym_terms_norm_idx
  ON public.search_synonym_terms (term_norm);

ALTER TABLE public.search_synonym_groups ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.search_synonym_terms ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.search_synonym_groups FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.search_synonym_terms FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.search_synonym_groups TO service_role;
GRANT SELECT ON TABLE public.search_synonym_terms TO service_role;

INSERT INTO public.search_synonym_groups (id, kind, family) VALUES
  ('lipstick', 'exact', 'maquillaje'),
  ('nail-polish', 'exact', 'maquillaje'),
  ('mascara', 'exact', 'maquillaje'),
  ('makeup', 'exact', 'maquillaje'),
  ('condom', 'exact', 'salud sexual'),
  ('toothpaste', 'exact', 'salud bucodental'),
  ('mouthwash', 'exact', 'salud bucodental'),
  ('oral-category', 'exact', 'salud bucodental'),
  ('hair', 'exact', 'cabello'),
  ('face', 'exact', 'cuidado facial'),
  ('lenses', 'exact', 'optica'),
  ('ointment', 'exact', 'botiquin'),
  ('antiage', 'exact', 'cuidado facial'),
  ('shampoo', 'exact', 'cabello'),
  ('sunscreen', 'exact', 'proteccion solar'),
  ('deodorant', 'exact', 'higiene personal'),
  ('diaper', 'exact', 'cuidado infantil'),
  ('moisturizer', 'exact', 'cuidado facial'),
  ('micellar', 'exact', 'cuidado facial'),
  ('serum', 'exact', 'cuidado facial'),
  ('sanitary', 'exact', 'higiene intima'),
  ('intimate', 'exact', 'higiene intima'),
  ('body-wash', 'exact', 'higiene personal'),
  ('lens-solution', 'exact', 'optica'),
  ('anticellulite', 'exact', 'cuidado corporal'),
  ('liquid-forms', 'related', 'formas'),
  ('oral-care', 'related', 'salud bucodental'),
  ('hair-care', 'related', 'cabello')
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.search_synonym_terms (group_id, term, term_norm) VALUES
  ('lipstick', 'pintalabios', 'pintalabios'),
  ('lipstick', 'lipstick', 'lipstick'),
  ('lipstick', 'barra de labios', 'barra de labios'),
  ('lipstick', 'labial', 'labial'),
  ('nail-polish', 'pintauñas', 'pintaunas'),
  ('nail-polish', 'esmalte', 'esmalte'),
  ('nail-polish', 'esmalte de uñas', 'esmalte de unas'),
  ('mascara', 'rimel', 'rimel'),
  ('mascara', 'mascara de pestañas', 'mascara de pestanas'),
  ('makeup', 'maquillaje', 'maquillaje'),
  ('makeup', 'makeup', 'makeup'),
  ('condom', 'preservativo', 'preservativo'),
  ('condom', 'preservativos', 'preservativos'),
  ('condom', 'condon', 'condon'),
  ('condom', 'condones', 'condones'),
  ('condom', 'profilactico', 'profilactico'),
  ('condom', 'profilacticos', 'profilacticos'),
  ('toothpaste', 'pasta de dientes', 'pasta de dientes'),
  ('toothpaste', 'dentifrico', 'dentifrico'),
  ('toothpaste', 'pasta dental', 'pasta dental'),
  ('mouthwash', 'enjuague bucal', 'enjuague bucal'),
  ('mouthwash', 'colutorio', 'colutorio'),
  ('oral-category', 'bucodental', 'bucodental'),
  ('oral-category', 'salud bucodental', 'salud bucodental'),
  ('oral-category', 'dental', 'dental'),
  ('hair', 'pelo', 'pelo'),
  ('hair', 'cabello', 'cabello'),
  ('hair', 'capilar', 'capilar'),
  ('face', 'cara', 'cara'),
  ('face', 'rostro', 'rostro'),
  ('face', 'facial', 'facial'),
  ('lenses', 'lentillas', 'lentillas'),
  ('lenses', 'lentes de contacto', 'lentes de contacto'),
  ('ointment', 'pomada', 'pomada'),
  ('ointment', 'ungüento', 'unguento'),
  ('antiage', 'antiedad', 'antiedad'),
  ('antiage', 'antiaging', 'antiaging'),
  ('antiage', 'antiage', 'antiage'),
  ('shampoo', 'champu', 'champu'),
  ('shampoo', 'shampoo', 'shampoo'),
  ('sunscreen', 'protector solar', 'protector solar'),
  ('sunscreen', 'fotoprotector', 'fotoprotector'),
  ('deodorant', 'desodorante', 'desodorante'),
  ('diaper', 'pañal', 'panal'),
  ('moisturizer', 'hidratante', 'hidratante'),
  ('micellar', 'agua micelar', 'agua micelar'),
  ('serum', 'serum', 'serum'),
  ('sanitary', 'compresa', 'compresa'),
  ('sanitary', 'tampon', 'tampon'),
  ('intimate', 'higiene intima', 'higiene intima'),
  ('body-wash', 'gel de baño', 'gel de bano'),
  ('lens-solution', 'liquido lentillas', 'liquido lentillas'),
  ('lens-solution', 'solucion lentillas', 'solucion lentillas'),
  ('anticellulite', 'anticelu', 'anticelu'),
  ('anticellulite', 'anticelulitico', 'anticelulitico'),
  ('liquid-forms', 'liquido', 'liquido'),
  ('liquid-forms', 'solucion', 'solucion'),
  ('liquid-forms', 'locion', 'locion'),
  ('liquid-forms', 'fluido', 'fluido'),
  ('oral-care', 'dientes', 'dientes'),
  ('oral-care', 'bucal', 'bucal'),
  ('hair-care', 'pelo', 'pelo'),
  ('hair-care', 'cabello', 'cabello')
ON CONFLICT (group_id, term_norm) DO NOTHING;

INSERT INTO public.search_synonym_groups (id, kind, family) VALUES
  ('cotton', 'exact', 'higiene personal'),
  ('hand-cream', 'exact', 'manos y pies'),
  ('foot-cream', 'exact', 'manos y pies'),
  ('vitamin', 'exact', 'complementos'),
  ('nutrition', 'exact', 'nutricion'),
  ('sport', 'exact', 'deporte'),
  ('ortho', 'exact', 'ortopedia'),
  ('glasses', 'exact', 'optica'),
  ('eye-drops', 'exact', 'optica'),
  ('baby-care', 'exact', 'cuidado infantil'),
  ('dermo', 'exact', 'dermocosmetica'),
  ('body', 'exact', 'cuidado corporal'),
  ('first-aid', 'exact', 'botiquin'),
  ('aftershave', 'exact', 'higiene personal'),
  ('razor', 'exact', 'higiene personal'),
  ('cotton-pads', 'exact', 'cuidado facial'),
  ('lip-care', 'exact', 'cuidado facial'),
  ('hand-sanitizer', 'exact', 'higiene personal'),
  ('insect', 'exact', 'botiquin'),
  ('thermometer', 'exact', 'botiquin'),
  ('bandage', 'exact', 'botiquin'),
  ('pregnancy-test', 'exact', 'salud sexual'),
  ('lubricant', 'exact', 'salud sexual'),
  ('baby-wipe', 'exact', 'cuidado infantil'),
  ('baby-bottle', 'exact', 'cuidado infantil'),
  ('sunscreen-kids', 'related', 'proteccion solar'),
  ('face-care', 'related', 'cuidado facial'),
  ('body-care', 'related', 'cuidado corporal')
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.search_synonym_terms (group_id, term, term_norm) VALUES
  ('cotton', 'bastoncillo', 'bastoncillo'),
  ('cotton', 'bastoncillos', 'bastoncillos'),
  ('hand-cream', 'crema de manos', 'crema de manos'),
  ('foot-cream', 'crema de pies', 'crema de pies'),
  ('vitamin', 'vitamina', 'vitamina'),
  ('vitamin', 'complemento', 'complemento'),
  ('nutrition', 'nutricion', 'nutricion'),
  ('sport', 'deporte', 'deporte'),
  ('sport', 'isotonico', 'isotonico'),
  ('ortho', 'ortopedia', 'ortopedia'),
  ('ortho', 'munhequera', 'munhequera'),
  ('glasses', 'gafas', 'gafas'),
  ('eye-drops', 'colirio', 'colirio'),
  ('eye-drops', 'lagrimas artificiales', 'lagrimas artificiales'),
  ('baby-care', 'infantil', 'infantil'),
  ('baby-care', 'bebe', 'bebe'),
  ('dermo', 'dermocosmetica', 'dermocosmetica'),
  ('body', 'corporal', 'corporal'),
  ('body', 'cuerpo', 'cuerpo'),
  ('first-aid', 'botiquin', 'botiquin'),
  ('first-aid', 'tirita', 'tirita'),
  ('first-aid', 'aposito', 'aposito'),
  ('aftershave', 'after shave', 'after shave'),
  ('aftershave', 'aftershave', 'aftershave'),
  ('razor', 'cuchilla', 'cuchilla'),
  ('razor', 'maquinilla', 'maquinilla'),
  ('cotton-pads', 'disco desmaquillante', 'disco desmaquillante'),
  ('lip-care', 'protector labial', 'protector labial'),
  ('lip-care', 'cacao', 'cacao'),
  ('hand-sanitizer', 'gel hidroalcoholico', 'gel hidroalcoholico'),
  ('insect', 'repelente', 'repelente'),
  ('insect', 'antimosquitos', 'antimosquitos'),
  ('thermometer', 'termometro', 'termometro'),
  ('bandage', 'venda', 'venda'),
  ('pregnancy-test', 'test de embarazo', 'test de embarazo'),
  ('lubricant', 'lubricante', 'lubricante'),
  ('baby-wipe', 'toallita', 'toallita'),
  ('baby-bottle', 'biberon', 'biberon'),
  ('sunscreen-kids', 'solar infantil', 'solar infantil'),
  ('face-care', 'cuidado facial', 'cuidado facial'),
  ('body-care', 'cuidado corporal', 'cuidado corporal')
ON CONFLICT (group_id, term_norm) DO NOTHING;

CREATE OR REPLACE FUNCTION public.ff_search_norm_v1(p text)
RETURNS text
LANGUAGE sql
IMMUTABLE
SET search_path = pg_catalog, public
AS $$
  SELECT trim(both FROM regexp_replace(
    regexp_replace(public.ff_public_catalog_norm_v1(COALESCE(p, '')), '[^a-z0-9]+', ' ', 'g'),
    '\s+', ' ', 'g'
  ));
$$;

CREATE OR REPLACE FUNCTION public.ff_search_singular_v1(p text)
RETURNS text
LANGUAGE plpgsql
IMMUTABLE
SET search_path = pg_catalog, public
AS $$
DECLARE
  t text := COALESCE(p, '');
BEGIN
  IF length(t) <= 3 THEN
    RETURN t;
  END IF;
  IF t LIKE '%ces' AND length(t) > 4 THEN
    RETURN left(t, length(t) - 3) || 'z';
  END IF;
  IF t LIKE '%es' AND length(t) > 4 AND t NOT LIKE '%ses' THEN
    RETURN left(t, length(t) - 2);
  END IF;
  IF t LIKE '%s' AND t NOT LIKE '%ss' THEN
    RETURN left(t, length(t) - 1);
  END IF;
  RETURN t;
END;
$$;

-- =============================================================================
-- 162_catalog_search_engine_perf_v1.sql
-- Acelera el motor 161: la consulta se prepara una vez y cada producto
-- se compara con operaciones de texto baratas. No modifica productos,
-- stock, pedidos ni visibilidad comercial.
-- =============================================================================

CREATE OR REPLACE FUNCTION public.ff_search_expand_exact_v1(p_term text)
RETURNS text[]
LANGUAGE plpgsql
STABLE
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_norm text := public.ff_search_norm_v1(p_term);
  v_sing text := public.ff_search_singular_v1(v_norm);
  v_out text[];
BEGIN
  SELECT ARRAY(
    SELECT DISTINCT x
    FROM (
      SELECT v_norm AS x
      UNION ALL
      SELECT v_sing
      UNION ALL
      SELECT t.term_norm
      FROM public.search_synonym_terms t
      JOIN public.search_synonym_groups g ON g.id = t.group_id
      WHERE g.active IS TRUE
        AND g.kind = 'exact'
        AND t.group_id IN (
          SELECT t2.group_id
          FROM public.search_synonym_terms t2
          WHERE t2.term_norm IN (v_norm, v_sing)
             OR public.ff_search_singular_v1(t2.term_norm) IN (v_norm, v_sing)
        )
      UNION ALL
      SELECT public.ff_search_singular_v1(t.term_norm)
      FROM public.search_synonym_terms t
      JOIN public.search_synonym_groups g ON g.id = t.group_id
      WHERE g.active IS TRUE
        AND g.kind = 'exact'
        AND t.group_id IN (
          SELECT t2.group_id
          FROM public.search_synonym_terms t2
          WHERE t2.term_norm IN (v_norm, v_sing)
             OR public.ff_search_singular_v1(t2.term_norm) IN (v_norm, v_sing)
        )
    ) s
    WHERE x IS NOT NULL AND x <> ''
  ) INTO v_out;
  RETURN COALESCE(v_out, ARRAY[v_norm]);
END;
$$;

CREATE OR REPLACE FUNCTION public.ff_search_haystack_v1(
  p_name text,
  p_brand text,
  p_laboratory text,
  p_category text,
  p_subcategory text,
  p_description text,
  p_national_code text,
  p_ean text,
  p_sku text,
  p_source_family text,
  p_source_subfamily text
)
RETURNS text
LANGUAGE sql
IMMUTABLE
PARALLEL SAFE
AS $$
  SELECT trim(both FROM regexp_replace(
    regexp_replace(
      lower(extensions.unaccent(
        'extensions.unaccent'::regdictionary,
        concat_ws(' ',
          p_name, p_brand, p_laboratory, p_category, p_subcategory, p_description,
          p_national_code, p_ean, p_sku, p_source_family, p_source_subfamily
        )
      )),
      '[^a-z0-9]+', ' ', 'g'
    ),
    '\s+', ' ', 'g'
  ));
$$;

CREATE OR REPLACE FUNCTION public.ff_search_token_in_haystack_v1(
  p_haystack text,
  p_token text
)
RETURNS boolean
LANGUAGE plpgsql
IMMUTABLE
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_token text := COALESCE(p_token, '');
  v_sing text;
  v_word text;
  v_prefix text;
BEGIN
  IF v_token = '' OR p_haystack IS NULL OR p_haystack = '' THEN
    RETURN false;
  END IF;
  IF v_token ~ '[^a-z0-9 ]' THEN
    v_token := public.ff_search_norm_v1(v_token);
  END IF;

  IF p_haystack LIKE '%' || v_token || '%' THEN
    RETURN true;
  END IF;

  v_sing := public.ff_search_singular_v1(v_token);
  IF v_sing IS DISTINCT FROM v_token AND p_haystack LIKE '%' || v_sing || '%' THEN
    RETURN true;
  END IF;

  IF length(v_token) >= 3 AND (
       p_haystack LIKE v_token || '%'
       OR p_haystack LIKE '% ' || v_token || '%'
     ) THEN
    RETURN true;
  END IF;

  IF length(v_token) < 5 THEN
    RETURN false;
  END IF;

  v_prefix := left(v_token, 3);
  IF NOT (
       p_haystack LIKE v_prefix || '%'
       OR p_haystack LIKE '% ' || v_prefix || '%'
     ) THEN
    RETURN false;
  END IF;

  FOREACH v_word IN ARRAY regexp_split_to_array(p_haystack, '\s+')
  LOOP
    IF length(v_word) >= 5
       AND abs(length(v_word) - length(v_token)) <= 1
       AND left(v_word, 2) = left(v_token, 2)
       AND public.ff_search_levenshtein_v1(v_word, v_token) <= 1 THEN
      RETURN true;
    END IF;
    IF length(v_sing) >= 5
       AND length(v_word) >= 5
       AND abs(length(v_word) - length(v_sing)) <= 1
       AND left(v_word, 2) = left(v_sing, 2)
       AND public.ff_search_levenshtein_v1(v_word, v_sing) <= 1 THEN
      RETURN true;
    END IF;
  END LOOP;

  RETURN false;
END;
$$;

CREATE OR REPLACE FUNCTION public.ff_search_prepare_v1(p_query text)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_q text;
  v_clause text;
  v_token text;
  v_stop text[] := ARRAY[
    'a','al','de','del','la','las','el','los','un','una','unos','unas',
    'y','en','con','para','por','que','me','mi','mis','se','su','sus',
    'es','son','hay','busco','buscar','necesito','quiero','algo','producto','productos'
  ];
  v_tokens text[];
  v_prefix text[] := ARRAY[]::text[];
  v_token_groups jsonb := '[]'::jsonb;
  v_clauses jsonb := '[]'::jsonb;
  v_whole text[];
BEGIN
  v_q := public.ff_search_rewrite_query_v1(p_query);
  IF v_q IS NULL OR v_q = '' THEN
    RETURN jsonb_build_object('empty', true, 'clauses', '[]'::jsonb);
  END IF;

  FOREACH v_clause IN ARRAY regexp_split_to_array(v_q, '\s+o\s+')
  LOOP
    v_tokens := ARRAY(
      SELECT tok
      FROM unnest(regexp_split_to_array(trim(v_clause), '\s+')) AS tok
      WHERE tok <> '' AND NOT (tok = ANY (v_stop))
    );
    IF coalesce(array_length(v_tokens, 1), 0) = 0 THEN
      v_tokens := regexp_split_to_array(trim(v_clause), '\s+');
    END IF;
    IF coalesce(array_length(v_prefix, 1), 0) > 0
       AND coalesce(array_length(v_tokens, 1), 0) = 1 THEN
      v_tokens := v_prefix || v_tokens;
    END IF;
    IF coalesce(array_length(v_tokens, 1), 0) >= 2 THEN
      v_prefix := v_tokens[1:array_length(v_tokens, 1) - 1];
    END IF;

    v_whole := public.ff_search_expand_exact_v1(trim(v_clause));
    v_token_groups := '[]'::jsonb;
    FOREACH v_token IN ARRAY v_tokens
    LOOP
      v_token_groups := v_token_groups || jsonb_build_array(
        to_jsonb(public.ff_search_expand_exact_v1(v_token))
      );
    END LOOP;

    v_clauses := v_clauses || jsonb_build_array(
      jsonb_build_object(
        'whole', to_jsonb(v_whole),
        'tokens', v_token_groups
      )
    );
  END LOOP;

  RETURN jsonb_build_object('empty', false, 'clauses', v_clauses);
END;
$$;

CREATE OR REPLACE FUNCTION public.ff_catalog_search_match_prepared_v1(
  p_name text,
  p_brand text,
  p_laboratory text,
  p_category text,
  p_subcategory text,
  p_description text,
  p_national_code text,
  p_ean text,
  p_sku text,
  p_source_family text,
  p_source_subfamily text,
  p_plan jsonb
)
RETURNS boolean
LANGUAGE sql
IMMUTABLE
PARALLEL SAFE
AS $$
  SELECT CASE
    WHEN p_plan IS NULL OR COALESCE((p_plan ->> 'empty')::boolean, false) THEN true
    ELSE EXISTS (
      SELECT 1
      FROM jsonb_array_elements(COALESCE(p_plan -> 'clauses', '[]'::jsonb)) AS clause(value)
      WHERE
        (
          jsonb_array_length(COALESCE(clause.value -> 'whole', '[]'::jsonb)) > 1
          AND EXISTS (
            SELECT 1
            FROM jsonb_array_elements_text(clause.value -> 'whole') AS variant(term)
            WHERE hay.h LIKE '%' || variant.term || '%'
          )
        )
        OR (
          jsonb_array_length(COALESCE(clause.value -> 'tokens', '[]'::jsonb)) > 0
          AND NOT EXISTS (
            SELECT 1
            FROM jsonb_array_elements(clause.value -> 'tokens') AS tok(value)
            WHERE NOT EXISTS (
              SELECT 1
              FROM jsonb_array_elements_text(tok.value) AS variant(term)
              WHERE hay.h LIKE '%' || variant.term || '%'
            )
          )
        )
    )
  END
  FROM (
    SELECT public.ff_search_haystack_v1(
      p_name, p_brand, p_laboratory, p_category, p_subcategory, p_description,
      p_national_code, p_ean, p_sku, p_source_family, p_source_subfamily
    ) AS h
  ) hay;
$$;

CREATE OR REPLACE FUNCTION public.ff_catalog_search_match_v1(
  p_name text,
  p_brand text,
  p_laboratory text,
  p_category text,
  p_subcategory text,
  p_description text,
  p_national_code text,
  p_ean text,
  p_sku text,
  p_source_family text,
  p_source_subfamily text,
  p_query text
)
RETURNS boolean
LANGUAGE sql
STABLE
SET search_path = pg_catalog, public
AS $$
  SELECT public.ff_catalog_search_match_prepared_v1(
    p_name, p_brand, p_laboratory, p_category, p_subcategory, p_description,
    p_national_code, p_ean, p_sku, p_source_family, p_source_subfamily,
    public.ff_search_prepare_v1(p_query)
  );
$$;

REVOKE ALL ON FUNCTION public.ff_search_haystack_v1(text, text, text, text, text, text, text, text, text, text, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.ff_search_expand_exact_v1(text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.ff_search_token_in_haystack_v1(text, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.ff_search_prepare_v1(text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.ff_catalog_search_match_prepared_v1(text, text, text, text, text, text, text, text, text, text, text, jsonb) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.ff_catalog_search_match_v1(text, text, text, text, text, text, text, text, text, text, text, text) FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.ff_search_prepare_v1(text) TO postgres, service_role;
GRANT EXECUTE ON FUNCTION public.ff_catalog_search_match_prepared_v1(text, text, text, text, text, text, text, text, text, text, text, jsonb)
  TO postgres, service_role;
GRANT EXECUTE ON FUNCTION public.ff_catalog_search_match_v1(text, text, text, text, text, text, text, text, text, text, text, text)
  TO postgres, service_role;

-- Recreate channel RPCs: prepare the query once, then match each product.

CREATE OR REPLACE FUNCTION public.ff_kiosk_search_products_v1(p_credential_hash text, p_query text DEFAULT NULL::text, p_limit integer DEFAULT 40, p_offset integer DEFAULT 0)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE
  v_session public.pharmacy_device_sessions%ROWTYPE;
  v_device public.pharmacy_devices%ROWTYPE;
  v_q text;
  v_q_like text;
  v_limit integer;
  v_offset integer;
  v_items jsonb;
  v_has_more boolean;
  v_mode text;
  v_plan jsonb;
BEGIN
  IF p_credential_hash IS NULL OR length(btrim(p_credential_hash)) = 0 THEN
    RETURN jsonb_build_object('status', 'session_invalid');
  END IF;

  v_limit := greatest(1, least(COALESCE(p_limit, 40), 80));
  v_offset := greatest(0, least(COALESCE(p_offset, 0), 10000));
  v_q := nullif(btrim(COALESCE(p_query, '')), '');
  IF v_q IS NOT NULL AND length(v_q) > 120 THEN
    v_q := left(v_q, 120);
  END IF;

  IF v_q IS NOT NULL THEN
    v_q_like := replace(
      replace(
        replace(v_q, E'\\', E'\\\\'),
        '%',
        E'\\%'
      ),
      '_',
      E'\\_'
    );
  END IF;

  SELECT * INTO v_session
  FROM public.pharmacy_device_sessions
  WHERE credential_hash = btrim(p_credential_hash)
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('status', 'session_invalid');
  END IF;

  IF v_session.revoked_at IS NOT NULL OR v_session.expires_at <= pg_catalog.now() THEN
    RETURN jsonb_build_object('status', 'session_revoked');
  END IF;

  SELECT * INTO v_device
  FROM public.pharmacy_devices
  WHERE id = v_session.device_id;

  IF NOT FOUND OR v_device.status <> 'active' OR v_device.revoked_at IS NOT NULL THEN
    RETURN jsonb_build_object('status', 'session_revoked');
  END IF;

  IF v_device.pharmacy_id IS DISTINCT FROM v_session.pharmacy_id THEN
    RETURN jsonb_build_object('status', 'session_invalid');
  END IF;

  IF NOT public.ff_kiosk_pharmacy_runtime_allowed(v_session.pharmacy_id) THEN
    RETURN jsonb_build_object('status', 'commercially_blocked');
  END IF;

  v_mode := public.ff_pharmacy_catalog_mode(v_session.pharmacy_id);

  IF v_q IS NOT NULL THEN
    v_plan := public.ff_search_prepare_v1(v_q);
  END IF;

  SELECT
    COALESCE(
      jsonb_agg(
        jsonb_build_object(
          'id', p.id,
          'name', p.name,
          'brand', p.brand,
          'sku', p.sku,
          'ean', p.ean,
          'category', p.category,
          'subcategory', p.subcategory,
          'price', CASE
            WHEN p.source IN ('generic', 'demo') THEN NULL
            ELSE p.price
          END,
          'stock', CASE
            WHEN p.source IN ('generic', 'demo') THEN NULL
            ELSE p.stock
          END,
          'availability_status', COALESCE(p.availability_status, 'available'),
          'is_active', p.is_active,
          'source', p.source
        )
        ORDER BY p.rn
      ) FILTER (WHERE p.rn <= v_limit),
      '[]'::jsonb
    ),
    COALESCE(bool_or(p.rn > v_limit), false)
  INTO v_items, v_has_more
  FROM (
    SELECT
      q.*,
      row_number() OVER (ORDER BY q.name_sort, q.id) AS rn
    FROM (
      SELECT
        pr.id,
        pr.name,
        pr.brand,
        pr.sku,
        pr.ean,
        pr.category,
        pr.subcategory,
        pr.price,
        pr.stock,
        pr.availability_status,
        pr.is_active,
        pr.source,
        lower(pr.name) AS name_sort
      FROM public.pharmacy_products pr
      WHERE pr.pharmacy_id = v_session.pharmacy_id
        AND pr.is_active IS TRUE
        AND public.ff_customer_catalog_product_visible_v1(pr.source, v_mode, pr.stock)
        AND public.ff_public_catalog_product_eligible_v1(
          pr.name,
          pr.category,
          pr.classification_status
        )
        AND (
          v_q IS NULL
          OR public.ff_catalog_search_match_prepared_v1(
            pr.name, pr.brand, pr.laboratory, pr.category, pr.subcategory,
            pr.description, pr.national_code, pr.ean, pr.sku,
            pr.source_family, pr.source_subfamily, v_plan
          )
        )
      ORDER BY lower(pr.name), pr.id
      OFFSET v_offset
      LIMIT v_limit + 1
    ) q
  ) p;

  RETURN jsonb_build_object(
    'status', 'ok',
    'pharmacy_id', v_session.pharmacy_id,
    'catalog_mode', v_mode,
    'query', v_q,
    'offset', v_offset,
    'limit', v_limit,
    'has_more', v_has_more,
    'items', v_items
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.ff_kiosk_search_products_v1(text, text, integer, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.ff_kiosk_search_products_v1(text, text, integer, integer)
  TO anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.ff_public_catalog_list_v1(p_public_id text, p_query text DEFAULT NULL::text, p_limit integer DEFAULT 60, p_offset integer DEFAULT 0)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE
  v_id text;
  v_ep public.public_entrypoints%ROWTYPE;
  v_pharmacy_name text;
  v_mode text;
  v_q text;
  v_q_like text;
  v_limit integer;
  v_offset integer;
  v_items jsonb;
  v_has_more boolean;
  v_plan jsonb;
BEGIN
  v_id := lower(btrim(COALESCE(p_public_id, '')));
  IF v_id IS NULL OR v_id = '' OR v_id !~ '^[a-z0-9][a-z0-9\-]{2,63}$' THEN
    RETURN jsonb_build_object('status', 'not_found');
  END IF;

  SELECT * INTO v_ep
  FROM public.public_entrypoints pe
  WHERE pe.public_id = v_id
    AND pe.purpose = 'pharmacy_home'
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('status', 'not_found');
  END IF;

  IF v_ep.is_active IS NOT TRUE
     OR (v_ep.expires_at IS NOT NULL AND v_ep.expires_at <= pg_catalog.now()) THEN
    RETURN jsonb_build_object('status', 'inactive');
  END IF;

  SELECT p.name INTO v_pharmacy_name
  FROM public.pharmacies p
  WHERE p.id = v_ep.pharmacy_id;

  IF v_pharmacy_name IS NULL THEN
    RETURN jsonb_build_object('status', 'not_found');
  END IF;

  v_mode := public.ff_pharmacy_catalog_mode(v_ep.pharmacy_id);
  v_limit := greatest(1, least(COALESCE(p_limit, 60), 100));
  v_offset := greatest(0, least(COALESCE(p_offset, 0), 10000));
  v_q := nullif(btrim(COALESCE(p_query, '')), '');
  IF v_q IS NOT NULL AND length(v_q) > 120 THEN
    v_q := left(v_q, 120);
  END IF;
  IF v_q IS NOT NULL THEN
    v_q := public.ff_public_catalog_norm_v1(v_q);
    v_q_like := replace(replace(replace(v_q, E'\\', E'\\\\'), '%', E'\\%'), '_', E'\\_');
  END IF;

  IF v_q IS NOT NULL THEN
    v_plan := public.ff_search_prepare_v1(v_q);
  END IF;

  -- La búsqueda se aplica sobre TODO el catálogo elegible ANTES de LIMIT/OFFSET.
  -- Orden: coincidencias por nombre primero; luego marca/código/categoría.
  SELECT
    COALESCE(
      jsonb_agg(
        jsonb_build_object(
          'id', p.id,
          'name', p.name,
          'brand', p.brand,
          'ean', p.ean,
          'category', p.category,
          'subcategory', p.subcategory,
          'sku', p.sku,
          'availability_status', COALESCE(p.availability_status, 'available'),
          'source', p.source,
          'requestable', true
        )
        ORDER BY p.rn
      ) FILTER (WHERE p.rn <= v_limit),
      '[]'::jsonb
    ),
    COALESCE(bool_or(p.rn > v_limit), false)
  INTO v_items, v_has_more
  FROM (
    SELECT
      q.*,
      row_number() OVER (ORDER BY q.match_rank, q.name_sort, q.id) AS rn
    FROM (
      SELECT
        pr.id,
        pr.name,
        pr.brand,
        pr.ean,
        pr.category,
        pr.subcategory,
        pr.sku,
        pr.availability_status,
        pr.source,
        lower(pr.name) AS name_sort,
        CASE
          WHEN v_q IS NULL THEN 0
          WHEN public.ff_search_norm_v1(pr.name) = public.ff_search_norm_v1(v_q) THEN 0
          WHEN public.ff_search_norm_v1(pr.name) LIKE public.ff_search_norm_v1(v_q) || '%' THEN 1
          ELSE 2
        END AS match_rank
      FROM public.pharmacy_products pr
      WHERE pr.pharmacy_id = v_ep.pharmacy_id
        AND pr.is_active IS TRUE
        AND public.ff_customer_catalog_product_visible_v1(pr.source, v_mode, pr.stock)
        AND public.ff_public_catalog_product_eligible_v1(
          pr.name,
          pr.category,
          pr.classification_status
        )
        AND (
          v_q IS NULL
          OR public.ff_catalog_search_match_prepared_v1(
            pr.name, pr.brand, pr.laboratory, pr.category, pr.subcategory,
            pr.description, pr.national_code, pr.ean, pr.sku,
            pr.source_family, pr.source_subfamily, v_plan
          )
        )
      ORDER BY match_rank, lower(pr.name), pr.id
      OFFSET v_offset
      LIMIT v_limit + 1
    ) q
  ) p;

  -- No exponer pharmacy_id (mismo criterio que 044/055).
  RETURN jsonb_build_object(
    'status', 'ok',
    'public_id', v_ep.public_id,
    'pharmacy_name', v_pharmacy_name,
    'catalog_mode', v_mode,
    'query', v_q,
    'offset', v_offset,
    'limit', v_limit,
    'has_more', v_has_more,
    'items', v_items,
    'note', CASE
      WHEN v_mode = 'generic' AND COALESCE(jsonb_array_length(v_items), 0) = 0 THEN
        'Esta farmacia todavía no tiene catálogo publicado.'
      WHEN v_mode = 'generic' THEN
        'Tipos genéricos: disponibilidad pendiente de confirmación por la farmacia.'
      ELSE
        'Catálogo propio de la farmacia.'
    END
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.ff_public_catalog_list_v1(text, text, integer, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.ff_public_catalog_list_v1(text, text, integer, integer)
  TO anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.ff_pharmacy_catalog_list_v1(p_pharmacy_id uuid, p_query text DEFAULT NULL::text, p_category text DEFAULT NULL::text, p_status text DEFAULT 'all'::text, p_limit integer DEFAULT 50, p_offset integer DEFAULT 0)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE
  v_mode text;
  v_q text;
  v_q_like text;
  v_status text := lower(btrim(COALESCE(p_status, 'all')));
  v_category text := NULLIF(btrim(COALESCE(p_category, '')), '');
  v_limit integer := LEAST(GREATEST(COALESCE(p_limit, 50), 1), 100);
  v_offset integer := GREATEST(COALESCE(p_offset, 0), 0);
  v_total integer := 0;
  v_items jsonb := '[]'::jsonb;
  v_plan jsonb;
BEGIN
  IF p_pharmacy_id IS NULL THEN
    RETURN jsonb_build_object('status', 'invalid');
  END IF;

  IF NOT (
    public.ff_has_platform_permission('platform.pharmacies.read')
    OR public.ff_has_platform_permission('platform.pharmacies.write')
    OR (
      public.ff_is_active_member(p_pharmacy_id)
      AND public.ff_has_pharmacy_permission(p_pharmacy_id, 'catalog.view')
    )
  ) THEN
    RETURN jsonb_build_object('status', 'forbidden');
  END IF;

  v_mode := public.ff_pharmacy_catalog_mode(p_pharmacy_id);
  v_q := NULLIF(btrim(COALESCE(p_query, '')), '');
  IF v_q IS NOT NULL THEN
    v_q := public.ff_public_catalog_norm_v1(v_q);
    v_q_like := replace(replace(replace(v_q, '\', '\\'), '%', '\%'), '_', '\_');
  END IF;

  IF v_q IS NOT NULL THEN
    v_plan := public.ff_search_prepare_v1(v_q);
  END IF;

  SELECT count(*)::integer
  INTO v_total
  FROM public.pharmacy_products pr
  WHERE pr.pharmacy_id = p_pharmacy_id
    AND public.ff_pharmacy_product_visible_in_active_catalog(pr.source, v_mode)
    AND (
      v_status = 'all'
      OR (
        v_status = 'active'
        AND pr.is_active IS TRUE
        AND COALESCE(pr.category, '') IS DISTINCT FROM 'Pendiente de clasificar'
        AND COALESCE(pr.category, '') IS DISTINCT FROM 'pending_classification'
      )
      OR (
        v_status = 'inactive'
        AND pr.is_active IS FALSE
        AND COALESCE(pr.category, '') IS DISTINCT FROM 'Pendiente de clasificar'
        AND COALESCE(pr.category, '') IS DISTINCT FROM 'pending_classification'
      )
      OR (
        v_status = 'pending'
        AND pr.category IN ('Pendiente de clasificar', 'pending_classification')
      )
      OR (
        v_status = 'uncategorized'
        AND (pr.category IS NULL OR btrim(pr.category) = '')
      )
    )
    AND (
      v_category IS NULL
      OR v_category = 'all'
      OR pr.category = v_category
    )
    AND (
      v_q IS NULL
      OR public.ff_catalog_search_match_prepared_v1(
        pr.name, pr.brand, pr.laboratory, pr.category, pr.subcategory,
        pr.description, pr.national_code, pr.ean, pr.sku,
        pr.source_family, pr.source_subfamily, v_plan
      )
    );

  SELECT COALESCE(jsonb_agg(item ORDER BY name_sort, id), '[]'::jsonb)
  INTO v_items
  FROM (
    SELECT
      pr.id,
      lower(pr.name) AS name_sort,
      jsonb_build_object(
        'id', pr.id,
        'pharmacy_id', pr.pharmacy_id,
        'sku', pr.sku,
        'ean', pr.ean,
        'national_code', pr.national_code,
        'name', pr.name,
        'brand', pr.brand,
        'category', pr.category,
        'source_family', pr.source_family,
        'subcategory', pr.subcategory,
        'price', pr.price,
        'stock', pr.stock,
        'min_stock', pr.min_stock,
        'is_active', pr.is_active,
        'is_featured', pr.is_featured,
        'source', pr.source,
        'source_ref', pr.source_ref,
        'availability_status', pr.availability_status,
        'master_catalog_id', pr.master_catalog_id,
        'created_at', pr.created_at,
        'updated_at', pr.updated_at
      ) AS item
    FROM public.pharmacy_products pr
    WHERE pr.pharmacy_id = p_pharmacy_id
      AND public.ff_pharmacy_product_visible_in_active_catalog(pr.source, v_mode)
      AND (
        v_status = 'all'
        OR (
          v_status = 'active'
          AND pr.is_active IS TRUE
          AND COALESCE(pr.category, '') IS DISTINCT FROM 'Pendiente de clasificar'
          AND COALESCE(pr.category, '') IS DISTINCT FROM 'pending_classification'
        )
        OR (
          v_status = 'inactive'
          AND pr.is_active IS FALSE
          AND COALESCE(pr.category, '') IS DISTINCT FROM 'Pendiente de clasificar'
          AND COALESCE(pr.category, '') IS DISTINCT FROM 'pending_classification'
        )
        OR (
          v_status = 'pending'
          AND pr.category IN ('Pendiente de clasificar', 'pending_classification')
        )
        OR (
          v_status = 'uncategorized'
          AND (pr.category IS NULL OR btrim(pr.category) = '')
        )
      )
      AND (
        v_category IS NULL
        OR v_category = 'all'
        OR pr.category = v_category
      )
      AND (
        v_q IS NULL
      OR public.ff_catalog_search_match_prepared_v1(
        pr.name, pr.brand, pr.laboratory, pr.category, pr.subcategory,
        pr.description, pr.national_code, pr.ean, pr.sku,
        pr.source_family, pr.source_subfamily, v_plan
      )
      )
    ORDER BY lower(pr.name), pr.id
    LIMIT v_limit
    OFFSET v_offset
  ) page;

  RETURN jsonb_build_object(
    'status', 'ok',
    'total', v_total,
    'limit', v_limit,
    'offset', v_offset,
    'items', v_items
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.ff_pharmacy_catalog_list_v1(uuid, text, text, text, integer, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.ff_pharmacy_catalog_list_v1(uuid, text, text, text, integer, integer)
  TO authenticated, service_role;

COMMENT ON FUNCTION public.ff_kiosk_search_products_v1(text, text, integer, integer) IS
  '162: búsqueda kiosko con motor compartido preparado una vez, antes de paginar.';
COMMENT ON FUNCTION public.ff_public_catalog_list_v1(text, text, integer, integer) IS
  '162: listado público con motor compartido preparado una vez, antes de paginar.';
COMMENT ON FUNCTION public.ff_pharmacy_catalog_list_v1(uuid, text, text, text, integer, integer) IS
  '162: listado profesional con motor compartido preparado una vez, antes de paginar.';
