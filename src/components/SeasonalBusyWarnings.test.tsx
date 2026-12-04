import {fireEvent, render, screen} from '@testing-library/react';
import {expect,it,vi} from 'vitest';
import SeasonalBusyWarnings, {type WarningWeek} from './SeasonalBusyWarnings';

it('keeps pending decisions out of matched results and distinguishes both kinds of error',()=>{
  const week:WarningWeek={source:'issued',issue:'2026-01-01',lead:2,start:'2026-01-08',end:'2026-01-14',
    candidate:true,reference:false,actual:56};
  const onSelect=vi.fn();
  render(<SeasonalBusyWarnings weeks={[week,{...week,issue:'2026-01-08',start:'2026-01-15',end:'2026-01-21',actual:0},
    {...week,issue:'2026-01-15',start:'2026-01-22',end:'2026-01-28',actual:null,reference:null}]}
    years={['2026-01-01']} lead={2} setLead={vi.fn()} selected="" onSelect={onSelect} showYear={vi.fn()} retry={vi.fn()}/>);
  expect(screen.getByText('Matched results · 2 completed weeks')).toBeVisible();
  for(const name of [/01-08 · Missed busy week/,/01-15 · False alarm/,/01-15 · Correct quiet week/,/01-22 · Warning · pending/,/01-22 · Unavailable/])
    expect(screen.getByRole('button',{name})).toBeVisible();
  fireEvent.click(screen.getByRole('button',{name:/01-08 · Caught busy week/}));
  expect(onSelect).toHaveBeenCalledWith('2026-01-08');
});
