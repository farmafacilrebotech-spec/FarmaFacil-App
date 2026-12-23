-- =============================================================================
-- 163_catalog_search_precision_v1.sql
-- Ajusta el matcher 162: límites de palabra, prefijo real y etiquetas derivadas.
-- No modifica productos, stock, pedidos ni visibilidad comercial.
-- =============================================================================

CREATE OR REPLACE FUNCTION public.ff_search_derived_tags_v1(
  p_name text,
  p_category text,
  p_subcategory text,
  p_source_family text
)
RETURNS text
LANGUAGE sql
IMMUTABLE
PARALLEL SAFE
AS $$
  SELECT trim(both FROM concat_ws(' ',
    CASE
      WHEN public.ff_search_norm_v1(concat_ws(' ', p_name, p_category, p_subcategory, p_source_family))
        ~ '(^| )(lipstick|pintalabios|lip permanent|barra de labios|barra labial|lapiz de labios)( |$)'
      THEN 'pintalabios maquillaje'
      ELSE NULL
    END,
    CASE
      WHEN public.ff_search_norm_v1(concat_ws(' ', p_name, p_category, p_subcategory, p_source_family))
        ~ '(^| )(maquillaje|makeup|rimel|mascara de pestanas|mascara pestanas|eyeliner|delineador|colorete|blush|gloss|sombra|sombras|perfilador|lapiz de cejas|lapiz cejas|lapiz correc cejas|crayon cejas|lapiz de ojos|pincel labios|peine pestanas|polvos compactos|polvos mosaico|mineralblend|maq)( |$)'
      THEN 'maquillaje'
      ELSE NULL
    END,
    CASE
      WHEN public.ff_search_norm_v1(p_name) ~ '(^| )(mascara pestanas|mascara de pestanas)( |$)'
      THEN 'rimel'
      ELSE NULL
    END,
    CASE
      WHEN public.ff_search_norm_v1(p_name) ~ '(^| )(gel bano|gel de bano)( |$)'
      THEN 'gel de bano gel bano'
      ELSE NULL
    END,
    CASE
      WHEN public.ff_search_norm_v1(concat_ws(' ', p_name, p_category, p_subcategory, p_source_family))
        ~ '(^| )(sol unica|solucion unica)( |$)'
      THEN 'liquido lentillas solucion lentillas'
      ELSE NULL
    END,
    CASE
      WHEN public.ff_search_norm_v1(p_name) ~ '(^| )cream( |$)'
      THEN 'crema'
      ELSE NULL
    END
  ));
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
          p_national_code, p_ean, p_sku, p_source_family, p_source_subfamily,
          public.ff_search_derived_tags_v1(p_name, p_category, p_subcategory, p_source_family)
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
STABLE
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_token text := COALESCE(p_token, '');
  v_sing text;
  v_word text;
  v_padded text;
BEGIN
  IF v_token = '' OR p_haystack IS NULL OR p_haystack = '' THEN
    RETURN false;
  END IF;
  IF v_token ~ '[^a-z0-9 ]' THEN
    v_token := public.ff_search_norm_v1(v_token);
  END IF;

  v_padded := ' ' || p_haystack || ' ';

  IF v_padded LIKE '% ' || v_token || ' %' THEN
    RETURN true;
  END IF;

  v_sing := public.ff_search_singular_v1(v_token);
  IF v_sing IS DISTINCT FROM v_token AND v_padded LIKE '% ' || v_sing || ' %' THEN
    RETURN true;
  END IF;

  IF length(v_token) >= 3
     AND NOT EXISTS (
       SELECT 1 FROM public.search_synonym_terms t WHERE t.term_norm = v_token
     )
     AND (
       p_haystack LIKE v_token || '%'
       OR p_haystack LIKE '% ' || v_token || '%'
     ) THEN
    RETURN true;
  END IF;

  IF length(v_token) < 6 THEN
    RETURN false;
  END IF;

  FOREACH v_word IN ARRAY regexp_split_to_array(p_haystack, '\s+')
  LOOP
    IF length(v_word) >= 5
       AND abs(length(v_word) - length(v_token)) <= 1
       AND left(v_word, 3) = left(v_token, 3)
       AND public.ff_search_levenshtein_v1(v_word, v_token) <= 1 THEN
      RETURN true;
    END IF;
    IF length(v_sing) >= 5
       AND length(v_word) >= 5
       AND abs(length(v_word) - length(v_sing)) <= 1
       AND left(v_word, 3) = left(v_sing, 3)
       AND public.ff_search_levenshtein_v1(v_word, v_sing) <= 1 THEN
      RETURN true;
    END IF;
  END LOOP;

  RETURN false;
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
STABLE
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
            WHERE public.ff_search_token_in_haystack_v1(hay.h, variant.term)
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
              WHERE public.ff_search_token_in_haystack_v1(hay.h, variant.term)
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

DELETE FROM public.search_synonym_terms
WHERE group_id = 'lipstick' AND term_norm = 'labial';

INSERT INTO public.search_synonym_groups (id, kind, family) VALUES
  ('cream-form', 'exact', 'formas')
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.search_synonym_terms (group_id, term, term_norm) VALUES
  ('lipstick', 'lip permanent', 'lip permanent'),
  ('mascara', 'mascara pestanas', 'mascara pestanas'),
  ('lens-solution', 'sol unica', 'sol unica'),
  ('lens-solution', 'solucion unica', 'solucion unica'),
  ('body-wash', 'gel baño', 'gel bano'),
  ('cream-form', 'crema', 'crema'),
  ('cream-form', 'cream', 'cream'),
  ('anticellulite', 'anticelulutico', 'anticelulutico')
ON CONFLICT (group_id, term_norm) DO NOTHING;

REVOKE ALL ON FUNCTION public.ff_search_derived_tags_v1(text, text, text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.ff_search_derived_tags_v1(text, text, text, text) FROM anon, authenticated;
GRANT EXECUTE ON FUNCTION public.ff_search_derived_tags_v1(text, text, text, text) TO postgres, service_role;
