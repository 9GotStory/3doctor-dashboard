import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as XLSX from 'xlsx';
import { SyncConsolePage } from './sync-console-page';

function makeNcdsXlsx(): ArrayBuffer {
  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.aoa_to_sheet([
    ['รายงาน NCDs'],
    ['ปีงบประมาณ 2569'],
    ['คำนำหน้า', 'ชื่อ-นามสกุล', 'ตำบล', 'สังกัดหน่วยบริการ'],
    ['นาง', 'ทดสอบ หนึ่ง', 'บ้านกลาง', 'โรงพยาบาลส่งเสริมสุขภาพตำบลบ้านกลาง'],
  ]);
  XLSX.utils.book_append_sheet(wb, ws, 'Sheet1');
  const out = XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer | Uint8Array;
  return new Uint8Array(out).slice().buffer;
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('SyncConsolePage', () => {
  const fetchMock = vi.fn<typeof fetch>();

  beforeEach(() => {
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    fetchMock.mockReset();
  });

  it('streams live colo & progress logs into Terminal when SUPER_ADMIN triggers NCDs sync', async () => {
    const ncdsBytes = makeNcdsXlsx();

    fetchMock.mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;

      if (url.startsWith('/api/auth/me')) {
        return jsonResponse({
          authorized: true,
          email: 'admin@example.test',
          role: 'SUPER_ADMIN',
          tambon: '',
        });
      }
      if (url.startsWith('/api/budget-years')) {
        return jsonResponse({
          currentBudgetYear: '2569',
          defaultBudgetYear: '2569',
          availableYears: ['2569'],
          syncedYears: ['2569'],
        });
      }
      if (url.startsWith('/api/sync/status')) {
        return jsonResponse({
          budgetYear: '2569',
          currentBudgetYear: '2569',
          availableYears: ['2569'],
          syncedYears: ['2569'],
          NCDS: { updatedAt: '30/09/2569 17:00', lastStatus: '✅ สำเร็จ — 2 แถว' },
          CARB: { updatedAt: '-', lastStatus: 'unknown', cutIdCount: 0 },
          ELDERLY_WAIT: {
            updatedAt: '29/09/2569 17:00',
            lastStatus: '✅ ข้อมูลไม่เปลี่ยนแปลง — 4972 แถว',
            cutIdCount: 1200,
          },
        });
      }
      if (url === '/api/sync/fetch-raw') {
        return new Response(ncdsBytes, {
          status: 200,
          headers: { 'X-CF-Colo': 'BKK', 'X-Upstream-FileName': 'ncds-2569.xlsx' },
        });
      }
      if (url === '/api/sync/touch') {
        return jsonResponse({
          matched: false,
          skipped: false,
          budgetYear: '2569',
          moduleKey: 'NCDS',
          activeContentHash: '',
        });
      }
      if (url === '/api/sync/stage') {
        return jsonResponse(
          { runId: 'run-ncds-1', budgetYear: '2569', moduleKey: 'NCDS', status: 'staged' },
          201,
        );
      }
      if (url === '/api/sync/chunk') {
        return jsonResponse({ runId: 'run-ncds-1', inserted: 1, receivedRows: 1 });
      }
      if (url === '/api/sync/commit') {
        return jsonResponse({
          runId: 'run-ncds-1',
          budgetYear: '2569',
          moduleKey: 'NCDS',
          rowCount: 1,
          contentHash: 'c'.repeat(64),
          updatedAt: '20/12/2569 22:45',
          lastRun: '20/12/2569 22:45:00',
          lastStatus: '✅ สำเร็จ — 1 แถว',
        });
      }
      return jsonResponse({}, 404);
    });

    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
    });
    const router = createMemoryRouter([{ path: '/sync', element: <SyncConsolePage /> }], {
      initialEntries: ['/sync'],
    });

    render(
      <QueryClientProvider client={queryClient}>
        <RouterProvider router={router} />
      </QueryClientProvider>,
    );

    // The stored result loses the sign and the dash that the log needs
    expect(await screen.findByText('สำเร็จ 2 แถว')).toBeInTheDocument();
    expect(screen.getByText('30 ก.ย. 2569 เวลา 17.00 น.')).toBeInTheDocument();
    expect(screen.queryByText(/Stage|Master|ELDERLY_|NCDS|AES|unknown/)).not.toBeInTheDocument();

    // One notice, on the dataset whose file held full national IDs
    const notice = screen.getByText(/เลขประจำตัวประชาชนเต็ม 13 หลัก/);
    expect(notice).toHaveTextContent('1,200 ช่อง');
    expect(notice.parentElement).toHaveTextContent('ข้อมูลไม่เปลี่ยนแปลง 4972 แถว');

    const ncdsButton = await screen.findByRole('button', { name: /NCDs/i });
    const user = userEvent.setup();
    await user.click(ncdsButton);

    await waitFor(
      () => {
        const logRegion = screen.getByRole('log');
        expect(logRegion.textContent).toContain('colo=BKK');
        expect(logRegion.textContent).toContain('ซิงก์ 5 บทบาท NCDs ปีงบประมาณ 2569');
        expect(logRegion.textContent).toContain('บันทึกสำเร็จ');
      },
      { timeout: 4000 },
    );
  });

  it('continues a detail sync past failed people and logs how many failed', async () => {
    const batches: unknown[] = [];
    fetchMock.mockImplementation(async (input, init) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      if (url.startsWith('/api/auth/me')) {
        return jsonResponse({
          authorized: true,
          email: 'admin@example.test',
          role: 'SUPER_ADMIN',
          tambon: '',
        });
      }
      if (url === '/api/sync/personal/sync-detail-batch') {
        batches.push(JSON.parse(String(init?.body)));
        const isFirst = batches.length === 1;
        return jsonResponse({
          start: isFirst ? 0 : 2,
          nextStart: 2,
          enrichedCount: isFirst ? 13 : 4,
          writtenCount: isFirst ? 13 : 4,
          failedCount: isFirst ? 2 : 0,
          hasMore: isFirst,
          colo: 'BKK',
        });
      }
      return jsonResponse({}, 404);
    });

    render(
      <QueryClientProvider
        client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
      >
        <RouterProvider
          router={createMemoryRouter([{ path: '/sync', element: <SyncConsolePage /> }], {
            initialEntries: ['/sync'],
          })}
        />
      </QueryClientProvider>,
    );
    await userEvent.setup().click(await screen.findByRole('button', { name: /^ดึงรายละเอียด/ }));

    await waitFor(() => {
      expect(screen.getByRole('log').textContent).toContain(
        'ไม่มีผู้ที่รอดึงแล้ว ดึงเพิ่ม 17 คน ไม่สำเร็จ 2 คน',
      );
    });
    expect(batches).toEqual([
      { start: 0, maxModals: 15 },
      { start: 2, maxModals: 15 },
    ]);
  });

  it('names the columns that came or went, and says what to do about a refused file', async () => {
    fetchMock.mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      if (url.startsWith('/api/auth/me')) {
        return jsonResponse({
          authorized: true,
          email: 'admin@example.test',
          role: 'SUPER_ADMIN',
          tambon: '',
        });
      }
      if (url.startsWith('/api/sync/status')) {
        return jsonResponse({
          budgetYear: '2570',
          currentBudgetYear: '2570',
          availableYears: ['2570'],
          syncedYears: ['2570'],
          NCDS: {
            updatedAt: '29/12/2569 08:00',
            lastStatus:
              '⚠️ ไม่บันทึกไฟล์ใหม่ เพราะไม่มีคอลัมน์ที่ใช้คำนวณตัวเลข คือ “ตำบล” โปรดตรวจรายงานนี้ในระบบ 3 หมอ',
          },
          CARB: {
            updatedAt: '29/12/2569 08:00',
            lastStatus: '✅ สำเร็จ — 2 แถว',
            columnChanges: { added: [], removed: ['อำเภอ'] },
          },
          ELDERLY_OK: {
            updatedAt: '29/12/2569 08:00',
            lastStatus: '✅ สำเร็จ — 2 แถว',
            columnChanges: {
              added: ['ผลการคัดกรอง_ด้านที่ 1', 'โทรศัพท์'],
              removed: ['ด้านที่ 1', 'บ้านเลขที่', 'จังหวัด'],
            },
          },
        });
      }
      return jsonResponse({}, 404);
    });

    render(
      <QueryClientProvider
        client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
      >
        <RouterProvider
          router={createMemoryRouter([{ path: '/sync', element: <SyncConsolePage /> }], {
            initialEntries: ['/sync'],
          })}
        />
      </QueryClientProvider>,
    );

    const added = await screen.findByText(
      'คอลัมน์ใหม่ในไฟล์ปีงบประมาณ 2570 ได้แก่ “ผลการคัดกรอง ด้านที่ 1” และ “โทรศัพท์”',
    );
    expect(added.parentElement).toHaveTextContent(/^ผลการคัดกรองผู้สูงอายุ/);
    expect(
      screen.getByText('คอลัมน์ที่หายไปจากไฟล์ปีงบประมาณ 2570 ได้แก่ “ด้านที่ 1” “บ้านเลขที่” และ “จังหวัด”'),
    ).toBeInTheDocument();
    const removed = screen.getByText('คอลัมน์ที่หายไปจากไฟล์ปีงบประมาณ 2570 คือ “อำเภอ”');
    expect(removed.parentElement).toHaveTextContent(/^นับคาร์บ/);
    expect(screen.getAllByText(/^คอลัมน์ใหม่/)).toHaveLength(1);
    expect(screen.getByText(/โปรดตรวจรายงานนี้ในระบบ 3 หมอ/)).toHaveClass('text-amber-400');
  });
});
