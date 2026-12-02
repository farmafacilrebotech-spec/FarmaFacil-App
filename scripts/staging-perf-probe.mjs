#!/usr/bin/env node
/**
 * Probe de rendimiento STAGING (sin secretos en salida).
 * - Región Vercel (x-vercel-id)
 * - TTFB páginas públicas
 * - Auth + consultas autenticadas vía usuario dedicado de rendimiento
 *
 * Uso:
 *   node scripts/staging-perf-probe.mjs
 *   node scripts/staging-perf-probe.mjs --auth
 *
 * Auth (--auth): magiclink admin → verifyOtp sobre PERF_PROBE_EMAIL.
 * NUNCA modifica contraseñas del kit QA manual.
 * --set-temp-password está DESHABILITADO (rompe el kit).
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
/** Usuario exclusivo de probes; no forma parte del kit QA manual. */
const PERF_PROBE_EMAIL =
  process.env.PERF_PROBE_EMAIL || 'perf.probe.074@farmafacil.test';

/** Correos del kit QA que NUNCA deben recibir updateUserById desde este script. */
const QA_KIT_EMAILS = new Set(
  [
    'emails.sa.075-emails-stage@farmafacil.test',
    'catalog.owner.074@farmafacil.test',
    'catalog.admin.074@farmafacil.test',
    'catalog.pharmacist.074@farmafacil.test',
    'catalog.staff.074@farmafacil.test',
    'cliente.test3070@farmafacil.test',
    'lab.cliente.b.clientsqr@farmafacil.test',
    'catalog.outsider.074@farmafacil.test',
    'catalog.dual.074@farmafacil.test',
  ].map((e) => e.toLowerCase())
);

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

async function findUserByEmail(admin, email) {
  const target = email.toLowerCase();
  for (let page = 1; page <= 10; page++) {
    const { data, error } = await admin.auth.admin.listUsers({
      page,
      perPage: 200,
    });
    if (error) throw error;
    const users = data?.users || [];
    const hit = users.find((u) => (u.email || '').toLowerCase() === target);
    if (hit) return hit;
    if (users.length < 200) break;
  }
  return null;
}

/**
 * Asegura usuario de rendimiento con membership active en Fase7.
 * No toca usuarios del kit QA.
 */
async function ensurePerfProbeUser(admin) {
  if (QA_KIT_EMAILS.has(PERF_PROBE_EMAIL.toLowerCase())) {
    throw new Error(
      `PERF_PROBE_EMAIL no puede ser un usuario del kit QA (${PERF_PROBE_EMAIL})`
    );
  }
  if (!SUPABASE_URL?.includes('dazfdcjscnpfvhcyjddt')) {
    throw new Error('Abort: probe auth solo en staging dazfdcjscnpfvhcyjddt');
  }

  let user = await findUserByEmail(admin, PERF_PROBE_EMAIL);
  if (!user) {
    const { data, error } = await admin.auth.admin.createUser({
      email: PERF_PROBE_EMAIL,
      email_confirm: true,
      user_metadata: { purpose: 'perf-probe', lab: true },
    });
    if (error) throw new Error(`createUser perf: ${error.message}`);
    user = data.user;
  }

  const { error: profileErr } = await admin.from('profiles').upsert(
    {
      id: user.id,
      email: PERF_PROBE_EMAIL,
      full_name: 'Perf Probe Lab',
      account_kind: 'staff',
    },
    { onConflict: 'id' }
  );
  if (profileErr) {
    console.log(
      JSON.stringify({
        type: 'warn',
        message: 'profiles upsert',
        detail: profileErr.message,
      })
    );
  }

  const { data: roleRow, error: roleErr } = await admin
    .from('roles')
    .select('id')
    .eq('key', 'STAFF')
    .maybeSingle();
  if (roleErr || !roleRow?.id) {
    throw new Error(roleErr?.message || 'Rol STAFF no encontrado');
  }

  const { data: existingMem } = await admin
    .from('pharmacy_memberships')
    .select('id, status')
    .eq('pharmacy_id', PHARMACY_ID)
    .eq('profile_id', user.id)
    .maybeSingle();

  if (!existingMem) {
    const { error: memErr } = await admin.from('pharmacy_memberships').insert({
      pharmacy_id: PHARMACY_ID,
      profile_id: user.id,
      role_id: roleRow.id,
      status: 'active',
    });
    if (memErr) throw new Error(`membership insert: ${memErr.message}`);
  } else if (existingMem.status !== 'active') {
    const { error: memErr } = await admin
      .from('pharmacy_memberships')
      .update({ status: 'active', role_id: roleRow.id })
      .eq('id', existingMem.id);
    if (memErr) throw new Error(`membership update: ${memErr.message}`);
  }

  return user;
}

