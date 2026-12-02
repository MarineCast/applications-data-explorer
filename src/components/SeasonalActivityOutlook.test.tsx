import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import type { ForecastRow, SeasonalModel } from '../data/seasonal';
import SeasonalActivityOutlook from './SeasonalActivityOutlook';

it('reads probability, positive counts and ranges from the chosen model and period', () => {
  const row: ForecastRow = {model_id:'A5', region:'study', valid_start:'2025-01-01', valid_end:'2025-01-08',
    calendar_days:7, expected_count:3, expected_rate:3/7, lower_rate:0, upper_rate:1, observed_count:0,
    conditional_positive_count:6, positive_week_probability:.5, seasonal_index:null, support_group_days:null,
    history_years:5, support_status:'available', coverage_status:'available'};
  const rows = [row, {...row, model_id:'rolling-mean', conditional_positive_count:null, positive_week_probability:null,
    lower_rate:null, upper_rate:null}, {...row, valid_start:'2025-01-08', valid_end:'2025-01-15'}];
  const models: SeasonalModel[] = ['rolling-mean','A5'].map(id => ({id, name:id, metrics:['expected_rate']}));
  const onDate = vi.fn();
  render(<SeasonalActivityOutlook rows={rows} models={models} date="2025-01-01" onDate={onDate}
    granularity="weekly" channel="Southern Resident" lead={4}/>);
  expect(screen.getByText('50%')).toBeVisible();
  expect(screen.getByText('0–7')).toBeVisible();
  expect(screen.getByText('0')).toBeVisible();
  fireEvent.change(screen.getByLabelText('Forecast model'), {target:{value:'rolling-mean'}});
  expect(screen.getAllByText('Unavailable')).toHaveLength(3);
  expect(screen.getByText(/Rolling forecast · Week 4/)).toBeVisible();
  fireEvent.change(screen.getByLabelText('Period starting'), {target:{value:'2025-01-08'}});
  expect(onDate).toHaveBeenCalledWith('2025-01-08');
});

it('defaults to the SRKW replay and labels the independent longer-lead count', () => {
  const id = 'srkw-weekly-outlook';
  const model: SeasonalModel = {id,name:'Southern Resident weekly outlook',metrics:['expected_rate']};
  const row: ForecastRow = {model_id:id,region:'study',valid_start:'2025-02-05',valid_end:'2025-02-12',
    calendar_days:7,expected_count:12,expected_rate:12/7,lower_rate:null,upper_rate:null,observed_count:8,
    positive_week_probability:.75,conditional_positive_count:6,seasonal_index:null,support_group_days:null,
    history_years:null,support_status:'unavailable',coverage_status:'unavailable'};
  const props = {models:[{...model,id:'A5'},model],rows:[{...row,model_id:'A5'},row],granularity:'weekly' as const,
    channel:'Southern Resident',date:'2025-02-05',onDate:vi.fn(),onLead:vi.fn()};
  const {rerender} = render(<SeasonalActivityOutlook {...props} lead={1}/>);
  expect(screen.getByLabelText('Forecast model')).toHaveValue(id);
  expect(screen.getAllByText('Full rolling two-part')).toHaveLength(3);
  for (const lead of [2,4]) {
    rerender(<SeasonalActivityOutlook {...props} lead={lead}/>);
    expect(screen.getByText('January A5').parentElement).toHaveTextContent('75%');
    expect(screen.getByText('Seasonal adjustment').parentElement).toHaveTextContent('12');
    expect(screen.getByText('Rolling two-part').parentElement).toHaveTextContent('6');
  }
});

it('compares two expected counts for the same all-orca week with shared rolling estimates', () => {
  const ids = ['all-orcas-weekly-outlook', 'all-orcas-seasonal-adjustment'];
  const models: SeasonalModel[] = ids.map(id => ({id, name:id, metrics:['expected_rate']}));
  const rows: ForecastRow[] = ids.map((id, i) => ({
    model_id:id, region:'study', valid_start:'2025-02-05', valid_end:'2025-02-12', calendar_days:7,
    expected_count:i ? 54 : 58, expected_rate:(i ? 54 : 58)/7, observed_count:78,
    positive_week_probability:.987, conditional_positive_count:42.7, lower_rate:null, upper_rate:null,
    seasonal_index:null, support_group_days:null, history_years:null, support_status:'unavailable', coverage_status:'unavailable',
  }));
  const props = {models, rows, granularity:'weekly' as const, channel:'All orcas', date:'2025-02-05', onDate:vi.fn()};
  const {rerender} = render(<SeasonalActivityOutlook {...props} models={models.slice(0,1)} lead={1}/>);
  expect(screen.getByText('Split recent counts')).toBeVisible();
  expect(screen.queryByText('Seasonal adjustment')).toBeNull();
  for (const lead of [2,4]) {
    rerender(<SeasonalActivityOutlook {...props} lead={lead}/>);
    expect(screen.getByText('Recent counts').parentElement).toHaveTextContent('58');
    expect(screen.getByText('Seasonal adjustment').parentElement).toHaveTextContent('54');
    expect(screen.getAllByText('Rolling two-part')).toHaveLength(2);
    expect(screen.getByText('98.7%')).toBeVisible();
  }
});
