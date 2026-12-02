import { useId } from 'react';
import { modelLabel, modelLineStyle, numberText, type PeakEvaluation, type SeasonalModel } from '../data/seasonal';

const days = new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 });
const percent = new Intl.NumberFormat(undefined, { style: 'percent', maximumFractionDigits: 1 });
const signedPercent = new Intl.NumberFormat(undefined, { style: 'percent', maximumFractionDigits: 1, signDisplay: 'exceptZero' });
const dateLabel = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });

function meanAbsolute(values: (number | null | undefined)[]) {
  const measured = values.filter((value): value is number => value != null);
  return measured.length === values.length && measured.length > 0
    ? measured.reduce((sum, value) => sum + Math.abs(value), 0) / measured.length : null;
}

function Peak({ date, rate }: { date: string | null; rate: number }) {
  return <>{date ? dateLabel.format(new Date(`${date}T00:00:00Z`)) : 'No distinct peak'}
    <small>{numberText(rate)} group-days/day</small></>;
}

export default function SeasonalPeakDiagnostics({ rows, models, origins }: {
  rows?: PeakEvaluation[]; models: SeasonalModel[]; origins: string[];
}) {
  const heading = useId();
  const byModel = models.map(model => ({
    model,
    years: origins.map(origin=>rows?.find(row=>row.model_id===model.id && row.forecast_origin.slice(0,10)===origin)),
  })).filter(({years})=>years.some(Boolean));
  const overall = origins.length > 1;
  const singlePeak = !overall && byModel.length===1 ? byModel[0].years[0] : undefined;

  return <section className="seasonal-peak-diagnostics" aria-labelledby={heading}>
    <h3 id={heading}>Seasonal peak errors</h3>
    {rows === undefined ? <p>Restart the local Explorer API to load seasonal peak diagnostics.</p>
      : byModel.length === 0 ? <p>Seasonal peak comparisons need a complete calendar-year backtest.</p>
      : <>
        {singlePeak?.timing_error_days!=null&&<p className="seasonal-peak-result"><strong>{days.format(singlePeak.timing_error_days)} {singlePeak.timing_error_days===1?'day':'days'}</strong> between the archived and forecast peaks.</p>}
        {!overall&&<figure className="seasonal-peak-calendar"><figcaption>Peak date within the calendar year</figcaption>
          {[{label:'Observed',date:byModel[0].years[0]?.observed_peak_date,color:'var(--sf-ink)'},
            ...byModel.map(({model,years},index)=>({label:byModel.length===1?'Forecast':modelLabel(model),
              date:years[0]?.forecast_peak_date,color:modelLineStyle(model.id,index).color}))].map(({label,date,color})=>{
            if(!date)return null;
            const year=Number(date.slice(0,4)), start=Date.UTC(year,0,1);
            const position=(Date.parse(date)-start)/(Date.UTC(year+1,0,1)-start)*100;
            return <div key={label}><span>{label}</span><i><b style={{left:`${position}%`,background:color}}/></i><time>{date}</time></div>;
          })}</figure>}
        <details><summary>How peak errors are measured</summary><p>Peaks use circular Gaussian smoothing with a 28-day standard deviation. Timing uses the shorter distance around the calendar year.
          {overall ? ' Each year contributes equally to the mean absolute errors.' : ' Negative size error means the forecast peak was lower than the archive peak.'}
        </p></details>
        <div className="seasonal-evaluation-scroll" role="region" aria-label="Peak error comparisons" tabIndex={0}>
          <table aria-labelledby={heading}>
            <thead><tr>
              <th scope="col">Model</th>
              {!overall&&<><th scope="col">Archived peak</th><th scope="col">Forecast peak</th></>}
              <th scope="col">{overall ? 'Mean timing error' : 'Peak timing error'}</th>
              <th scope="col">{overall ? 'Mean absolute size error' : 'Peak size error'}</th>
            </tr></thead>
            <tbody>{byModel.map(({model, years})=>{
              const year = years[0];
              const timing = overall ? meanAbsolute(years.map(row=>row?.timing_error_days)) : year?.timing_error_days;
              const size = overall ? meanAbsolute(years.map(row=>row?.size_error_pct)) : year?.size_error_pct;
              return <tr key={model.id}>
                <th scope="row">{modelLabel(model)}</th>
                {!overall&&year&&<>
                  <td><Peak date={year.observed_peak_date} rate={year.observed_peak_rate}/></td>
                  <td><Peak date={year.forecast_peak_date} rate={year.forecast_peak_rate}/></td>
                </>}
                <td>{timing == null ? 'Unavailable' : `${days.format(timing)} ${timing===1?'day':'days'}`}</td>
                <td>{size == null ? 'Unavailable' : (overall ? percent : signedPercent).format(size/100)}</td>
              </tr>;
            })}</tbody>
          </table>
        </div>
      </>}
  </section>;
}
