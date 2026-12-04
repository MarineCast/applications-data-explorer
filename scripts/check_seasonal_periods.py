"""Check calendar summaries against retained weekly forecasts; no data mutation."""
import argparse
import json
from pathlib import Path
import numpy as np
from seasonal_activity import SeasonalStore


def check(root, run):
    store = SeasonalStore(root)
    data = store.load(run)
    metadata = store.metadata(run)
    checked = 0
    for origin in data['catalog']['origins']:
        for model in data['catalog']['models']:
            for region in ['study', metadata['defaultRegion']]:
                weekly = store.series(run, model['id'], origin['date'], region)['rows']
                for grain, count in [('monthly', 12), ('yearly', 1)]:
                    rows = store.series(run, model['id'], origin['date'], region, granularity=grain, window='full')['rows']
                    assert len(rows) == count
                    assert sum(r['calendar_days'] for r in rows) == sum(r['calendar_days'] for r in weekly)
                    assert np.isclose(sum(r['expected_count'] for r in rows), sum(r['expected_count'] for r in weekly), rtol=1e-12)
                    if data.get('periods') is None:
                        assert all(r['lower_rate'] is None and r['upper_rate'] is None for r in rows)
                    else:
                        for r in rows:
                            saved=data['periods']
                            saved=saved[saved.model_id.eq(model['id'])&saved.forecast_origin.eq(origin['date'])&saved.region.eq(region)&saved.granularity.eq(grain)&saved.valid_start.eq(r['valid_start'])].iloc[0]
                            assert r['lower_rate']==saved.lower_rate and r['upper_rate']==saved.upper_rate
                            assert r['lower_rate']<=r['upper_rate']
                            assert np.isclose(r['upper_rate']*r['calendar_days'],r['upper_count'])
                    assert all(np.isclose(r['expected_rate'] * r['calendar_days'], r['expected_count']) for r in rows)
                    if grain == 'monthly' and data.get('periods') is None:
                        assert all(r['observed_count'] is None for r in rows)
                    checked += len(rows)
        for grain in ['monthly', 'yearly']:
            region = metadata['defaultRegion']
            series = store.series(run, 'A0', origin['date'], region, granularity=grain, window='full')['rows']
            maps = store.map(run, 'A0', origin['date'], series[-1]['valid_start'][:10], granularity=grain, window='full')
            cell = next(r for r in maps['rows'] if r['region'] == region)
            assert cell['value'] == series[-1]['expected_rate']
    return dict(status='passed',run=run,summary_rows_checked=checked,manifest_sha256=metadata['manifestSha256'])


if __name__ == '__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('--root',type=Path,required=True)
    parser.add_argument('--run',required=True)
    parser.add_argument('--receipt',type=Path,required=True)
    args=parser.parse_args()
    result=check(args.root,args.run)
    args.receipt.write_text(json.dumps(result,indent=2)+'\n')
    print(json.dumps(result))
