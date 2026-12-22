/**
 * Application-level AES-256-GCM encryption + HMAC-SHA-256 blind index helpers
 * for `personal_records` national ID protection (ADR-0008).
 *
 * Uses standard Web Crypto API (`crypto.subtle`) so it executes identically inside
 * Cloudflare Workers and Node.js 26 with zero external dependencies.
 *
 * Security Invariants:
 * - Requires a 64-character hex (32-byte / 256-bit) `PERSONAL_PII_KEY` secret.
 * - Derives separate AES-256-GCM and HMAC-SHA-256 subkeys via HKDF-SHA-256.
 * - Uses a fresh random 96-bit (12-byte) IV for every `encryptPersonalPii()` call.
 * - Fails closed on missing/invalid key or tampered ciphertext.
 */

const KEY_HEX_RE = /^[0-9a-f]{64}$/i;
const CIPHERTEXT_PREFIX = 'v1:';
const IV_BYTES = 12;
const HKDF_SALT = new TextEncoder().encode('3doctor-dashboard:personal-pii:v1');
const AES_INFO = new TextEncoder().encode('aes-256-gcm');
const HMAC_INFO = new TextEncoder().encode('hmac-sha-256');

function hexToBytes(hex: string): Uint8Array<ArrayBuffer> {
  const clean = hex.trim();
  if (clean.length % 2 !== 0 || !/^[0-9a-f]*$/i.test(clean)) {
    throw new Error('Invalid hex string');
  }
  const bytes = new Uint8Array(new ArrayBuffer(clean.length / 2));
  for (let i = 0; i < bytes.length; i++) {
    bytes[i] = Number.parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  }
  return bytes;
}

function bytesToHex(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i++) {
    out += (bytes[i] ?? 0).toString(16).padStart(2, '0');
  }
  return out;
}

/**
 * Returns true if `keyHex` is a valid 64-character hex 256-bit key.
 */
export function isValidPersonalPiiKey(keyHex: string | undefined): keyHex is string {
  return typeof keyHex === 'string' && KEY_HEX_RE.test(keyHex.trim());
}

/**
 * Strips dashes/whitespace and validates a 13-digit Thai national ID.
 * Returns normalized 13 digits or `''` if invalid.
 */
export function normalizeThaiCid(raw: unknown): string {
  if (raw === null || raw === undefined) return '';
  const digits = String(raw)
    .replace(/[\s-]+/g, '')
    .trim();
  return /^\d{13}$/.test(digits) ? digits : '';
}

/**
 * Formats a 13-digit Thai national ID into display-masked form `X-XXXX-XXXXX-XX-X`
 * (masking the last 4 digits as `X-XX-X`, matching upstream 3doctor display).
 * Preserves already-masked `X-XXXX-XXXXX-XX-X` inputs.
 */
export function formatMaskedCid(rawOrMasked: unknown): string {
  if (rawOrMasked === null || rawOrMasked === undefined) return '';
  const text = String(rawOrMasked).trim();
  if (!text) return '';

  const digits = normalizeThaiCid(text);
  if (digits) {
    return `${digits.slice(0, 1)}-${digits.slice(1, 5)}-${digits.slice(5, 9)}X-XX-X`;
  }

  // Already masked display from upstream (e.g. `1-2345-6789X-XX-X`)
  if (/^\d-\d{4}-\d{4}X-XX-X$/i.test(text)) {
    return text.toUpperCase();
  }

  return '';
}

async function importHkdfMasterKey(keyHex: string): Promise<CryptoKey> {
  if (!isValidPersonalPiiKey(keyHex)) {
    throw new Error('PERSONAL_PII_KEY must be a 64-character hex string (256-bit key)');
  }
  const keyBytes = hexToBytes(keyHex);
  return crypto.subtle.importKey('raw', keyBytes, 'HKDF', false, ['deriveKey']);
}

const RESERVED_HKDF_DOMAIN_INFOS = new Set(['aes-256-gcm', 'hmac-sha-256']);

