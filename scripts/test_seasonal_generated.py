from hashlib import sha256
import json
from pathlib import Path
import tempfile
import unittest

from fastapi import FastAPI
from fastapi.testclient import TestClient
import pandas as pd
from seasonal_activity import seasonal_router


class GeneratedForecastTests(unittest.TestCase):
    def setUp(self):
        store = tempfile.TemporaryDirectory()
        self.addCleanup(store.cleanup)
        self.root = Path(store.name)
        self.folder = self.root / 'app-forecasts' / 'november'
        self.folder.mkdir(parents=True)
        rows = pd.DataFrame({'region': ['cell-a', 'cell-b'], 'expected_count': [0., None]})
        rows = rows.assign(model_id='A3', scope='regional', channel='known_srkw', family='calendar',
                           granularity='weekly', valid_start=pd.Timestamp('2027-01-01'),
                           valid_end=pd.Timestamp('2027-01-08'), data_through=pd.Timestamp('2025-12-31'))
        rows.to_parquet(self.folder / 'forecasts.parquet', index=False)
        rows.iloc[:1][['model_id','scope','channel','family','granularity']].to_csv(self.folder / 'models.csv', index=False)
        hashes = {p.name: sha256(p.read_bytes()).hexdigest() for p in self.folder.iterdir()}
        (self.folder/'manifest.json').write_text(json.dumps(dict(schema='orcacast.app_seasonal_forecasts.v1',
            status='complete', generated_at_utc='2026-11-26T22:00:00Z', requested_issue='2026-11-27', year=2027,
            archive_observations={'through':'2026-11-24'},artifacts=hashes)))
        app = FastAPI()
        app.include_router(seasonal_router(self.root))
        self.client = TestClient(app)
        self.prefix = '/api/seasonal-activity/generated'
        self.query = dict(run='november', channel='known_srkw', family='calendar', model='A3',
                          scope='regional', grain='weekly')

    def test_queries_preserve_native_support_and_missing_values(self):
        (self.folder.parent/'unfinished').mkdir()
        catalog = self.client.get(self.prefix).json()
        self.assertEqual([r['id'] for r in catalog['runs']], ['november'])
        self.assertEqual(catalog['unavailable'], ['unfinished'])
        series = self.client.get(self.prefix+'/series', params=self.query).json()
        self.assertEqual(series['regions'], ['cell-a','cell-b'])
        self.assertEqual(series['rows'][0]['expected_count'], 0)
        self.assertEqual(series['rows'][0]['valid_end'], '2027-01-08')
        alternate = self.client.get(self.prefix+'/series', params=dict(self.query, region='cell-b')).json()
        self.assertIsNone(alternate['rows'][0]['expected_count'])
        missing = self.client.get(self.prefix+'/series', params=dict(self.query, region='cell-c'))
        self.assertEqual(missing.status_code, 404)

    def test_rejects_unsealed_data_and_foreign_paths(self):
        params = dict(run='november',channel='known_srkw')
        url = self.prefix+'/models'
        self.assertEqual(len(self.client.get(url,params=params).json()['models']), 1)
        (self.folder/'models.csv').write_text('changed')
        self.assertEqual(self.client.get(url,params=params).status_code, 503)
        self.assertEqual(self.client.get(url,params=dict(params,run='../x')).status_code, 404)
