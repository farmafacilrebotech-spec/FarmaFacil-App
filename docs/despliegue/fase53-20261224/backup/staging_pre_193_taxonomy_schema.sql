--
-- PostgreSQL database dump
--

\restrict ufjGbWxncSsKFlY37mPdrYfBElud0WYzxzy4uc9UgwnKG5GAFXicY0bS4JggbVB

-- Dumped from database version 17.11
-- Dumped by pg_dump version 18.6

SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET transaction_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SELECT pg_catalog.set_config('search_path', '', false);
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;

SET default_tablespace = '';

SET default_table_access_method = heap;

--
-- Name: ff_catalog_categories; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.ff_catalog_categories (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    slug text NOT NULL,
    name text NOT NULL,
    icon_src text,
    sort_order integer DEFAULT 100 NOT NULL,
    status text DEFAULT 'active'::text NOT NULL,
    is_commercial boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT ff_catalog_categories_status_check CHECK ((status = ANY (ARRAY['active'::text, 'inactive'::text, 'internal'::text])))
);


--
-- Name: ff_catalog_category_aliases; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.ff_catalog_category_aliases (
    legacy_name text NOT NULL,
    category_slug text NOT NULL
);


--
-- Name: ff_catalog_subcategories; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.ff_catalog_subcategories (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    category_id uuid NOT NULL,
    slug text NOT NULL,
    name text NOT NULL,
    sort_order integer DEFAULT 100 NOT NULL,
    status text DEFAULT 'active'::text NOT NULL,
    CONSTRAINT ff_catalog_subcategories_status_check CHECK ((status = ANY (ARRAY['active'::text, 'inactive'::text, 'internal'::text])))
);


--
-- Name: ff_catalog_categories ff_catalog_categories_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ff_catalog_categories
    ADD CONSTRAINT ff_catalog_categories_pkey PRIMARY KEY (id);


--
-- Name: ff_catalog_categories ff_catalog_categories_slug_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ff_catalog_categories
    ADD CONSTRAINT ff_catalog_categories_slug_key UNIQUE (slug);


--
-- Name: ff_catalog_category_aliases ff_catalog_category_aliases_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ff_catalog_category_aliases
    ADD CONSTRAINT ff_catalog_category_aliases_pkey PRIMARY KEY (legacy_name);


--
-- Name: ff_catalog_subcategories ff_catalog_subcategories_category_id_slug_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ff_catalog_subcategories
    ADD CONSTRAINT ff_catalog_subcategories_category_id_slug_key UNIQUE (category_id, slug);


--
-- Name: ff_catalog_subcategories ff_catalog_subcategories_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ff_catalog_subcategories
    ADD CONSTRAINT ff_catalog_subcategories_pkey PRIMARY KEY (id);


--
-- Name: ff_catalog_category_aliases ff_catalog_category_aliases_category_slug_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ff_catalog_category_aliases
    ADD CONSTRAINT ff_catalog_category_aliases_category_slug_fkey FOREIGN KEY (category_slug) REFERENCES public.ff_catalog_categories(slug);


--
-- Name: ff_catalog_subcategories ff_catalog_subcategories_category_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ff_catalog_subcategories
    ADD CONSTRAINT ff_catalog_subcategories_category_id_fkey FOREIGN KEY (category_id) REFERENCES public.ff_catalog_categories(id) ON DELETE CASCADE;


--
-- Name: ff_catalog_categories; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.ff_catalog_categories ENABLE ROW LEVEL SECURITY;

--
-- Name: ff_catalog_categories ff_catalog_categories_select; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ff_catalog_categories_select ON public.ff_catalog_categories FOR SELECT TO authenticated USING (true);


--
-- Name: ff_catalog_categories ff_catalog_categories_write; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ff_catalog_categories_write ON public.ff_catalog_categories TO authenticated USING (public.ff_has_platform_permission('platform.pharmacies.write'::text)) WITH CHECK (public.ff_has_platform_permission('platform.pharmacies.write'::text));


--
-- Name: ff_catalog_subcategories; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.ff_catalog_subcategories ENABLE ROW LEVEL SECURITY;

--
-- Name: ff_catalog_subcategories ff_catalog_subcategories_select; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ff_catalog_subcategories_select ON public.ff_catalog_subcategories FOR SELECT TO authenticated USING (true);


--
-- Name: ff_catalog_subcategories ff_catalog_subcategories_write; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ff_catalog_subcategories_write ON public.ff_catalog_subcategories TO authenticated USING (public.ff_has_platform_permission('platform.pharmacies.write'::text)) WITH CHECK (public.ff_has_platform_permission('platform.pharmacies.write'::text));


--
-- PostgreSQL database dump complete
--

\unrestrict ufjGbWxncSsKFlY37mPdrYfBElud0WYzxzy4uc9UgwnKG5GAFXicY0bS4JggbVB

