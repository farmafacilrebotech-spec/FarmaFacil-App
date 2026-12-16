import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { HELP_DOC_BODY as bodyCliente } from './bodies/manual-cliente.ts';
import { HELP_DOC_BODY as bodyFarmacia } from './bodies/manual-farmacia.ts';

describe('help doc bodies FAR-12', () => {
  it('manual farmacia embebido con contenido real', () => {
    assert.match(bodyFarmacia, /Manual de usuario — Farmacia/);
    assert.ok(bodyFarmacia.length > 500);
  });

  it('manual cliente embebido con contenido real', () => {
    assert.match(bodyCliente, /Manual de usuario — Cliente/);
    assert.ok(bodyCliente.length > 500);
  });
});
