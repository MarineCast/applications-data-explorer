import { fireEvent, render, screen, within } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import ForecastActuals from './ForecastActuals';

it('plots only comparable target weeks and preserves a recorded zero',()=>{
  const weeks=['2025-01-01','2025-01-08','2025-01-15'];
  const history=weeks.flatMap((date,i)=>['January Prophet · existing five-year fit','Rolling Prophet'].map((model,j)=>({
    year:2025,model,lead:1,target_start:date,target_end:i===1&&j===1?'2025-01-13':date.slice(0,8)+String(7*(i+1)).padStart(2,'0'),
    expected_count:j?5:1,observed_count:i===0?0:8,
  })));
  const props={year:2025,setYear:vi.fn(),lead:1,setLead:vi.fn(),rollingModel:'Rolling Prophet',setRollingModel:vi.fn(),onPerformance:vi.fn(),
    data:{history,scores:[],current:[],issue:'2026-11-20',archive_through:'2026-11-06',training_start:'2009-01-01'}};
  const {rerender}=render(<ForecastActuals {...props} diagnostic={false}/>);
  const plot=screen.getByRole('img',{name:'Weekly report-group-days'});
  expect(plot.querySelectorAll('polyline')).toHaveLength(0);
  fireEvent.click(screen.getByText('Show weekly values'));
  const rows=within(screen.getByRole('table')).getAllByRole('row');
  expect(rows).toHaveLength(3);
  expect(within(rows[1]).getAllByRole('cell').map(c=>c.textContent)).toEqual(['0','1.0','5.0']);
  rerender(<ForecastActuals {...props} diagnostic/>);
  fireEvent.keyDown(screen.getByRole('img',{name:'Forecast minus actual'}),{key:'End'});
  expect(screen.getByRole('tooltip')).toHaveTextContent('January forecast-7');
  expect(screen.getByRole('tooltip')).toHaveTextContent('Rolling forecast-3');
});
