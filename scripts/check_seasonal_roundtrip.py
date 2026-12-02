"""Explicit real-product API QA; does not run in fixture-only unit tests."""
import argparse
import json
import time
from pathlib import Path
import numpy as np
import pandas as pd
from fastapi import FastAPI
from fastapi.testclient import TestClient
from seasonal_activity import seasonal_router


def main():
    p=argparse.ArgumentParser();p.add_argument('--root',type=Path,required=True);p.add_argument('--run',required=True);p.add_argument('--receipt',type=Path,required=True);a=p.parse_args()
    app=FastAPI();app.include_router(seasonal_router(a.root));client=TestClient(app)
    start=time.perf_counter(); response=client.get('/api/seasonal-activity/catalog');response.raise_for_status()
    catalog_seconds=time.perf_counter()-start
    catalog=next(r for r in response.json()['runs'] if r['run_id']==a.run)
    source=pd.read_parquet(a.root/a.run/'predictions.parquet')
    comparisons=0;api_rows=0;max_bytes=0
    fields=['expected_count','expected_rate','lower_rate','upper_rate','observed_count','seasonal_index',
            'positive_week_probability','conditional_positive_count','support_group_days']
    for origin in catalog['origins']:
        for model in catalog['models']:
            common=dict(run=a.run,model=model['id'],origin=origin['date'])
            expected=source[source.model_id.eq(model['id'])&source.forecast_origin.eq(pd.Timestamp(origin['date']))]
            for region in ['study',catalog['defaultRegion']]:
                result=client.get('/api/seasonal-activity/series',params={**common,'region':region});result.raise_for_status();max_bytes=max(max_bytes,len(result.content))
                rows=result.json()['rows'];subset=expected[expected.region.eq(region)].sort_values('valid_start')
                assert len(rows)==len(subset)
                for actual,(_,row) in zip(rows,subset.iterrows(),strict=True):
                    for field in fields:
                        assert actual[field]==row[field] if pd.notna(row[field]) else actual[field] is None,(field,actual[field],row[field])
                        comparisons+=1
                api_rows+=len(rows)
            for week in [origin['weeks'][0],origin['weeks'][-1]]:
                result=client.get('/api/seasonal-activity/map',params={**common,'week':week});result.raise_for_status();max_bytes=max(max_bytes,len(result.content))
                subset=expected[expected.scope.eq('regional')&expected.valid_start.eq(pd.Timestamp(week))].set_index('region')
                for row in result.json()['rows']:
                    assert row['value']==subset.loc[row['region'],'expected_rate'];comparisons+=1
                api_rows+=len(result.json()['rows'])
    receipt=dict(run=a.run,checked='2026-11-17',source_rows=len(source),api_rows_checked=api_rows,
                 exact_numeric_or_null_checks=comparisons,catalog_seconds=catalog_seconds,
                 elapsed_seconds=time.perf_counter()-start,max_selected_response_bytes=max_bytes,
                 manifest_sha256=catalog['manifestSha256'],predictions_sha256=catalog['predictionSha256'],status='passed')
    a.receipt.write_text(json.dumps(receipt,indent=2)+'\n');print(json.dumps(receipt,indent=2))

if __name__=='__main__':main()
