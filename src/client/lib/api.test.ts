import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  ApiError,
  api,
  CSRF_HEADER_NAME,
  CSRF_HEADER_VALUE,
  exchangeOAuthCode,
  UNAUTHORIZED_EVENT,
} from './api';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('api client (same-origin REST + HttpOnly cookie)', () => {
  const fetchMock = vi.fn<typeof fetch>();

  beforeEach(() => {
    vi.stubGlobal('fetch', fetchMock);
    window.history.replaceState({}, '', '/');
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    fetchMock.mockReset();
  });

  it('sends GET dashboard requests to same-origin /api/* with credentials: same-origin', async () => {
    fetchMock.mockResolvedValueOnce(
      jsonResponse({
        budgetYear: '2569',
        updatedAt: '30/09/2569 17:00',
        lastStatus: '✅ สำเร็จ',
        total: 1,
        records: [],
      }),
    );

    const res = await api.getNcdsJson('2569');

    expect(res.budgetYear).toBe('2569');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe('/api/ncds?budgetYear=2569&care=1');
    expect(init?.method).toBe('GET');
    expect(init?.credentials).toBe('same-origin');
  });

  it('formats elderly and elderly/screened query parameters cleanly', async () => {
    fetchMock.mockResolvedValueOnce(
      jsonResponse({
        budgetYear: '2569',
        wait: { updatedAt: '', lastStatus: '', total: 0, records: [] },
        screened: { total: 0, updatedAt: '', lastStatus: '', summary: null },
        allTambons: ['บ้านกลาง'],
      }),
    );

    await api.getElderlyJson(['บ้านกลาง', 'บ้านหนุน'], '2569');
    const [elderlyUrl] = fetchMock.mock.calls[0]!;
    expect(elderlyUrl).toBe(
      `/api/elderly?tambon=${encodeURIComponent('บ้านกลาง,บ้านหนุน')}&budgetYear=2569`,
    );

    fetchMock.mockResolvedValueOnce(
      jsonResponse({
        budgetYear: '2569',
        records: [],
        total: 0,
        page: 2,
        pages: 0,
      }),
    );

    await api.getElderlyScreened(2, 'บ้านกลาง', 'เสี่ยง', '2569');
    const [screenedUrl] = fetchMock.mock.calls[1]!;
    expect(screenedUrl).toBe(
      `/api/elderly/screened?page=2&tambon=${encodeURIComponent('บ้านกลาง')}&resultFilter=${encodeURIComponent('เสี่ยง')}&budgetYear=2569`,
    );
  });

  it('sends POST requests with application/json, credentials: same-origin, and CSRF header', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse({ ok: true }));

    const result = await api.logout();

    expect(result).toEqual({ ok: true });
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe('/api/auth/logout');
    expect(init?.method).toBe('POST');
    expect(init?.credentials).toBe('same-origin');
    const headers = new Headers(init?.headers);
    expect(headers.get('Content-Type')).toBe('application/json');
    expect(headers.get(CSRF_HEADER_NAME)).toBe(CSRF_HEADER_VALUE);
  });

  it('returns { authorized: false } from getMe on HTTP 401 and dispatches UNAUTHORIZED_EVENT unless silent', async () => {
    const onUnauthorized = vi.fn();
    window.addEventListener(UNAUTHORIZED_EVENT, onUnauthorized);

    try {
      fetchMock.mockResolvedValueOnce(
        jsonResponse({ authorized: false, error: 'unauthorized' }, 401),
      );
      const silentMe = await api.getMe({ silent: true });
      expect(silentMe).toEqual({ authorized: false, error: 'unauthorized' });
      expect(onUnauthorized).not.toHaveBeenCalled();

      fetchMock.mockResolvedValueOnce(
        jsonResponse({ authorized: false, error: 'unauthorized' }, 401),
      );
      const activeMe = await api.getMe();
      expect(activeMe).toEqual({ authorized: false, error: 'unauthorized' });
      expect(onUnauthorized).toHaveBeenCalledTimes(1);
    } finally {
      window.removeEventListener(UNAUTHORIZED_EVENT, onUnauthorized);
    }
  });

  it('dispatches UNAUTHORIZED_EVENT and throws ApiError(401) when a data endpoint returns 401', async () => {
    const onUnauthorized = vi.fn();
    window.addEventListener(UNAUTHORIZED_EVENT, onUnauthorized);

    try {
      fetchMock.mockResolvedValueOnce(
        jsonResponse({ error: { code: 'UNAUTHORIZED', message: 'Session expired' } }, 401),
      );

      await expect(api.getBudgetYears()).rejects.toMatchObject({
        name: 'ApiError',
        status: 401,
        code: 'UNAUTHORIZED',
        message: 'Session expired',
      });
      expect(onUnauthorized).toHaveBeenCalledTimes(1);
    } finally {
      window.removeEventListener(UNAUTHORIZED_EVENT, onUnauthorized);
    }
  });

  it('does not dispatch UNAUTHORIZED_EVENT when already on /login', async () => {
    window.history.replaceState({}, '', '/login');
    const onUnauthorized = vi.fn();
    window.addEventListener(UNAUTHORIZED_EVENT, onUnauthorized);

    try {
      fetchMock.mockResolvedValueOnce(
        jsonResponse({ error: { code: 'UNAUTHORIZED', message: 'Auth required' } }, 401),
      );
      await expect(api.getNcdsJson()).rejects.toBeInstanceOf(ApiError);
      expect(onUnauthorized).not.toHaveBeenCalled();
    } finally {
      window.removeEventListener(UNAUTHORIZED_EVENT, onUnauthorized);
    }
  });

  it('exchanges OAuth code via POST /api/auth/exchange and surfaces 403 denial without firing UNAUTHORIZED_EVENT', async () => {
    window.history.replaceState({}, '', '/auth/callback?code=abc&state=xyz');
    const onUnauthorized = vi.fn();
    window.addEventListener(UNAUTHORIZED_EVENT, onUnauthorized);

    try {
      fetchMock.mockResolvedValueOnce(
        jsonResponse({ authorized: false, error: 'user not authorized' }, 403),
      );

      const denied = await exchangeOAuthCode('abc', 'xyz');
      expect(denied).toEqual({ authorized: false, error: 'user not authorized' });
      expect(onUnauthorized).not.toHaveBeenCalled();

      const [url, init] = fetchMock.mock.calls[0]!;
      expect(url).toBe('/api/auth/exchange');
      expect(init?.method).toBe('POST');
      expect(init?.credentials).toBe('same-origin');
      const headers = new Headers(init?.headers);
      expect(headers.get(CSRF_HEADER_NAME)).toBe(CSRF_HEADER_VALUE);
      expect(JSON.parse(String(init?.body))).toEqual({ code: 'abc', state: 'xyz' });

      fetchMock.mockResolvedValueOnce(
        jsonResponse({
          authorized: true,
          email: 'admin@example.test',
          role: 'SUPER_ADMIN',
          tambon: '',
        }),
      );
      const ok = await exchangeOAuthCode('good', 'state-2');
      expect(ok).toEqual({
        authorized: true,
        email: 'admin@example.test',
        role: 'SUPER_ADMIN',
        tambon: '',
      });
    } finally {
      window.removeEventListener(UNAUTHORIZED_EVENT, onUnauthorized);
    }
  });
});
