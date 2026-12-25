import { describe, expect, it } from 'vitest';
import {
  parseDashboardView,
  resolveDashboardView,
  serializeDashboardView,
  type DashboardViewContext,
} from './dashboard-view';

const DISTRICT: DashboardViewContext = {
  years: ['2570', '2569', '2568'],
  compareYears: ['2569', '2568'],
  defaultYear: '2570',
  tambons: ['บ้านกลาง', 'บ้านหนุน'],
  unitCodes: ['00588', '00589'],
  defaultTab: 'overview',
  canViewOverview: true,
};

/** What a recipient ends up with: the cleaned query string and whether to show the notice. */
function open(search: string, context: Partial<DashboardViewContext> = {}) {
  const { view, hasRejectedFilters } = resolveDashboardView(
    parseDashboardView(new URLSearchParams(search)),
    { ...DISTRICT, ...context },
  );
  return {
    search: decodeURIComponent(serializeDashboardView(view).toString()),
    hasRejectedFilters,
  };
}

describe('dashboard View Link (ADR-0014)', () => {
  it.each([
    '',
    'year=2569&tab=elderly&units=00588',
    'year=2570&tambons=บ้านกลาง,บ้านหนุน&units=00588,00589&compare=2569',
    'tab=carb&tambons=บ้านหนุน',
    'tab=elderly&units=00588&section=results&focus=00588',
    'tab=elderly&section=list&group=threeOrMore',
    'tab=elderly&section=list&sheets=volunteers',
    'tab=elderly&section=list&sheets=volunteers&state=notStarted',
    'tab=elderly&section=list&group=waiting&only=riskLastYear,aged80',
    'tab=elderly&units=00588&section=list&group=screened&dimension=4',
  ])('round-trips %j unchanged', (search) => {
    expect(open(search)).toEqual({ search, hasRejectedFilters: false });
  });

  it('omits the default tab but keeps a chosen year that equals the default year', () => {
    expect(open('year=2570&tab=overview').search).toBe('year=2570');
    expect(open('tab=ncds', { defaultTab: 'ncds', canViewOverview: false }).search).toBe('');
  });

  it('treats empty parameters as absent and collapses blanks and duplicates without a notice', () => {
    expect(open('year=&tab=&tambons=,&units=&compare=')).toEqual({
      search: '',
      hasRejectedFilters: false,
    });
    expect(open('units=00588, 00588,,00589&units=00589')).toEqual({
      search: 'units=00588,00589',
      hasRejectedFilters: false,
    });
  });

  it('drops parameters outside the contract, including free text', () => {
    expect(open('year=2569&search=นางทดสอบ&fbclid=abc')).toEqual({
      search: 'year=2569',
      hasRejectedFilters: false,
    });
  });

  it.each(['year=1999', 'year=25x9', 'year=2567', 'tambons=ต่างอำเภอ', 'units=99999'])(
    'rejects %j with a notice',
    (search) => {
      expect(open(search)).toEqual({ search: '', hasRejectedFilters: true });
    },
  );

  it('keeps the valid part of a mixed list', () => {
    expect(open('units=99999,00589&tambons=บ้านกลาง,ต่างอำเภอ')).toEqual({
      search: 'tambons=บ้านกลาง&units=00589',
      hasRejectedFilters: true,
    });
  });

  it.each([
    'tab=secret',
    'compare=abcd',
    'compare=2567',
    'compare=2570',
    'year=2569&compare=2569',
    'tab=ncds&compare=2569',
  ])('falls back silently for tab/compare in %j', (search) => {
    const result = open(search);
    expect(result.hasRejectedFilters).toBe(false);
    expect(result.search).not.toMatch(/compare|secret/);
  });

  it('falls back silently when the recipient has no overview tab', () => {
    expect(
      open('tab=overview&compare=2569', { defaultTab: 'ncds', canViewOverview: false }),
    ).toEqual({ search: '', hasRejectedFilters: false });
  });

  it('caps lists at 50 tambons and 25 units, reporting the overflow', () => {
    const codes = Array.from({ length: 26 }, (_, i) => `u${i + 1}`);
    const names = Array.from({ length: 51 }, (_, i) => `t${i + 1}`);
    const context = { unitCodes: codes, tambons: names };

    expect(open(`units=${codes.slice(0, 25).join(',')}`, context).hasRejectedFilters).toBe(false);
    expect(open(`units=${codes.join(',')}`, context)).toEqual({
      search: `units=${codes.slice(0, 25).join(',')}`,
      hasRejectedFilters: true,
    });
    expect(open(`tambons=${names.join(',')}`, context)).toEqual({
      search: `tambons=${names.slice(0, 50).join(',')}`,
      hasRejectedFilters: true,
    });
  });

  it('keeps well-formed values it cannot check yet, but never a malformed year', () => {
    const unknown = { years: null, compareYears: null, tambons: null, unitCodes: null };
    expect(open('year=2569&units=99999&compare=2568', unknown)).toEqual({
      search: 'year=2569&units=99999&compare=2568',
      hasRejectedFilters: false,
    });
    expect(open('year=1999', unknown)).toEqual({ search: '', hasRejectedFilters: true });
  });

  it('keeps the view inside the elderly tab only where it applies (#104)', () => {
    const elderly = 'section=list&focus=00588&group=waiting';
    expect(open(`tab=carb&${elderly}`)).toEqual({ search: 'tab=carb', hasRejectedFilters: false });
    // A group belongs to the list of people, not to the charts or the work sheets
    expect(open('tab=elderly&group=waiting').search).toBe('tab=elderly');
    expect(open('tab=elderly&section=list&group=waiting&sheets=villages').search).toBe(
      'tab=elderly&section=list&sheets=villages',
    );
    expect(open('tab=elderly&section=people&group=risk&sheets=x')).toEqual({
      search: 'tab=elderly',
      hasRejectedFilters: false,
    });
  });

  it('keeps the filters of a list only on that list (#105)', () => {
    const list = 'tab=elderly&section=list';
    expect(open(`${list}&only=homebound`).search).toBe(`${list}&only=homebound`);
    expect(open(`${list}&group=screened&only=homebound`).search).toBe(`${list}&group=screened`);
    expect(open(`${list}&sheets=volunteers&only=homebound`).search).toBe(
      `${list}&sheets=volunteers`,
    );
    expect(open(`${list}&sheets=villages&state=notStarted`).search).toBe(`${list}&sheets=villages`);
    // Unknown values are ignored, and so is a state that no อสม. on the sheets can have
    expect(open(`${list}&only=x,aged80&state=finished`)).toEqual({
      search: `${list}&only=aged80`,
      hasRejectedFilters: false,
    });
  });

  it('keeps a dimension only on the list of everyone screened (#106)', () => {
    const list = 'tab=elderly&section=list';
    expect(open(`${list}&dimension=4`).search).toBe(list);
    expect(open(`${list}&group=normal&dimension=4`).search).toBe(`${list}&group=normal`);
    expect(open('tab=elderly&section=results&dimension=4').search).toBe(
      'tab=elderly&section=results',
    );
    for (const value of ['0', '10', '04', 'x']) {
      expect(open(`${list}&group=screened&dimension=${value}`)).toEqual({
        search: `${list}&group=screened`,
        hasRejectedFilters: false,
      });
    }
  });

  it('says so when the linked unit card belongs to a unit outside the scope', () => {
    expect(open('tab=elderly&focus=99999')).toEqual({
      search: 'tab=elderly',
      hasRejectedFilters: true,
    });
    expect(open('tab=elderly&focus=99999', { unitCodes: null }).search).toBe(
      'tab=elderly&focus=99999',
    );
  });
});
