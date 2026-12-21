import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CSRF_HEADER_NAME, CSRF_HEADER_VALUE } from './api';
import { getOAuthUrl } from './auth';

describe('auth helper (same-origin /api/auth/start)', () => {
  const fetchMock = vi.fn<typeof fetch>();

  beforeEach(() => {
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    fetchMock.mockReset();
  });

  it('calls POST /api/auth/start with CSRF header and returns authUrl', async () => {
    const authUrl =
      'https://accounts.google.com/o/oauth2/v2/auth?client_id=test&state=abc&code_challenge=xyz';
    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({ authUrl, state: 'abc' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    const url = await getOAuthUrl();

    expect(url).toBe(authUrl);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [reqUrl, init] = fetchMock.mock.calls[0]!;
    expect(reqUrl).toBe('/api/auth/start');
    expect(init?.method).toBe('POST');
    expect(init?.credentials).toBe('same-origin');
    const headers = new Headers(init?.headers);
    expect(headers.get(CSRF_HEADER_NAME)).toBe(CSRF_HEADER_VALUE);
  });

  it('throws a clear error when /api/auth/start returns an error payload', async () => {
    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          error: {
            code: 'OAUTH_NOT_CONFIGURED',
            message: 'Google OAuth client is not configured',
          },
        }),
        { status: 503, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    await expect(getOAuthUrl()).rejects.toThrow(/Google OAuth client is not configured/);
  });

  it('throws when server response is missing authUrl', async () => {
    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({ state: 'abc' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    await expect(getOAuthUrl()).rejects.toThrow(/no authUrl returned/i);
  });
});
