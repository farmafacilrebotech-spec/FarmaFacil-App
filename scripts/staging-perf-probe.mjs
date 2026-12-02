#!/usr/bin/env node
/**
 * Probe de rendimiento STAGING (sin secretos en salida).
 * - Región Vercel (x-vercel-id)
 * - TTFB páginas públicas
 * - Auth password + consultas autenticadas (mirror app)
 *
 * Uso:
 *   node scripts/staging-perf-probe.mjs
 *   E2E_PASSWORD=… node scripts/staging-perf-probe.mjs --auth
 *
 * Si falta E2E_PASSWORD y hay service_role, puede --set-temp-password (solo cuentas lab).
 */
import { createClient } from '@supabase/supabase-js';
import { existsSync, readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomBytes } from 'node:crypto';

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = resolve(__dirname, '..');
const BASE = process.env.PERF_BASE_URL || 'https://farmafacil-staging.vercel.app';
const PHARMACY_ID = '98ea2742-5b57-4271-8448-b132cae70598';
const PUBLIC_ID = '2mo6cq0yjss6ratr';
const OWNER_EMAIL = 'catalog.owner.074@farmafacil.test';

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
    ) {
      v = v.slice(1, -1);
    }
    o[t.slice(0, i).trim()] = v;
  }
  return o;
}

const staging = loadEnv(resolve(root, '.env.staging.local'));
const e2e = loadEnv(resolve(root, '.env.e2e.local'));
const SUPABASE_URL = staging.NEXT_PUBLIC_SUPABASE_URL;
const ANON = staging.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const SERVICE = staging.SUPABASE_SERVICE_ROLE_KEY;

function pct(sorted, p) {
  if (!sorted.length) return null;
  const idx = Math.min(
    sorted.length - 1,
    Math.max(0, Math.ceil((p / 100) * sorted.length) - 1)
  );
  return sorted[idx];
}

async function timeSamples(label, n, fn) {
  const samples = [];
  for (let i = 0; i < n; i++) {
    const t0 = performance.now();
    const meta = await fn(i);
    samples.push({ ms: performance.now() - t0, ...(meta || {}) });
  }
  const ms = samples.map((s) => s.ms).sort((a, b) => a - b);
  const out = {
    label,
    n,
    p50: Math.round(pct(ms, 50)),
    p95: Math.round(pct(ms, 95)),
    min: Math.round(ms[0]),
    max: Math.round(ms[ms.length - 1]),
    meta: samples[0] || {},
  };
  console.log(
    JSON.stringify({
      type: 'sample',
      ...out,
      region: samples.map((s) => s.region).filter(Boolean)[0] || null,
    })
  );
  return out;
}

async function fetchPage(path) {
  const r = await fetch(`${BASE}${path}`, {
    headers: { 'User-Agent': 'FF-PerfProbe/2026-12-02', Accept: 'text/html' },
    cache: 'no-store',
    redirect: 'manual',
  });
  await r.arrayBuffer();
  const id = r.headers.get('x-vercel-id') || '';
  const parts = id.split('::');
  return {
    status: r.status,
    cache: r.headers.get('x-vercel-cache'),
    region: parts[1] || parts[0] || id.slice(0, 24),
    vercelId: id.slice(0, 72),
  };
}

