export const ISOLATED_SESSION_COOKIE = 'ff_cima_session';

export type IsolatedSession = {
  sub: string;
  email: string;
  exp: number;
};

function secret(env: NodeJS.ProcessEnv = process.env): string {
  const value = (env.FF_ISOLATED_SESSION_SECRET ?? '').trim();
  if (value.length < 32) throw new Error('isolated_session_secret_missing');
  return value;
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
}

function base64UrlToBytes(value: string): Uint8Array {
  const normalized = value.replaceAll('-', '+').replaceAll('_', '/');
  const remainder = normalized.length % 4;
  const padded = normalized + (remainder === 0 ? '' : '='.repeat(4 - remainder));
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  return bytes;
}

async function sign(body: string, env: NodeJS.ProcessEnv): Promise<string> {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret(env)),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const signature = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(body));
  return bytesToBase64Url(new Uint8Array(signature));
}

function sameSignature(left: string, right: string): boolean {
  if (left.length !== right.length) return false;
  let mismatch = 0;
  for (let index = 0; index < left.length; index += 1) {
    mismatch |= left.charCodeAt(index) ^ right.charCodeAt(index);
  }
  return mismatch === 0;
}

export async function sealIsolatedSession(
  input: { sub: string; email: string },
  now = Date.now(),
  env: NodeJS.ProcessEnv = process.env
): Promise<string> {
  const payload: IsolatedSession = {
    sub: input.sub,
    email: input.email,
    exp: now + 8 * 60 * 60 * 1000,
  };
  const body = bytesToBase64Url(new TextEncoder().encode(JSON.stringify(payload)));
  return `${body}.${await sign(body, env)}`;
}

export async function openIsolatedSession(
  token: string | undefined | null,
  now = Date.now(),
  env: NodeJS.ProcessEnv = process.env
): Promise<IsolatedSession | null> {
  if (!token) return null;
  const [body, signature] = token.split('.');
  if (!body || !signature || token.split('.').length !== 2) return null;
  const expected = await sign(body, env);
  if (!sameSignature(signature, expected)) return null;
  try {
    const parsed = JSON.parse(new TextDecoder().decode(base64UrlToBytes(body))) as IsolatedSession;
    if (!parsed?.sub || !parsed.email || typeof parsed.exp !== 'number') return null;
    if (parsed.exp <= now) return null;
    if (!/^[0-9a-f-]{36}$/i.test(parsed.sub)) return null;
    return parsed;
  } catch {
    return null;
  }
}
