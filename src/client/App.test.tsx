import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { UnauthorizedHandler } from './App';
import { UNAUTHORIZED_EVENT } from './lib/api';
import { createAppRoutes } from './router';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function renderAtPath(initialEntry: string) {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
      mutations: { retry: false },
    },
  });
  const router = createMemoryRouter(createAppRoutes(queryClient), {
    initialEntries: [initialEntry],
  });

  const result = render(
    <QueryClientProvider client={queryClient}>
      <UnauthorizedHandler router={router} />
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );

  return { ...result, queryClient, router };
}

describe('App routing, cookie auth guard, and OAuth callback', () => {
  const fetchMock = vi.fn<typeof fetch>();

  beforeEach(() => {
    vi.stubGlobal('fetch', fetchMock);
    sessionStorage.clear();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    fetchMock.mockReset();
    sessionStorage.clear();
  });

  it('redirects unauthenticated visit to / onto /login in ready state (no GAS warmup)', async () => {
    fetchMock.mockResolvedValueOnce(
      jsonResponse({ authorized: false, error: 'unauthorized' }, 401),
    );

    const { router } = renderAtPath('/');

    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/login');
    });

    const signInButton = await screen.findByRole('button', {
      name: /เข้าสู่ระบบด้วย Google/,
    });
    expect(signInButton).toBeEnabled();
    expect(screen.queryByText(/กำลังเตรียมระบบ/)).not.toBeInTheDocument();
  });

  it('redirects authenticated STAFF user away from /sync back to /', async () => {
    fetchMock.mockImplementation((input) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      if (url.startsWith('/api/auth/me')) {
        return Promise.resolve(
          jsonResponse({
            authorized: true,
            email: 'staff@example.test',
            role: 'STAFF',
            tambon: 'บ้านกลาง',
          }),
        );
      }
      if (url.startsWith('/api/budget-years')) {
        return Promise.resolve(
          jsonResponse({
            currentBudgetYear: '2569',
            defaultBudgetYear: '2569',
            availableYears: ['2569'],
            syncedYears: ['2569'],
          }),
        );
      }
      if (url.startsWith('/api/tambons')) {
        return Promise.resolve(jsonResponse({ budgetYear: '2569', tambons: ['บ้านกลาง'] }));
      }
      if (url.startsWith('/api/ncds')) {
        return Promise.resolve(
          jsonResponse({
            budgetYear: '2569',
            updatedAt: '30/09/2569 17:00',
            lastStatus: '✅ สำเร็จ',
            total: 0,
            records: [],
          }),
        );
      }
      return Promise.resolve(jsonResponse({}, 404));
    });

    const { router } = renderAtPath('/sync');

    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/');
    });
    expect(await screen.findByText('เจ้าหน้าที่หน่วยบริการ')).toBeInTheDocument();
    expect(screen.queryByText(/PDPA/)).not.toBeInTheDocument();
  });

  it('handles UNAUTHORIZED_EVENT by clearing query cache and navigating to /login', async () => {
    fetchMock.mockImplementation((input) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      if (url.startsWith('/api/auth/me')) {
        return Promise.resolve(
          jsonResponse({
            authorized: true,
            email: 'admin@example.test',
            role: 'SUPER_ADMIN',
            tambon: '',
          }),
        );
      }
      if (url.startsWith('/api/budget-years')) {
        return Promise.resolve(
          jsonResponse({
            currentBudgetYear: '2569',
            defaultBudgetYear: '2569',
            availableYears: ['2569'],
            syncedYears: ['2569'],
          }),
        );
      }
      if (url.startsWith('/api/tambons')) {
        return Promise.resolve(jsonResponse({ budgetYear: '2569', tambons: ['บ้านกลาง'] }));
      }
      if (url.startsWith('/api/ncds')) {
        return Promise.resolve(
          jsonResponse({
            budgetYear: '2569',
            updatedAt: '30/09/2569 17:00',
            lastStatus: '✅ สำเร็จ',
            total: 0,
            records: [],
          }),
        );
      }
      return Promise.resolve(jsonResponse({}, 404));
    });

    const { router, queryClient } = renderAtPath('/');

    await screen.findByRole('heading', { name: 'ติดตามงาน 3 หมอ' });
    expect(queryClient.getQueryData(['auth'])).toMatchObject({ email: 'admin@example.test' });

    window.dispatchEvent(new CustomEvent(UNAUTHORIZED_EVENT));

    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/login');
      expect(queryClient.getQueryData(['auth'])).toBeUndefined();
    });
  });

  it('exchanges OAuth code on /auth/callback without touching sessionStorage and navigates to /', async () => {
    fetchMock.mockImplementation((input) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      if (url === '/api/auth/exchange') {
        return Promise.resolve(
          jsonResponse({
            authorized: true,
            email: 'admin@example.test',
            role: 'SUPER_ADMIN',
            tambon: '',
          }),
        );
      }
      if (url.startsWith('/api/auth/me')) {
        return Promise.resolve(
          jsonResponse({
            authorized: true,
            email: 'admin@example.test',
            role: 'SUPER_ADMIN',
            tambon: '',
          }),
        );
      }
      if (url.startsWith('/api/budget-years')) {
        return Promise.resolve(
          jsonResponse({
            currentBudgetYear: '2569',
            defaultBudgetYear: '2569',
            availableYears: ['2569'],
            syncedYears: ['2569'],
          }),
        );
      }
      if (url.startsWith('/api/tambons')) {
        return Promise.resolve(jsonResponse({ budgetYear: '2569', tambons: [] }));
      }
      if (url.startsWith('/api/ncds')) {
        return Promise.resolve(
          jsonResponse({
            budgetYear: '2569',
            updatedAt: '',
            lastStatus: '',
            total: 0,
            records: [],
          }),
        );
      }
      return Promise.resolve(jsonResponse({}, 404));
    });

    const { router } = renderAtPath('/auth/callback?code=code-123&state=state-456');

    await waitFor(
      () => {
        expect(router.state.location.pathname).toBe('/');
      },
      { timeout: 3000 },
    );
    expect(sessionStorage.length).toBe(0);
  });

  it('shows error state on /auth/callback when authorization is denied and allows returning to /login', async () => {
    fetchMock.mockResolvedValueOnce(
      jsonResponse({ authorized: false, error: 'user not authorized' }, 403),
    );

    const user = userEvent.setup();
    const { router } = renderAtPath('/auth/callback?code=bad&state=denied-state');

    expect(await screen.findByText(/เข้าสู่ระบบไม่สำเร็จ/)).toBeInTheDocument();
    expect(screen.getByText(/user not authorized/)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /กลับไปหน้าเข้าสู่ระบบ/ }));
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/login');
    });
  });

  describe('return to the link after login (ADR-0014)', () => {
    let signedInAs: string | null;

    /** `signedInAs` drives every endpoint: `null` answers 401 like an expired session. */
    function mockApi() {
      fetchMock.mockImplementation((input) => {
        const url =
          typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
        if (url === '/api/auth/logout') {
          signedInAs = null;
          // A request still in flight during logout reports the ended session as expired.
          window.dispatchEvent(new CustomEvent(UNAUTHORIZED_EVENT));
          return Promise.resolve(jsonResponse({ success: true }));
        }
        if (url === '/api/auth/exchange') signedInAs = 'SUPER_ADMIN';
        if (!signedInAs) {
          return Promise.resolve(jsonResponse({ authorized: false, error: 'unauthorized' }, 401));
        }
        if (url.startsWith('/api/auth/')) {
          return Promise.resolve(
            jsonResponse({
              authorized: true,
              email: 'user@example.test',
              role: signedInAs,
              tambon: '',
            }),
          );
        }
        return Promise.resolve(jsonResponse({}, 404));
      });
    }

    function currentPath(router: ReturnType<typeof renderAtPath>['router']) {
      return decodeURIComponent(router.state.location.pathname + router.state.location.search);
    }

    async function expectPath(router: ReturnType<typeof renderAtPath>['router'], path: string) {
      await waitFor(() => expect(currentPath(router)).toBe(path), { timeout: 5_000 });
    }

    beforeEach(() => {
      signedInAs = null;
      mockApi();
    });

    it('returns a signed-out visitor to the shared link, once', async () => {
      const link = '/?year=2569&tab=elderly&units=00588';
      const { router } = renderAtPath(link);
      await expectPath(router, '/login');

      await router.navigate('/auth/callback?code=c1&state=s1');
      await expectPath(router, link);

      await router.navigate('/auth/callback?code=c2&state=s2');
      await expectPath(router, '/');
    });

    it('strips personal search text from the remembered link', async () => {
      const { router } = renderAtPath('/personal?search=1234567890123&tab=completeness');
      await expectPath(router, '/login');
      expect(JSON.stringify({ ...sessionStorage })).not.toContain('1234567890123');

      await router.navigate('/auth/callback?code=c3&state=s3');
      await expectPath(router, '/personal?tab=completeness');
    });

    it('returns to the open view when the session expires during use', async () => {
      signedInAs = 'SUPER_ADMIN';
      const { router } = renderAtPath('/personal?tab=completeness&doctorGap=missing_any');
      await screen.findByRole('heading', { name: /ทะเบียนประชากร 3 หมอ/ });

      signedInAs = null;
      window.dispatchEvent(new CustomEvent(UNAUTHORIZED_EVENT));
      await expectPath(router, '/login');

      await router.navigate('/auth/callback?code=c4&state=s4');
      await expectPath(router, '/personal?tab=completeness&doctorGap=missing_any');
    });

    it('still enforces the role of the user who signs in', async () => {
      const { router } = renderAtPath('/sync');
      await expectPath(router, '/login');

      fetchMock.mockImplementation((input) =>
        Promise.resolve(
          String(input).startsWith('/api/auth/')
            ? jsonResponse({
                authorized: true,
                email: 'staff@example.test',
                role: 'STAFF',
                tambon: 'บ้านกลาง',
              })
            : jsonResponse({}, 404),
        ),
      );
      await router.navigate('/auth/callback?code=c5&state=s5');
      await expectPath(router, '/');
    });

    it('forgets the destination on explicit logout', async () => {
      signedInAs = 'SUPER_ADMIN';
      const user = userEvent.setup();
      const { router } = renderAtPath('/personal?tab=completeness');
      await user.click(await screen.findByRole('button', { name: /ออกจากระบบ/ }));
      await expectPath(router, '/login');

      await waitFor(() => expect(sessionStorage.length).toBe(0));
      await router.navigate('/auth/callback?code=c6&state=s6');
      await expectPath(router, '/');
    });
  });
});
