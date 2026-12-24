import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, waitFor } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createAppRoutes } from './router';

function renderAtPath(initialEntry: string) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider
        router={createMemoryRouter(createAppRoutes(queryClient), {
          initialEntries: [initialEntry],
        })}
      />
    </QueryClientProvider>,
  );
}

describe('browser tab titles', () => {
  beforeEach(() => {
    // index.html ships a static title that each page must take over
    document.head.innerHTML = '<title>3Doctor สสอ.สอง</title>';
    vi.stubGlobal(
      'fetch',
      vi.fn<typeof fetch>((input) => {
        const isSessionCheck = String(input).startsWith('/api/auth/me');
        return Promise.resolve(
          new Response(
            JSON.stringify(
              isSessionCheck
                ? { authorized: true, email: 'super@example.test', role: 'SUPER_ADMIN', tambon: '' }
                : { error: { code: 'NOT_FOUND', message: 'synthetic' } },
            ),
            {
              status: isSessionCheck ? 200 : 404,
              headers: { 'Content-Type': 'application/json' },
            },
          ),
        );
      }),
    );
  });

  afterEach(() => {
    cleanup(); // React must remove its own <title> before the head is reset
    vi.unstubAllGlobals();
    document.head.innerHTML = '';
  });

  it.each([
    ['/', 'แดชบอร์ด — 3Doctor สสอ.สอง'],
    ['/personal?hospcode=GA0000588&search=SYNTHETIC', 'ข้อมูลประชากร — 3Doctor สสอ.สอง'],
    ['/admin', 'จัดการระบบ — 3Doctor สสอ.สอง'],
    ['/sync', 'Sync Console — 3Doctor สสอ.สอง'],
    ['/login', 'เข้าสู่ระบบ — 3Doctor สสอ.สอง'],
    ['/auth/callback', 'เข้าสู่ระบบ — 3Doctor สสอ.สอง'],
    ['/no-such-page', 'ไม่พบหน้า — 3Doctor สสอ.สอง'],
  ])('names %s as "%s"', async (path, title) => {
    renderAtPath(path);

    await waitFor(() => expect(document.title).toBe(title));
  });
});
