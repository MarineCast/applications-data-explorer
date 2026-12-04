import { afterEach, expect, it, vi } from 'vitest';
import { fetchSeasonalSeries, observedSeasonalIndices, query } from './seasonal';

afterEach(() => vi.unstubAllGlobals());

it('uses actual calendar days for the observed index and requires a complete positive annual baseline', () => {
  const first = {valid_start:'2024-01-01T00:00:00', valid_end:'2024-12-30T00:00:00', calendar_days:364, observed_count:728};
  const last = {valid_start:'2024-12-30T00:00:00', valid_end:'2025-01-01T00:00:00', calendar_days:2, observed_count:8};
  const zero = {valid_start:'2025-01-01', valid_end:'2026-01-01', calendar_days:365, observed_count:0};
  const partial = {valid_start:'2026-01-01', valid_end:'2027-01-01', calendar_days:365, observed_count:null,
    archive_valid_end:'2026-11-07', archive_calendar_days:310, archive_observed_count:620};
  const annual = {valid_start:'2027-01-01', valid_end:'2028-01-01', calendar_days:365, observed_count:365};
  const result = observedSeasonalIndices([first,last,zero,partial,annual]);
  expect([...result.keys()]).toEqual([first.valid_start,last.valid_start,annual.valid_start]);
  expect(result.get(first.valid_start)).toBeCloseTo(2/(736/366));
  expect(result.get(last.valid_start)).toBeCloseTo(4/(736/366));
  expect(result.get(annual.valid_start)).toBe(1);
  expect(observedSeasonalIndices([first,{...last,observed_count:null}]).size).toBe(0);
  expect(observedSeasonalIndices([first,{...last,observed_count:0}]).get(last.valid_start)).toBe(0);
});

const base = {
  run: 'saved',
  model: 'A0',
  compare: 'A5',
  origin: '2024-01-01,2025-01-01,2027-01-01',
  region: 'study',
};

function mockSingleOriginApi() {
  const fetch = vi.fn(async (path: string) => {
    const origin = new URL(path, 'http://localhost').searchParams.get('origin') ?? '';
    if (origin.includes(',')) {
      return { ok: false, status: 404, json: async () => ({ detail: "'Unknown model or origin'" }) };
    }
    return { ok: true, json: async () => ({ rows: [{ model_id: 'A0', valid_start: origin }] }) };
  });
  vi.stubGlobal('fetch', fetch);
  return fetch;
}

it('retries an older API one forecast year at a time and combines its weekly rows', async () => {
  const fetch = mockSingleOriginApi();
  const signal = new AbortController().signal;
  const result = await fetchSeasonalSeries(`series?${query(base)}`, signal);

  expect(result.rows.map(row => row.valid_start)).toEqual(base.origin.split(','));
  expect(fetch).toHaveBeenCalledTimes(4);
  for (const [path] of fetch.mock.calls.slice(1)) {
    const params = new URL(path, 'http://localhost').searchParams;
    expect(params.get('compare')).toBe('A5');
    expect(params.get('region')).toBe('study');
  }
});

it('rejects weekly rows when an older API ignores the requested period granularity', async () => {
  mockSingleOriginApi();
  await expect(fetchSeasonalSeries(`series?${query({...base, granularity: 'yearly'})}`, new AbortController().signal))
    .rejects.toThrow('Restart the local Explorer API to load this forecast granularity.');
});
