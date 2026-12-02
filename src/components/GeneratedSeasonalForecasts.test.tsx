import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import GeneratedSeasonalForecasts from './GeneratedSeasonalForecasts';

afterEach(() => vi.unstubAllGlobals());

it('loads on demand and can show an SRKW warning using only a generated bundle', async () => {
  const load = vi.fn(async (path: string) => {
    const url = new URL(path, 'http://localhost');
    let data;
    if (url.pathname.endsWith('/series')) data = { region: 'study', regions: ['study'], rows: [{
      valid_start: '2027-10-01', valid_end: '2027-10-08', data_through: '2027-09-09',
      onset_warning: false, warning_probability: .1, calendar_fallback: true,
    }] };
    else if (url.pathname.endsWith('/models')) data = { models: url.searchParams.get('channel') === 'known_srkw' ?
      [{ family: 'surge', model_id: 'environmental', granularity: 'weekly', scope: 'study' }] : [] };
    else data = { runs: [{ id: 'autumn', issue: '2027-09-17', through: '2027-09-16', year: 2028 }] };
    return { ok: true, json: async () => data };
  });
  vi.stubGlobal('fetch', load);
  render(<GeneratedSeasonalForecasts channel="all_reports" retry={0}/>);
  expect(load).not.toHaveBeenCalled();
  const user = userEvent.setup();
  await user.click(screen.getByText('Generated forecasts'));
  await screen.findByText('This bundle has no forecasts for the selected group.');
  await user.selectOptions(screen.getByLabelText('Report group'), 'known_srkw');
  expect(await screen.findByRole('columnheader', { name: 'Surge start warning' })).toBeTruthy();
  expect(screen.getByText('No (10%) · calendar fallback')).toBeTruthy();
  expect(screen.queryByText('Expected report-group-days')).toBeNull();
});