async function sessionViaMagicLink(admin, email) {
  const { data, error } = await admin.auth.admin.generateLink({
    type: 'magiclink',
    email,
  });
  if (error) throw new Error(`generateLink: ${error.message}`);
  const tokenHash = data.properties?.hashed_token;
  if (!tokenHash) throw new Error('sin hashed_token');
  const client = createClient(SUPABASE_URL, ANON, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const verified = await client.auth.verifyOtp({
    type: 'email',
    token_hash: tokenHash,
  });
  if (verified.error || !verified.data.session) {
    throw new Error(verified.error?.message || 'verifyOtp failed');
  }
  return { client, session: verified.data.session, user: verified.data.user };
}

async function main() {
  const wantAuth = process.argv.includes('--auth');
  if (process.argv.includes('--set-temp-password')) {
    console.error(
      JSON.stringify({
        type: 'error',
        message:
          '--set-temp-password está deshabilitado: alteraba el kit QA. Usa --auth (magiclink sobre perf.probe).',
      })
    );
    process.exit(2);
  }

  console.log(
    JSON.stringify({
      type: 'env',
      base: BASE,
      pharmacyId: PHARMACY_ID,
      publicId: PUBLIC_ID,
      perfProbeEmail: PERF_PROBE_EMAIL,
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
        message:
          'Re-ejecutar con --auth (magiclink sobre usuario perf.probe; no toca kit QA)',
      })
    );
    return;
  }

  if (!SUPABASE_URL || !ANON || !SERVICE) {
    console.error('Falta SUPABASE URL/ANON/SERVICE en .env.staging.local');
    process.exit(1);
  }
  if (!SUPABASE_URL.includes('dazfdcjscnpfvhcyjddt')) {
    console.error('Abort: no es staging dazfdcjscnpfvhcyjddt');
    process.exit(2);
  }

  const admin = createClient(SUPABASE_URL, SERVICE, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  await ensurePerfProbeUser(admin);
  console.log(
    JSON.stringify({
      type: 'auth_setup',
      email: PERF_PROBE_EMAIL,
      method: 'magiclink',
      passwordMutated: false,
      kitUntouched: true,
    })
  );

  const tAuth0 = performance.now();
  const { client, user } = await sessionViaMagicLink(admin, PERF_PROBE_EMAIL);
  console.log(
    JSON.stringify({
      type: 'sample',
      label: 'auth:magiclink_verifyOtp',
      n: 1,
      p50: Math.round(performance.now() - tAuth0),
      p95: Math.round(performance.now() - tAuth0),
      meta: { hasSession: true, userId: user.id },
    })
  );

  await timeSamples('db:profile', 5, async () => {
    const { error } = await client
      .from('profiles')
      .select('id, email, full_name, last_pharmacy_id, account_kind')
      .eq('id', user.id)
      .maybeSingle();
    if (error) throw new Error(error.message);
  });

  await timeSamples('db:memberships_active', 5, async () => {
    const { error } = await client
      .from('pharmacy_memberships')
      .select(
        'id, pharmacy_id, roles!pharmacy_memberships_role_id_fkey!inner(key,name)'
      )
      .eq('profile_id', user.id)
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
    void c;
  });

  await timeSamples('db:products_limit150', 5, async () => {
    const { error, data } = await client
      .from('pharmacy_products')
      .select('id, name, price, stock, is_active, category, brand, sku, ean')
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