async function main() {
  const wantAuth = process.argv.includes('--auth');
  const setTemp = process.argv.includes('--set-temp-password');
  console.log(
    JSON.stringify({
      type: 'env',
      base: BASE,
      pharmacyId: PHARMACY_ID,
      publicId: PUBLIC_ID,
      at: new Date().toISOString(),
    })
  );

  await timeSamples('public:/login', 5, () => fetchPage('/login'));
  await timeSamples('public:/k', 5, () => fetchPage('/k'));
  await timeSamples('public:/e/catalogo', 5, () =>
    fetchPage(`/e/${PUBLIC_ID}/catalogo`)
  );
  await timeSamples('public:/e/home', 3, () => fetchPage(`/e/${PUBLIC_ID}`));

  if (!wantAuth) {
    console.log(
      JSON.stringify({
        type: 'hint',
        message: 'Re-ejecutar con --auth (+ E2E_PASSWORD o --set-temp-password)',
      })
    );
    return;
  }

  if (!SUPABASE_URL || !ANON) {
    console.error('Falta SUPABASE URL/ANON en .env.staging.local');
    process.exit(1);
  }

  let password =
    process.env.E2E_PASSWORD || e2e.E2E_PASSWORD || staging.E2E_PASSWORD;

  if ((!password || setTemp) && SERVICE) {
    password = `FfPerf_${randomBytes(6).toString('hex')}!aA1`;
    const admin = createClient(SUPABASE_URL, SERVICE, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data: listed, error: listErr } = await admin.auth.admin.listUsers({
      page: 1,
      perPage: 200,
    });
    if (listErr) {
      console.error('listUsers', listErr.message);
      process.exit(1);
    }
    const user = listed.users.find(
      (u) => (u.email || '').toLowerCase() === OWNER_EMAIL
    );
    if (!user) {
      console.error('Owner lab no encontrado');
      process.exit(1);
    }
    const { error: upErr } = await admin.auth.admin.updateUserById(user.id, {
      password,
    });
    if (upErr) {
      console.error('set password', upErr.message);
      process.exit(1);
    }
    console.log(
      JSON.stringify({
        type: 'auth_setup',
        email: OWNER_EMAIL,
        tempPasswordSet: true,
      })
    );
  }

  if (!password) {
    console.error('Sin E2E_PASSWORD ni --set-temp-password');
    process.exit(1);
  }

  const client = createClient(SUPABASE_URL, ANON, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  await timeSamples('auth:signInWithPassword', 3, async () => {
    const { data, error } = await client.auth.signInWithPassword({
      email: OWNER_EMAIL,
      password,
    });
    if (error) throw new Error(error.message);
    return { hasSession: Boolean(data.session) };
  });

  // Sesión estable para el resto
  const { data: signed, error: signErr } = await client.auth.signInWithPassword({
    email: OWNER_EMAIL,
    password,
  });
  if (signErr || !signed.session) {
    console.error('login failed', signErr?.message);
    process.exit(1);
  }

  await timeSamples('db:profile', 5, async () => {
    const { error } = await client
      .from('profiles')
      .select('id, email, full_name, last_pharmacy_id, account_kind')
      .eq('id', signed.user.id)
      .maybeSingle();
    if (error) throw new Error(error.message);
  });

  await timeSamples('db:memberships_active', 5, async () => {
    const { error } = await client
      .from('pharmacy_memberships')
      .select('id, pharmacy_id, roles!pharmacy_memberships_role_id_fkey!inner(key,name)')
      .eq('profile_id', signed.user.id)
      .eq('status', 'active');
    if (error) throw new Error(error.message);
  });

  await timeSamples('db:commercial_bundle_parallel', 5, async () => {
    const [a, b, c] = await Promise.all([
      client
        .from('pharmacies')
        .select('id, name, status, suspension_reason')
        .eq('id', PHARMACY_ID)
        .maybeSingle(),
      client
        .from('subscriptions')
        .select(
          'status, trial_end, current_period_end, cancel_at_period_end, grace_period_ends_at, commercial_reason'
        )
        .eq('pharmacy_id', PHARMACY_ID)
        .in('status', ['trialing', 'active', 'past_due', 'paused'])
        .limit(1),
      client
        .from('pharmacy_commercial_trials')
        .select('status, prepared_at, activated_at, ends_at, program')
        .eq('pharmacy_id', PHARMACY_ID)
        .maybeSingle(),
    ]);
    if (a.error) throw new Error(a.error.message);
    if (b.error) throw new Error(b.error.message);
    // trial table may miss on older DBs
    void c;
  });

  await timeSamples('db:products_limit150', 5, async () => {
    const { error, data } = await client
      .from('pharmacy_products')
      .select(
        'id, name, price, stock, is_active, category, brand, sku, ean'
      )
      .eq('pharmacy_id', PHARMACY_ID)
      .order('name')
      .range(0, 149);
    if (error) throw new Error(error.message);
    return { rows: data?.length ?? 0 };
  });

  await timeSamples('db:products_limit500_ref', 3, async () => {
    const { error, data } = await client
      .from('pharmacy_products')
      .select('id, name, price, stock, is_active, category')
      .eq('pharmacy_id', PHARMACY_ID)
      .order('name')
      .range(0, 499);
    if (error) throw new Error(error.message);
    return { rows: data?.length ?? 0 };
  });

  await timeSamples('db:orders_limit80', 5, async () => {
    const { error, data } = await client
      .from('pharmacy_orders')
      .select('id, display_number, status, created_at, origin_surface')
      .eq('pharmacy_id', PHARMACY_ID)
      .order('created_at', { ascending: false })
      .limit(80);
    if (error) throw new Error(error.message);
    return { rows: data?.length ?? 0 };
  });

  // HTML autenticado: cookie supabase (formato chunked simplificado no siempre funciona).
  // Medimos redirección a login vs 200 con Bearer no aplica a RSC.
  // Proxy: coste de «layout tenant» ≈ auth + memberships + commercial_bundle + pharmacies list.
  console.log(
    JSON.stringify({
      type: 'derived',
      note: 'layout_tenant_floor ≈ profile+memberships+commercial_parallel (p50 sum if sequential; parallel ≈ max)',
    })
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
