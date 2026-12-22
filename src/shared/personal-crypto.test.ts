import { describe, expect, it } from 'vitest';
import {
  computeCidHmac,
  decryptPersonalPii,
  encryptPersonalPii,
  formatMaskedCid,
  isValidPersonalPiiKey,
  normalizeThaiCid,
} from './personal-crypto';

const TEST_KEY_HEX = '01'.repeat(32);
const OTHER_KEY_HEX = 'fe'.repeat(32);

describe('personal-crypto (AES-256-GCM + HMAC-SHA-256)', () => {
  it('validates 64-char hex keys strictly (fail-closed)', () => {
    expect(isValidPersonalPiiKey(TEST_KEY_HEX)).toBe(true);
    expect(isValidPersonalPiiKey(TEST_KEY_HEX.toUpperCase())).toBe(true);
    expect(isValidPersonalPiiKey('')).toBe(false);
    expect(isValidPersonalPiiKey(undefined)).toBe(false);
    expect(isValidPersonalPiiKey('too-short')).toBe(false);
    expect(isValidPersonalPiiKey('z'.repeat(64))).toBe(false);
  });

  it('normalizes and masks 13-digit synthetic national IDs accurately', () => {
    expect(normalizeThaiCid('1234567890123')).toBe('1234567890123');
    expect(normalizeThaiCid('1-2345-67890-12-3')).toBe('1234567890123');
    expect(normalizeThaiCid('invalid')).toBe('');
    expect(normalizeThaiCid('123456789012')).toBe('');

    expect(formatMaskedCid('1234567890123')).toBe('1-2345-6789X-XX-X');
    expect(formatMaskedCid('1-2345-67890-12-3')).toBe('1-2345-6789X-XX-X');
    expect(formatMaskedCid('1-2345-6789X-XX-X')).toBe('1-2345-6789X-XX-X');
    expect(formatMaskedCid('')).toBe('');
  });

  it('encrypts with random IVs and round-trips via AES-256-GCM', async () => {
    const c1 = await encryptPersonalPii('1234567890123', TEST_KEY_HEX);
    const c2 = await encryptPersonalPii('1234567890123', TEST_KEY_HEX);

    expect(c1).toMatch(/^v1:[0-9a-f]{24}:[0-9a-f]+$/);
    expect(c2).toMatch(/^v1:[0-9a-f]{24}:[0-9a-f]+$/);
    expect(c1).not.toBe(c2);
    expect(c1).not.toContain('1234567890123');

    expect(await decryptPersonalPii(c1, TEST_KEY_HEX)).toBe('1234567890123');
    expect(await decryptPersonalPii(c2, TEST_KEY_HEX)).toBe('1234567890123');
    expect(await encryptPersonalPii('', TEST_KEY_HEX)).toBe('');
    expect(await decryptPersonalPii('', TEST_KEY_HEX)).toBe('');
  });

  it('rejects decryption with wrong key or tampered ciphertext', async () => {
    const encrypted = await encryptPersonalPii('1234567890123', TEST_KEY_HEX);

    await expect(decryptPersonalPii(encrypted, OTHER_KEY_HEX)).rejects.toThrow();

    const tampered = `${encrypted.slice(0, -2)}${encrypted.endsWith('00') ? 'ff' : '00'}`;
    await expect(decryptPersonalPii(tampered, TEST_KEY_HEX)).rejects.toThrow();
    await expect(decryptPersonalPii('v2:bad:payload', TEST_KEY_HEX)).rejects.toThrow();
  });

  it('computes deterministic keyed HMAC-SHA-256 blind indexes', async () => {
    const h1 = await computeCidHmac('1234567890123', TEST_KEY_HEX);
    const h2 = await computeCidHmac('1-2345-67890-12-3', TEST_KEY_HEX);
    const hOtherCid = await computeCidHmac('9876543210987', TEST_KEY_HEX);
    const hOtherKey = await computeCidHmac('1234567890123', OTHER_KEY_HEX);

    expect(h1).toMatch(/^[0-9a-f]{64}$/);
    expect(h1).toBe(h2);
    expect(h1).not.toBe(hOtherCid);
    expect(h1).not.toBe(hOtherKey);
    expect(await computeCidHmac('not-a-cid', TEST_KEY_HEX)).toBe('');
  });
});
