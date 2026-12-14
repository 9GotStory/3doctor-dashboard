import assert from 'node:assert/strict';
import test from 'node:test';
import { createGasRuntime } from './harness.mjs';
import { SYNTHETIC_PROPERTIES } from './fixtures.mjs';

test('Seam B: base64UrlEncodeBytes satisfies RFC 4648 §5 including GAS signed negative bytes', () => {
  const { ctx, violations } = createGasRuntime();

  assert.equal(ctx.base64UrlEncodeBytes([]), '');
  assert.equal(ctx.base64UrlEncodeBytes([0x66]), 'Zg');
  assert.equal(ctx.base64UrlEncodeBytes([0x66, 0x6f, 0x6f]), 'Zm9v');
  // 0xFB (-5 signed) and 0xFF (-1 signed) produce '+/8=' in standard base64 -> '-_8' in base64url
  assert.equal(ctx.base64UrlEncodeBytes([0xfb, 0xff]), '-_8');
  assert.equal(ctx.base64UrlEncodeBytes([-5, -1]), '-_8');
  assert.deepEqual(violations, []);
});

test('Seam B: computeCodeChallenge matches RFC 7636 Appendix B S256 test vector', () => {
  const { ctx, violations } = createGasRuntime();

  const verifier = 'dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk';
  const expectedChallenge = 'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM';

  assert.equal(ctx.computeCodeChallenge(verifier), expectedChallenge);
  assert.deepEqual(violations, []);
});

test('Seam B: generateCodeVerifier generates deterministic 43-char verifier when UUID source is fixed', () => {
  const { ctx, violations } = createGasRuntime({
    utilitiesOptions: {
      uuids: [
        '00112233-4455-6677-8899-aabbccddeeff',
        'ffeeddcc-bbaa-9988-7766-554433221100',
      ],
    },
  });

  const verifier = ctx.generateCodeVerifier();
  assert.equal(verifier.length, 43);
  assert.match(verifier, /^[A-Za-z0-9\-._~]+$/);

  const expectedHex = '00112233445566778899aabbccddeeff' + 'ffeeddccbbaa99887766554433221100';
  const expectedBase64Url = Buffer.from(expectedHex, 'hex')
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
  assert.equal(verifier, expectedBase64Url);
  assert.deepEqual(violations, []);
});

test('Seam B: getOAuthUrl() emits valid PKCE S256 params and caches one-shot state + verifier', () => {
  const { ctx, violations } = createGasRuntime({
    properties: SYNTHETIC_PROPERTIES,
  });

  const rawUrl = ctx.getOAuthUrl();
  const parsed = new URL(rawUrl);

  assert.equal(parsed.origin + parsed.pathname, 'https://accounts.google.com/o/oauth2/v2/auth');
  assert.equal(parsed.searchParams.get('client_id'), SYNTHETIC_PROPERTIES.OAUTH_CLIENT_ID);
  assert.equal(parsed.searchParams.get('redirect_uri'), `${SYNTHETIC_PROPERTIES.FRONTEND_URL}/auth/callback`);
  assert.equal(parsed.searchParams.get('code_challenge_method'), 'S256');
  assert.equal(parsed.searchParams.get('response_type'), 'code');

  const state = parsed.searchParams.get('state');
  const challenge = parsed.searchParams.get('code_challenge');
  assert.ok(state && state.length === 32, 'state is 32-char hex');
  assert.ok(challenge && challenge.length === 43, 'S256 challenge is 43 base64url chars');

  // One-shot verification & consumption
  assert.equal(ctx.verifyOAuthState(state), true);
  assert.equal(ctx.verifyOAuthState(state), false, 'state must be consumed after single use');

  const cachedVerifier = ctx.consumePkceVerifier(state);
  assert.equal(ctx.computeCodeChallenge(cachedVerifier), challenge);
  assert.equal(ctx.consumePkceVerifier(state), '', 'PKCE verifier must be consumed after single use');
  assert.deepEqual(violations, []);
});
