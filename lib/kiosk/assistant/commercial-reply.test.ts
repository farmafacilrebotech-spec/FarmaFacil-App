import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  looksLikeProductEnumeration,
  sanitizeCommercialAssistantReply,
  stripVisibleMarkdown,
} from './commercial-reply.ts';

describe('respuesta comercial del asistente', () => {
  it('elimina asteriscos y markdown visible', () => {
    assert.equal(stripVisibleMarkdown('**Hola** *mundo*'), 'Hola mundo');
    assert.equal(stripVisibleMarkdown('1. Crema A\n2. Crema B').includes('*'), false);
  });

  it('detecta enumeraciones de productos', () => {
    assert.equal(
      looksLikeProductEnumeration('1. Crema A 12,90 €\n2. Crema B 9,50 €'),
      true
    );
  });

  it('sustituye listados por una respuesta conversacional', () => {
    const reply = sanitizeCommercialAssistantReply({
      reply: '1. Crema A · 12,90 €\n2. Crema B · 8,00 €',
      productCount: 2,
      sought: true,
      channel: 'kiosk',
    });
    assert.equal(reply.includes('*'), false);
    assert.equal(/^\s*\d+\./m.test(reply), false);
    assert.match(reply, /varias opciones/i);
  });

  it('en kiosko no invita a ir al kiosko', () => {
    const reply = sanitizeCommercialAssistantReply({
      reply: 'Puedes dirigirte al kiosko para ver más.',
      productCount: 1,
      sought: true,
      channel: 'kiosk',
    });
    assert.equal(/kiosko/i.test(reply), false);
  });
});
