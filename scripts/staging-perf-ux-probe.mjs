#!/usr/bin/env node
/**
 * Medición UX autenticada STAGING sin rotar contraseñas QA.
 * Usa admin.generateLink(magiclink) + verifyOtp (token_hash).
 * Intenta cookies Next vía action_link para HTML /f y PDF.
 *
 *   node scripts/staging-perf-ux-probe.mjs
 */
import { createClient } from '@supabase/supabase-js';
import { existsSync, readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = resolve(__dirname, '..');
const BASE = process.env.PERF_BASE_URL || 'https://farmafacil-staging.vercel.app';
const PHARMACY_ID = '98ea2742-5b57-4271-8448-b132cae70598';
const PUBLIC_ID = '2mo6cq0yjss6ratr';
const OWNER_EMAIL = 'catalog.owner.074@farmafacil.test';
const SA_EMAIL = 'emails.sa.075-emails-stage@farmafacil.test';

function loadEnv(path) {
  if (!existsSync(path)) return {};
  const o = {};
  for (const line of readFileSync(path, 'utf8').split('\n')) {
    const t = line.trim();
    if (!t || t.startsWith('#') || !t.includes('=')) continue;
    const i = t.indexOf('=');
    let v = t.slice(i + 1).trim();
    if (
      (v.startsWith('"') && v.endsWith('"')) ||
      (v.startsWith("'") && v.endsWith("'"))
    )
      v = v.slice(1, -1);
    o[t.slice(0, i).trim()] = v;
  }
  return o;
}

const staging = loadEnv(resolve(root, '.env.staging.local'));
const URL = staging.NEXT_PUBLIC_SUPABASE_URL;
const ANON = staging.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const SERVICE = staging.SUPABASE_SERVICE_ROLE_KEY;

function pct(sorted, p) {
  const idx = Math.min(
    sorted.length - 1,
    Math.max(0, Math.ceil((p / 100) * sorted.length) - 1)
  );
  return sorted[idx];
}

async function samples(label, n, fn) {
  const ms = [];
  let meta = {};
  for (let i = 0; i < n; i++) {
    const t0 = performance.now();
    meta = (await fn(i)) || {};
    ms.push(performance.now() - t0);
  }
  ms.sort((a, b) => a - b);
  const row = {
    type: 'ux',
    label,
    n,
    p50: Math.round(pct(ms, 50)),
    p95: Math.round(pct(ms, 95)),
    min: Math.round(ms[0]),
    max: Math.round(ms[ms.length - 1]),
    meta,
  };
  console.log(JSON.stringify(row));
  return row;
}

function cookieJar() {
  const jar = new Map();
  return {
    store(res) {
      const raw = res.headers.getSetCookie?.() || [];
      for (const c of raw) {
        const part = c.split(';')[0];
        const eq = part.indexOf('=');
        if (eq > 0) jar.set(part.slice(0, eq), part.slice(eq + 1));
      }
      const single = res.headers.get('set-cookie');
      if (single && raw.length === 0) {
        for (const c of single.split(/,(?=[^;]+?=)/)) {
          const part = c.split(';')[0].trim();
          const eq = part.indexOf('=');
          if (eq > 0) jar.set(part.slice(0, eq), part.slice(eq + 1));
        }
      }
    },
    header() {
      return Array.from(jar.entries())
        .map(([k, v]) => `${k}=${v}`)
        .join('; ');
    },
    size() {
      return jar.size;
    },
  };
}

async function followForCookies(startUrl, jar, maxHops = 8) {
  let url = startUrl;
  for (let i = 0; i < maxHops; i++) {
    const res = await fetch(url, {
      redirect: 'manual',
      headers: jar.size() ? { cookie: jar.header() } : {},
      cache: 'no-store',
    });
    jar.store(res);
    const loc = res.headers.get('location');
    if (res.status >= 300 && res.status < 400 && loc) {
      url = new URL(loc, url).toString();
      continue;
    }
    return { status: res.status, url, bytes: (await res.arrayBuffer()).byteLength };
  }
  return { status: 0, url, bytes: 0 };
}

async function sessionFor(email) {
  const admin = createClient(URL, SERVICE, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data, error } = await admin.auth.admin.generateLink({
    type: 'magiclink',
    email,
  });
  if (error) throw new Error(`generateLink ${email}: ${error.message}`);
  const tokenHash = data.properties?.hashed_token;
  const actionLink = data.properties?.action_link;
  if (!tokenHash) throw new Error('sin hashed_token');
  const client = createClient(URL, ANON, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const verified = await client.auth.verifyOtp({
    type: 'email',
    token_hash: tokenHash,
  });
  if (verified.error || !verified.data.session) {
    throw new Error(verified.error?.message || 'verifyOtp failed');
  }
  return { client, actionLink, session: verified.data.session };
}

async function main() {
  if (!URL || !ANON || !SERVICE) {
    console.error('Falta .env.staging.local');
    process.exit(1);
  }
  console.log(
    JSON.stringify({
      type: 'env',
      base: BASE,
      at: new Date().toISOString(),
      note: 'sin rotación de passwords QA',
    })
  );

  await samples('html:/login', 4, async () => {
    const r = await fetch(`${BASE}/login`, { cache: 'no-store' });
    await r.arrayBuffer();
    const id = r.headers.get('x-vercel-id') || '';
    return { status: r.status, region: id.split('::')[1] || null };
  });

  const { client: owner, actionLink: ownerLink } = await sessionFor(OWNER_EMAIL);
  const tAuth0 = performance.now();
  const [{ data: profile }, mem, commercial] = await Promise.all([
    owner.from('profiles').select('id,email,last_pharmacy_id').limit(1).maybeSingle(),
    owner
      .from('pharmacy_memberships')
      .select('id, pharmacy_id, roles!pharmacy_memberships_role_id_fkey!inner(key)')
      .eq('status', 'active'),
    Promise.all([
      owner
        .from('pharmacies')
        .select('id,name,status')
        .eq('id', PHARMACY_ID)
        .maybeSingle(),
      owner
        .from('subscriptions')
        .select('status')
        .eq('pharmacy_id', PHARMACY_ID)
        .limit(1),
    ]),
  ]);
  console.log(
    JSON.stringify({
      type: 'ux',
      label: 'login_to_dashboard_shell_queries',
      p50: Math.round(performance.now() - tAuth0),
      p95: Math.round(performance.now() - tAuth0),
      n: 1,
      meta: {
        memberships: mem.data?.length ?? 0,
        profile: Boolean(profile),
        commercialOk: !commercial[0].error,
      },
    })
  );

  await samples('nav_farmacia:catalog_page1_size50', 5, async () => {
    const { data, error, count } = await owner
      .from('pharmacy_products')
      .select('id,name,price,stock,is_active,category,brand,sku,ean', {
        count: 'exact',
      })
      .eq('pharmacy_id', PHARMACY_ID)
      .order('name')
      .range(0, 49);
    if (error) throw new Error(error.message);
    return { rows: data?.length ?? 0, total: count };
  });

  await samples('catalog_search:crema_fullset', 5, async () => {
    const { data, error, count } = await owner
      .from('pharmacy_products')
      .select('id,name', { count: 'exact' })
      .eq('pharmacy_id', PHARMACY_ID)
      .or('name.ilike.%crema%,brand.ilike.%crema%')
      .order('name')
      .range(0, 49);
    if (error) throw new Error(error.message);
    return { rows: data?.length ?? 0, total: count };
  });

  await samples('catalog_page2:offset50', 4, async () => {
    const { data, error, count } = await owner
      .from('pharmacy_products')
      .select('id,name', { count: 'exact' })
      .eq('pharmacy_id', PHARMACY_ID)
      .order('name')
      .range(50, 99);
    if (error) throw new Error(error.message);
    return { rows: data?.length ?? 0, total: count };
  });

  await samples('orders_list80', 5, async () => {
    const { data, error } = await owner
      .from('pharmacy_orders')
      .select('id,display_number,status,created_at')
      .eq('pharmacy_id', PHARMACY_ID)
      .order('created_at', { ascending: false })
      .limit(80);
    if (error) throw new Error(error.message);
    return { rows: data?.length ?? 0 };
  });

  await samples('ops_snapshot:orders+consults', 5, async () => {
    const [orders, consults] = await Promise.all([
      owner
        .from('pharmacy_orders')
        .select('id', { count: 'exact', head: true })
        .eq('pharmacy_id', PHARMACY_ID)
        .in('status', ['received', 'in_review', 'valued']),
      owner.rpc('ff_pharmacy_assistant_list_consults_v1', {
        p_pharmacy_id: PHARMACY_ID,
        p_status: 'pending',
        p_limit: 20,
      }),
    ]);
    const payload = consults.data;
    const pendingConsults = Array.isArray(payload?.consults)
      ? payload.consults.length
      : Array.isArray(payload)
        ? payload.length
        : 0;
    return {
      pendingOrders: orders.count ?? 0,
      pendingConsults,
      err: orders.error?.message || consults.error?.message || null,
    };
  });

  await samples('mis_consultas:list_rpc', 4, async () => {
    const { data, error } = await owner.rpc(
      'ff_pharmacy_assistant_list_consults_v1',
      {
        p_pharmacy_id: PHARMACY_ID,
        p_status: null,
        p_limit: 40,
      }
    );
    if (error) throw new Error(error.message);
    const rows = Array.isArray(data?.consults)
      ? data.consults.length
      : Array.isArray(data)
        ? data.length
        : 0;
    return { rows };
  });

  await samples('valoracion:order_items_read', 4, async () => {
    const { data: orders, error: oErr } = await owner
      .from('pharmacy_orders')
      .select('id')
      .eq('pharmacy_id', PHARMACY_ID)
      .order('created_at', { ascending: false })
      .limit(1);
    if (oErr) throw new Error(oErr.message);
    const orderId = orders?.[0]?.id;
    if (!orderId) return { rows: 0, note: 'sin pedidos' };
    const { data, error } = await owner
      .from('pharmacy_order_items')
      .select('id,product_name,quantity,unit_price,line_total')
      .eq('order_id', orderId);
    if (error) throw new Error(error.message);
    return { rows: data?.length ?? 0, orderId };
  });

  await samples('html:/e/catalogo', 4, async () => {
    const r = await fetch(`${BASE}/e/${PUBLIC_ID}/catalogo`, {
      cache: 'no-store',
    });
    await r.arrayBuffer();
    return {
      status: r.status,
      region: (r.headers.get('x-vercel-id') || '').split('::')[1] || null,
    };
  });

  // HTML autenticado /f vía magiclink action_link (cookies Next)
  if (ownerLink) {
    const jar = cookieJar();
    const t0 = performance.now();
    const loginHop = await followForCookies(ownerLink, jar);
    console.log(
      JSON.stringify({
        type: 'ux',
        label: 'magiclink_cookie_bootstrap',
        p50: Math.round(performance.now() - t0),
        p95: Math.round(performance.now() - t0),
        n: 1,
        meta: { ...loginHop, cookies: jar.size() },
      })
    );

    if (jar.size() > 0) {
      await samples('html_auth:/f/dashboard', 3, async () => {
        const r = await fetch(`${BASE}/f/${PHARMACY_ID}/dashboard`, {
          headers: { cookie: jar.header() },
          cache: 'no-store',
          redirect: 'manual',
        });
        const buf = await r.arrayBuffer();
        return {
          status: r.status,
          bytes: buf.byteLength,
          region: (r.headers.get('x-vercel-id') || '').split('::')[1] || null,
          loc: r.headers.get('location'),
        };
      });

      await samples('html_auth:/f/catalogo', 3, async () => {
        const r = await fetch(`${BASE}/f/${PHARMACY_ID}/catalogo`, {
          headers: { cookie: jar.header() },
          cache: 'no-store',
          redirect: 'manual',
        });
        const buf = await r.arrayBuffer();
        return {
          status: r.status,
          bytes: buf.byteLength,
          region: (r.headers.get('x-vercel-id') || '').split('::')[1] || null,
        };
      });

      await samples('html_auth:/f/pedidos', 3, async () => {
        const r = await fetch(`${BASE}/f/${PHARMACY_ID}/pedidos`, {
          headers: { cookie: jar.header() },
          cache: 'no-store',
          redirect: 'manual',
        });
        const buf = await r.arrayBuffer();
        return {
          status: r.status,
          bytes: buf.byteLength,
          region: (r.headers.get('x-vercel-id') || '').split('::')[1] || null,
        };
      });

      await samples('html_auth:/f/consultas', 3, async () => {
        const r = await fetch(`${BASE}/f/${PHARMACY_ID}/consultas`, {
          headers: { cookie: jar.header() },
          cache: 'no-store',
          redirect: 'manual',
        });
        const buf = await r.arrayBuffer();
        return { status: r.status, bytes: buf.byteLength };
      });
    }
  }

  try {
    const { client: sa, actionLink: saLink } = await sessionFor(SA_EMAIL);
    await samples('nav_sa:list_pharmacies_limit40', 4, async () => {
      const { data, error } = await sa
        .from('pharmacies')
        .select('id,name,city,status')
        .order('name')
        .limit(40);
      if (error) throw new Error(error.message);
      return { rows: data?.length ?? 0 };
    });

    if (saLink) {
      const jar = cookieJar();
      await followForCookies(saLink, jar);
      if (jar.size() > 0) {
        await samples('html_auth:/farmacias', 3, async () => {
          const r = await fetch(`${BASE}/farmacias`, {
            headers: { cookie: jar.header() },
            cache: 'no-store',
            redirect: 'manual',
          });
          const buf = await r.arrayBuffer();
          return {
            status: r.status,
            bytes: buf.byteLength,
            region: (r.headers.get('x-vercel-id') || '').split('::')[1] || null,
          };
        });
      }
    }
  } catch (err) {
    console.log(
      JSON.stringify({
        type: 'ux',
        label: 'sa_session',
        error: err instanceof Error ? err.message : String(err),
      })
    );
  }

  // PDF: cold + warm contra API (requiere cookie SA o owner con permiso comercial)
  // Intento con owner cookies si existen
  console.log(
    JSON.stringify({
      type: 'note',
      message:
        'PDF presupuesto: medir cold/warm en browser (Descargar PDF) o con cookie SA sobre /api/commercial/quote-pdf. Probe no muta pedidos ni rota passwords.',
    })
  );
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
