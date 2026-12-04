import type { Origin } from '../data/seasonal';
import SeasonalSelectionPicker from './SeasonalSelectionPicker';

interface Props {
  origins: Origin[];
  selected: Origin[];
  replayYears?:string[];
  onChange: (dates: string[]) => void;
}

export default function SeasonalYearPicker({ origins, selected, onChange, replayYears=[] }: Props) {
  const dates = selected.map(origin=>origin.date);
  const summary = dates.length === origins.length && dates.length > 1 ? 'All years' : dates.map(date=>date.slice(0,4)).join(', ');
  const options = origins.map(({date,kind})=>{
    const backtest = kind === 'retrospective_backtest';
    const year = date.slice(0,4);
    const typeLabel = backtest ? 'Backtest' : replayYears.includes(date) ? 'Catalog projection · replay scores available' : 'Unscored projection';
    return {id:date,name:`${year} ${typeLabel}`,content:<>
      <span className="seasonal-year-number">{year}</span>
      <small data-backtest={backtest}>{typeLabel}</small>
    </>};
  });
  return <SeasonalSelectionPicker options={options} selected={dates} summary={summary}
    labelId="seasonal-forecast-year" groupLabel="Forecast years" selectAllLabel="Select all years" onChange={onChange}/>;
}
