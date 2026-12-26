import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { PersonalSummaryResponse } from '@/types/api';
import { makeRegistrySummary } from '../test-fixtures';
import { RegistryHeader } from './registry-header';

vi.mock('@/features/overview/format', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/features/overview/format')>()),
  keepWords: (text: string) => text,
}));

function open(syncMeta: Partial<PersonalSummaryResponse['syncMeta']> = {}) {
  const summary = makeRegistrySummary();
  render(
    <RegistryHeader
      summary={{ ...summary, syncMeta: { ...summary.syncMeta, ...syncMeta } }}
      isError={false}
      onRetry={vi.fn()}
      search=""
      onSearch={vi.fn()}
    />,
  );
}

describe('RegistryHeader', () => {
  it('gives one finding, the size of the registry and the date of the details', () => {
    open({ lastListSyncAt: '24/12/2569 03:10:00' });
    expect(screen.getByRole('heading')).toHaveTextContent(
      'ผู้ที่ติดบ้านหรือติดเตียง 60 จาก 100 คน มีหมอครบ 3 คนแล้ว',
    );
    expect(
      screen.getByText('ประชากรในทะเบียน 5,000 คน ข้อมูลวันที่ 24 ธ.ค. 2569 เวลา 17.36 น.'),
    ).toBeInTheDocument();
    expect(screen.queryByText(/ดึงรายละเอียดแล้ว/)).not.toBeInTheDocument();
  });

  it('gives the day of the list when it is another one, and how many details are there', () => {
    open({ detailSyncedCount: 2500 });
    expect(screen.getByText(/17\.36 น\. \(รายชื่อวันที่ 23 ธ\.ค\. 2569\)$/)).toBeInTheDocument();
    expect(
      screen.getByText('ดึงรายละเอียดแล้ว 2,500 จาก 5,000 คน (50.0%) ตัวเลขในหน้านี้นับเฉพาะคนกลุ่มนี้'),
    ).toBeInTheDocument();
  });
});
