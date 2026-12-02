import { fireEvent, render, screen, within } from '@testing-library/react';
import { expect, it } from 'vitest';
import RollingForecasts from './RollingForecasts';

it('ranks by the selected error and plots checked models against the archive on target dates',()=>{
  const forecast={model:'Recent mean', lead:1, target_start:'2026-01-01', target_end:'2026-01-07', expected_count:4};
  const score={model:forecast.model, lead:1, year:2026, cases:1, mae:1, rmse:3, bias:-1};
  const data={issue:'2026-02-01',archive_through:'2026-01-30',training_start:'2009-01-01',
    current:[{...forecast,target_start:'2026-02-01',target_end:'2026-02-07'}],
    history:[{...forecast,year:2026,observed_count:5},{...forecast,year:2026,model:'Prophet',observed_count:5}],
    scores:[score,{...score,model:'Prophet',mae:2,rmse:2,bias:0}]};
  const {rerender}=render(<RollingForecasts data={data} mode="compare" onOpen={()=>{}}/>);
  const ranking=within(screen.getByRole('table',{name:'Walk-forward count errors'}));
  expect(ranking.getAllByRole('checkbox')[0]).toHaveAccessibleName('Recent mean');
  fireEvent.change(screen.getByLabelText('Sort forecasts'),{target:{value:'rmse'}});
  expect(ranking.getAllByRole('checkbox')[0]).toHaveAccessibleName('Prophet');
  fireEvent.click(screen.getByText('Deselect all'));
  expect(screen.queryByRole('img',{name:'Rolling forecast timeline'})).toBeNull();
  fireEvent.click(ranking.getByLabelText('Recent mean'));
  rerender(<RollingForecasts data={data} mode="latest" onOpen={()=>{}}/>);
  const plot=screen.getByRole('img',{name:'Rolling forecast timeline'});
  expect(plot.querySelectorAll('circle')).toHaveLength(1);
  fireEvent.keyDown(plot,{key:'End'});
  expect(screen.getByRole('tooltip')).toHaveTextContent('Week of 2026-02-01');
  expect(screen.getByRole('tooltip')).not.toHaveTextContent('Observed archive');
});
