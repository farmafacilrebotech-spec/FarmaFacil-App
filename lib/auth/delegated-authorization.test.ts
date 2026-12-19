/**
 * node --experimental-strip-types --test lib/auth/delegated-authorization.test.ts
 *
 * Si el middleware no puede leer la sesión, deja pasar la petición.
 * Eso no abre datos: el servidor sigue exigiendo sesión, rol y farmacia.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import path from 'node:path';

import { middlewareShouldRedirectToLogin } from './middleware-gate.ts';
import { decidePharmacyMembership } from './pharmacy-membership-decision.ts';

const root = path.resolve(import.meta.dirname, '../..');

const PHARMACY_A = '92dbe632-f82a-4c55-a737-3c77f105254e';
const PHARMACY_B = '123a479c-e9de-4011-8768-27df82cdbbb3';

const profile = { id: 'profile-1' };

function membership(pharmacyId: string, roleKey: string) {
  return {
    membershipId: `m-${pharmacyId}`,
    pharmacyId,
    roleKey,
    roleName: roleKey,
  };
}

const GATE =
  /hasPlatform(Permission|SuperAdminRole|SupportRole)|resolvePlatformAccess|resolveAppAccess|getCurrentProfile|requireActivePharmacyMembership|requirePharmacyCatalogAccess|requireOrders(View|Manage)|requireEmailsAccess|hasKioskInventory|hasKioskPurchasing|hasSuppliers|canManageCommercial|requireConsults(View|Manage)|ff_has_platform_permission|ff_has_pharmacy_permission/;

function read(rel: string): string {
  return readFileSync(path.join(root, rel), 'utf8');
}

function walk(dir: string, acc: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) walk(full, acc);
    else if (name.endsWith('actions.ts')) acc.push(full);
  }
  return acc;
}

function resolveImport(fromFile: string, spec: string): string | null {
  const rel = spec.startsWith('@/')
    ? path.join(root, spec.slice(2))
    : path.resolve(path.dirname(fromFile), spec);
  if (rel.endsWith('.ts') || rel.endsWith('.tsx')) {
    return existsSync(rel) ? rel : null;
  }
  for (const ext of ['.ts', '.tsx', '/index.ts']) {
    if (existsSync(rel + ext)) return rel + ext;
  }
  return null;
}

function reachesGate(file: string, depth: number, seen: Set<string>): boolean {
  if (!file || seen.has(file) || depth > 3) return false;
  seen.add(file);
  const text = readFileSync(file, 'utf8');
  if (GATE.test(text)) return true;
  const imports = [...text.matchAll(/from '(@\/[^']+|\.[^']+)'/g)].map(
    (match) => match[1]
  );
  return imports.some((spec) => {
    const next = resolveImport(file, spec);
    return next ? reachesGate(next, depth + 1, seen) : false;
  });
}

describe('middleware delega sin conceder acceso', () => {
  it('sin sesión y con comprobación posible, una ruta protegida va al login', () => {
    assert.equal(
      middlewareShouldRedirectToLogin({
        hasUser: false,
        isPublicRoute: false,
        sessionCheckUnavailable: false,
      }),
      true
    );
  });

  it('si el Edge no puede leer la sesión, no redirige y tampoco autoriza', () => {
    assert.equal(
      middlewareShouldRedirectToLogin({
        hasUser: false,
        isPublicRoute: false,
        sessionCheckUnavailable: true,
      }),
      false
    );
  });

  it('una sesión reconocida no se manda al login', () => {
    assert.equal(
      middlewareShouldRedirectToLogin({
        hasUser: true,
        isPublicRoute: false,
        sessionCheckUnavailable: false,
      }),
      false
    );
  });

  it('las rutas públicas no pasan por el login del panel', () => {
    assert.equal(
      middlewareShouldRedirectToLogin({
        hasUser: false,
        isPublicRoute: true,
        sessionCheckUnavailable: false,
      }),
      false
    );
  });

  it('el middleware de producción usa esa decisión', () => {
    const source = read('middleware.ts');
    assert.match(source, /middlewareShouldRedirectToLogin\(/);
    assert.doesNotMatch(
      source,
      /if \(!user && !isPublicRoute && !sessionCheckUnavailable\)/
    );
  });
});

describe('el servidor sigue cerrando paneles y APIs', () => {
  it('el panel de plataforma redirige al login antes de listar farmacias', () => {
    const source = read('app/(app)/layout.tsx');
    const gate = source.indexOf('resolvePlatformAccess()');
    const unauthenticated = source.indexOf("access.status === 'unauthenticated'");
    const data = source.indexOf('listPharmacies()');
    assert.ok(gate >= 0 && unauthenticated > gate);
    assert.ok(data > unauthenticated);
    assert.match(source, /redirect\('\/login'\)/);
    assert.match(source, /access\.status === 'forbidden'/);
  });

  it('el layout de farmacia exige membresía antes de cargar datos', () => {
    const source = read('app/f/[pharmacyId]/layout.tsx');
    const gate = source.indexOf('requireActivePharmacyMembership(');
    const data = source.indexOf('loadPharmacyTenantContext(');
    assert.ok(gate >= 0 && data > gate);
    assert.match(source, /reason === 'unauthenticated'/);
    assert.match(source, /redirect\('\/login'\)/);
  });

  it('el PDF de presupuesto comprueba el permiso antes de leer la fila', () => {
    const source = read('app/api/commercial/quote-pdf/route.ts');
    const gate = source.indexOf('canManageCommercialQuotes()');
    const row = source.indexOf(".from('commercial_quotes')");
    assert.ok(gate >= 0 && row > gate);
    assert.match(source, /status: 403/);
  });

  it('build-info no consulta tablas de negocio', () => {
    const source = read('app/api/build-info/route.ts');
    assert.doesNotMatch(source, /createClient|from\('/);
  });

  it('cada acción de panel o farmacia, y la API comercial, llega a un control de permiso', () => {
    const files = [
      ...walk(path.join(root, 'app/(app)')),
      ...walk(path.join(root, 'app/f')),
      path.join(root, 'app/api/commercial/quote-pdf/route.ts'),
    ];
    const missing = files.filter((file) => !reachesGate(file, 0, new Set()));
    assert.deepEqual(
      missing.map((file) => path.relative(root, file)),
      []
    );
  });
});

describe('aislamiento entre farmacias y roles', () => {
  it('un empleado de una farmacia no entra en otra', () => {
    const decision = decidePharmacyMembership({
      pharmacyId: PHARMACY_B,
      access: {
        status: 'pharmacy',
        profile,
        membership: membership(PHARMACY_A, 'STAFF'),
      },
    });
    assert.equal(decision.ok, false);
    if (!decision.ok) assert.equal(decision.reason, 'forbidden');
  });

  it('el titular solo abre la farmacia de su membresía', () => {
    const own = decidePharmacyMembership({
      pharmacyId: PHARMACY_A,
      access: {
        status: 'pharmacy',
        profile,
        membership: membership(PHARMACY_A, 'PHARMACY_OWNER'),
      },
    });
    const other = decidePharmacyMembership({
      pharmacyId: PHARMACY_B,
      access: {
        status: 'pharmacy',
        profile,
        membership: membership(PHARMACY_A, 'PHARMACY_OWNER'),
      },
    });
    assert.equal(own.ok, true);
    assert.equal(other.ok, false);
  });

  it('varias farmacias no abren una que no está en la lista', () => {
    const decision = decidePharmacyMembership({
      pharmacyId: PHARMACY_B,
      access: {
        status: 'multiple_pharmacies',
        profile,
        memberships: [
          membership(PHARMACY_A, 'PHARMACIST'),
          membership('2d01fcb1-be04-4079-ba96-ab98e91eae5d', 'STAFF'),
        ],
      },
    });
    assert.equal(decision.ok, false);
  });

  it('SuperAdmin sin membresía no entra en la ficha de una farmacia', () => {
    const decision = decidePharmacyMembership({
      pharmacyId: PHARMACY_A,
      access: { status: 'platform', profile },
      platformMemberships: { memberships: [] },
    });
    assert.equal(decision.ok, false);
    if (!decision.ok) assert.equal(decision.reason, 'forbidden');
  });

  it('SuperAdmin miembro solo entra en esa farmacia', () => {
    const allowed = decidePharmacyMembership({
      pharmacyId: PHARMACY_A,
      access: { status: 'platform', profile },
      platformMemberships: {
        memberships: [membership(PHARMACY_A, 'PHARMACY_ADMIN')],
      },
    });
    const denied = decidePharmacyMembership({
      pharmacyId: PHARMACY_B,
      access: { status: 'platform', profile },
      platformMemberships: {
        memberships: [membership(PHARMACY_A, 'PHARMACY_ADMIN')],
      },
    });
    assert.equal(allowed.ok, true);
    assert.equal(denied.ok, false);
  });

  it('sin sesión, soporte, cliente o invitado no abren la ficha', () => {
    for (const access of [
      { status: 'unauthenticated' as const },
      { status: 'platform_support' as const },
      { status: 'customer' as const },
      { status: 'invited' as const },
      { status: 'forbidden' as const },
    ]) {
      const decision = decidePharmacyMembership({
        pharmacyId: PHARMACY_A,
        access,
      });
      assert.equal(decision.ok, false);
    }
  });

  it('un identificador que no es de farmacia queda fuera', () => {
    const decision = decidePharmacyMembership({
      pharmacyId: 'no-es-uuid',
      access: { status: 'unauthenticated' },
    });
    assert.equal(decision.ok, false);
    if (!decision.ok) assert.equal(decision.reason, 'forbidden');
  });
});