async function deriveAesKeyForInfo(
  masterKey: CryptoKey,
  info: Uint8Array<ArrayBuffer>,
): Promise<CryptoKey> {
  return crypto.subtle.deriveKey(
    { name: 'HKDF', hash: 'SHA-256', salt: HKDF_SALT, info },
    masterKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

async function deriveAesKey(keyHex: string): Promise<CryptoKey> {
  const masterKey = await importHkdfMasterKey(keyHex);
  return deriveAesKeyForInfo(masterKey, AES_INFO);
}

async function deriveHmacKey(keyHex: string): Promise<CryptoKey> {
  const masterKey = await importHkdfMasterKey(keyHex);
  return crypto.subtle.deriveKey(
    { name: 'HKDF', hash: 'SHA-256', salt: HKDF_SALT, info: HMAC_INFO },
    masterKey,
    { name: 'HMAC', hash: 'SHA-256', length: 256 },
    false,
    ['sign'],
  );
}

export interface DerivedPersonalPiiKeys {
  aesKey: CryptoKey;
  hmacKey: CryptoKey;
}

/**
 * Derives both AES-256-GCM and HMAC-SHA-256 CryptoKeys ONCE per batch/request
 * so multi-row sync loops stay safely under Cloudflare Workers Free's 10ms CPU cap.
 */
export async function derivePersonalPiiKeys(keyHex: string): Promise<DerivedPersonalPiiKeys> {
  const masterKey = await importHkdfMasterKey(keyHex);
  const [aesKey, hmacKey] = await Promise.all([
    deriveAesKeyForInfo(masterKey, AES_INFO),
    crypto.subtle.deriveKey(
      { name: 'HKDF', hash: 'SHA-256', salt: HKDF_SALT, info: HMAC_INFO },
      masterKey,
      { name: 'HMAC', hash: 'SHA-256', length: 256 },
      false,
      ['sign'],
    ),
  ]);
  return { aesKey, hmacKey };
}

export async function encryptPersonalPiiWithKey(
  plaintext: string,
  aesKey: CryptoKey,
): Promise<string> {
  const clean = plaintext.trim();
  if (!clean) return '';

  const iv = crypto.getRandomValues(new Uint8Array(IV_BYTES));
  const encoded = new TextEncoder().encode(clean);
  const encrypted = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, aesKey, encoded);
  return `${CIPHERTEXT_PREFIX}${bytesToHex(iv)}:${bytesToHex(new Uint8Array(encrypted))}`;
}

export async function decryptPersonalPiiWithKey(
  ciphertext: string,
  aesKey: CryptoKey,
): Promise<string> {
  const clean = ciphertext.trim();
  if (!clean) return '';

  if (!clean.startsWith(CIPHERTEXT_PREFIX)) {
    throw new Error('Unsupported encrypted payload version');
  }

  const parts = clean.slice(CIPHERTEXT_PREFIX.length).split(':');
  if (parts.length !== 2 || !parts[0] || !parts[1]) {
    throw new Error('Malformed encrypted payload');
  }

  const iv = hexToBytes(parts[0]);
  if (iv.length !== IV_BYTES) {
    throw new Error('Invalid AES-GCM IV length');
  }

  const cipherBytes = hexToBytes(parts[1]);
  const decrypted = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, aesKey, cipherBytes);
  return new TextDecoder().decode(decrypted);
}

export async function computeCidHmacWithKey(rawCid: string, hmacKey: CryptoKey): Promise<string> {
  const normalized = normalizeThaiCid(rawCid);
  if (!normalized) return '';

  const sig = await crypto.subtle.sign('HMAC', hmacKey, new TextEncoder().encode(normalized));
  return bytesToHex(new Uint8Array(sig));
}

/**
 * Encrypts a non-empty sensitive string using AES-256-GCM with a random 96-bit IV.
 * Output format: `v1:<24-hex-iv>:<ciphertext+tag-hex>`.
 * Returns `''` when `plaintext` is empty.
 */
export async function encryptPersonalPii(plaintext: string, keyHex: string): Promise<string> {
  const clean = plaintext.trim();
  if (!clean) return '';
  const aesKey = await deriveAesKey(keyHex);
  return encryptPersonalPiiWithKey(clean, aesKey);
}

/**
 * Decrypts a `v1:<ivHex>:<cipherHex>` AES-256-GCM payload.
 * Returns `''` when `ciphertext` is empty. Throws on malformed/tampered input or wrong key.
 */
export async function decryptPersonalPii(ciphertext: string, keyHex: string): Promise<string> {
  const clean = ciphertext.trim();
  if (!clean) return '';
  const aesKey = await deriveAesKey(keyHex);
  return decryptPersonalPiiWithKey(clean, aesKey);
}

/**
 * Derives an isolated AES-256-GCM CryptoKey for a custom HKDF domain `info` string
 * (e.g. `moph-upstream-session-v1`), keeping keys cryptographically separated from CID keys.
 */
export async function deriveDomainAesKey(keyHex: string, domainInfo: string): Promise<CryptoKey> {
  const normalizedInfo = domainInfo.trim();
  if (!normalizedInfo || RESERVED_HKDF_DOMAIN_INFOS.has(normalizedInfo)) {
    throw new Error('domainInfo must be a non-empty, non-reserved HKDF domain string');
  }
  const masterKey = await importHkdfMasterKey(keyHex);
  return deriveAesKeyForInfo(masterKey, new TextEncoder().encode(normalizedInfo));
}

/**
 * Computes a deterministic 64-character lowercase HMAC-SHA-256 blind index for a
 * normalized 13-digit Thai national ID. Returns `''` if `rawCid` is not a valid 13-digit ID.
 */
export async function computeCidHmac(rawCid: string, keyHex: string): Promise<string> {
  const normalized = normalizeThaiCid(rawCid);
  if (!normalized) return '';
  const hmacKey = await deriveHmacKey(keyHex);
  return computeCidHmacWithKey(normalized, hmacKey);
}
