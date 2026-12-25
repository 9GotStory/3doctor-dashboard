/**
 * Keys that stand for a name in a URL (ADR-0011, ADR-0021). They are keyed with a Worker secret, so
 * nobody can find a name by hashing a list of names. `purpose` keeps two uses of one secret apart.
 */
export async function importOpaqueKeySecret(purpose: string, secret: string): Promise<CryptoKey> {
  const keyBytes = new TextEncoder().encode(`${purpose}|${secret}`);
  return crypto.subtle.importKey('raw', keyBytes, { name: 'HMAC', hash: 'SHA-256' }, false, [
    'sign',
  ]);
}

/** The first 16 bytes of the HMAC-SHA-256 as 32 hex digits. */
export async function computeOpaqueKey(value: string, hmacKey: CryptoKey): Promise<string> {
  const digest = await crypto.subtle.sign('HMAC', hmacKey, new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest, 0, 16), (byte) =>
    byte.toString(16).padStart(2, '0'),
  ).join('');
}
