import { seasonalReferenceId, weightedModelId, wholeAreaOutlookId, type EvaluationScope, type Granularity, type IntervalCoverage } from '../data/seasonal';

export interface BandCoverage {
  scope: EvaluationScope;
  rows?: IntervalCoverage[];
  weightedRows?: IntervalCoverage[];
  loading: boolean;
  weightedLoading: boolean;
  outlook?: { hits: number; cases: number };
}

const percent = new Intl.NumberFormat(undefined, { style: 'percent', maximumFractionDigits: 1 });
const count = new Intl.NumberFormat();
const fraction = (hits: number, cases: number) =>
  `${percent.format(hits / cases)} (${count.format(hits)}/${count.format(cases)})`;
const units = {
  study: { weekly: 'weeks', monthly: 'months', yearly: 'years' },
  regional: { weekly: 'cell-weeks', monthly: 'cell-months', yearly: 'cell-years' },
};

export default function SeasonalBandCoverage({ coverage, granularity, models }: {
  coverage: BandCoverage;
  granularity: Granularity;
  models: { id: string; label: string }[];
}) {
  const { scope } = coverage;
  const showPositive = scope === 'regional' && granularity === 'weekly';
  const caseLabel = units[scope][granularity];
  const items = models.map(model => {
    if (model.id===wholeAreaOutlookId && coverage.outlook) {
      const {hits,cases} = coverage.outlook;
      return {...model, years:'2020–2025', all:fraction(hits,cases), positive:'Unavailable'};
    }
    const isWeighted = model.id === weightedModelId;
    const rows = (isWeighted ? coverage.weightedRows : coverage.rows)?.filter(row =>
      row.model_id === model.id && row.scope === scope && row.granularity === granularity) ?? [];
    const total = rows.reduce((sum, row) => ({
      cases: sum.cases + row.interval_cases,
      hits: sum.hits + row.interval_hits,
      positiveCases: sum.positiveCases + row.positive_cases,
      positiveHits: sum.positiveHits + row.positive_hits,
    }), { cases: 0, hits: 0, positiveCases: 0, positiveHits: 0 });
    const loading = isWeighted ? coverage.weightedLoading : coverage.loading;
    return {
      ...model,
      years: rows.map(row => row.forecast_origin.slice(0, 4)).sort().join(', '),
      all: total.cases ? fraction(total.hits, total.cases) : loading ? 'Loading…' : 'Unavailable',
      positive: total.positiveCases ? fraction(total.positiveHits, total.positiveCases)
        : total.cases ? 'None recorded' : loading ? 'Loading…' : 'Unavailable',
    };
  });
  const reference = scope === 'study' ? items.find(item => item.id === seasonalReferenceId) : undefined;
  const headline = reference ?? items[0];
  if (!headline) return null;
  const shortLabel = reference ? 'Recent-year A3 reference'
    : headline.id === weightedModelId || headline.id === wholeAreaOutlookId ? headline.label : headline.id;

  return <details className="seasonal-band-coverage">
    <summary>
      <span className="seasonal-coverage-title">90% model-based ranges</span>
      {' · '}{scope === 'study' ? 'Study-wide' : 'Grid'} backtest coverage
      {headline.years && <span> ({headline.years})</span>}
      {' · '}<span>{shortLabel} {showPositive && 'all '}{headline.all}</span>
      {showPositive && <span>{' · '}With reports {headline.positive}</span>}
    </summary>
    <div className="seasonal-coverage-content">
      <p>Observed coverage counts archived {caseLabel} within the range. These conditional ranges can miss more often than the nominal 90% suggests.</p>
      {showPositive&&<p>The grid summary pools all cells. “With reports” includes cell-weeks with at least one recorded report-group-day.</p>}
      {items.length > 1 && <div className="seasonal-coverage-table">
        <table aria-label={`${scope === 'study' ? 'Study-wide' : 'Grid'} observed backtest coverage`}>
          <thead><tr>
            <th scope="col">Model</th><th scope="col">Backtest years</th><th scope="col">All {caseLabel}</th>
            {showPositive&&<th scope="col">Cell-weeks with reports</th>}
          </tr></thead>
          <tbody>{items.map(item=><tr key={item.id}>
            <th scope="row">{item.label}{item === reference && <small className="seasonal-reference-label">Study-wide reference</small>}</th>
            <td>{item.years || '—'}</td><td>{item.all}</td>{showPositive&&<td>{item.positive}</td>}
          </tr>)}</tbody>
        </table>
      </div>}
    </div>
  </details>;
}
