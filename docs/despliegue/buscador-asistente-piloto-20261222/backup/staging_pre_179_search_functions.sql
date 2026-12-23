CREATE OR REPLACE FUNCTION public.ff_search_haystack_v1(p_name text, p_brand text, p_laboratory text, p_category text, p_subcategory text, p_description text, p_national_code text, p_ean text, p_sku text, p_source_family text, p_source_subfamily text)
 RETURNS text
 LANGUAGE sql
 IMMUTABLE PARALLEL SAFE
AS $function$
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
$function$

CREATE OR REPLACE FUNCTION public.ff_search_token_in_haystack_v1(p_haystack text, p_token text)
 RETURNS boolean
 LANGUAGE plpgsql
 IMMUTABLE
 SET search_path TO 'pg_catalog', 'public'
AS $function$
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
$function$

CREATE OR REPLACE FUNCTION public.ff_catalog_search_match_prepared_v1(p_name text, p_brand text, p_laboratory text, p_category text, p_subcategory text, p_description text, p_national_code text, p_ean text, p_sku text, p_source_family text, p_source_subfamily text, p_plan jsonb)
 RETURNS boolean
 LANGUAGE sql
 IMMUTABLE PARALLEL SAFE
AS $function$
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
$function$

