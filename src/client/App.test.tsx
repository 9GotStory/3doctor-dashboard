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
      name: /ลงชื่อเข้าใช้ด้วย Google/i,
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
    expect(await screen.findByText(/PDPA/)).toBeInTheDocument();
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

    await screen.findByRole('heading', { name: /Dashboard อสม\./i });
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

    await user.click(screen.getByRole('button', { name: /กลับไปหน้าลงชื่อเข้าใช้/ }));
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/login');
    });
  });
});
