import hashlib
import json
import os
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch
from data_api import create_app
from local_data import Sources
from fastapi.testclient import TestClient
import pyarrow as pa
import pyarrow.parquet as pq
from imputation import ImputationStore, source_digest


class ImputationTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.root = Path(self.tmp.name)
        self.store = ImputationStore(self.root / 'data', self.root / 'models')
        self.path = self.root / 'models/hourly-context/run-20261107/unknown-weights.parquet'
        self.path.parent.mkdir(parents=True)

    def tearDown(self):
        source_digest.cache_clear()
        self.tmp.cleanup()

    def write(self, **overrides):
        row = dict(event_id='a', ecotype_detail='UNKNOWN', hourly_layered__mean=.8, hourly_layered__p_transient=.2)
        row.update(overrides)
        pq.write_table(pa.Table.from_pylist([row]), self.path)

    def test_unknown_export_only_and_exact_weights(self):
        self.write()
        pq.write_table(pa.Table.from_pylist([{'wrong': 1}]), self.path.parent / 'evaluation-predictions.parquet')
        self.assertEqual(len(self.store.catalog()['models']), 1)
        result = self.store.weights('hourly-context:hourly_layered')
        self.assertEqual(result['rows'], [dict(event_id='a', srkw=.8, transient=.2)])
        self.assertEqual(len(result['sha256']), 64)
        self.assertEqual(result['outputBinding'], 'unrecorded')

    def test_output_receipt_accepts_recorded_paths_and_inventory_names(self):
        self.write()
        digest = hashlib.sha256(self.path.read_bytes()).hexdigest()
        standard = self.path.parent / 'manifest.json'
        for key, path in [('artifacts', self.path.name), ('retained_files', '/previous/models/hourly-context/run-20261107/' + self.path.name)]:
            standard.write_text(json.dumps({key: [dict(path=path, sha256=digest, bytes=self.path.stat().st_size)]}))
            result = self.store.weights('hourly-context:hourly_layered')
            self.assertEqual((result['outputBinding'], result['sightingsSnapshotMatches']), ('verified', False))
        standard.write_text(json.dumps({'status': 'legacy'}))
        self.assertEqual(self.store.weights('hourly-context:hourly_layered')['outputBinding'], 'unrecorded')

    def test_rebuilt_viewshed_uses_its_staging_manifest(self):
        path = self.root / 'models/rebuilt-viewshed/run-20261106-rebuilt/unknown-ecotype-weights.parquet'
        path.parent.mkdir(parents=True)
        pq.write_table(pa.Table.from_pylist([dict(event_id='a', ecotype_detail='UNKNOWN',
            P_SRKW_CONDITIONAL=.7, P_TRANSIENT_CONDITIONAL=.3)]), path)
        record = dict(path=str(path), sha256=hashlib.sha256(path.read_bytes()).hexdigest())
        (path.parent / 'staging-manifest.json').write_text(json.dumps({'artifacts': [record]}))
        self.assertEqual(self.store.weights('rebuilt-viewshed:baseline')['outputBinding'], 'verified')

    def test_unusable_recorded_outputs_return_503_even_when_input_matches(self):
        self.write()
        sightings = self.store.sightings
        sightings.parent.mkdir(parents=True)
        pq.write_table(pa.Table.from_pylist([{'event_id': 'a'}]), sightings)
        record = dict(path=str(self.path), sha256=hashlib.sha256(self.path.read_bytes()).hexdigest())
        receipt = dict(inputs=[dict(path=str(sightings), sha256=hashlib.sha256(sightings.read_bytes()).hexdigest())])
        manifest = self.path.parent / 'manifest.json'
        with patch.dict(os.environ, MARINECAST_IMPUTATION_ROOT=str(self.root / 'models')):
            client = self.enterContext(TestClient(create_app(Sources(self.root / 'data', self.root / 'public', self.root / 'study.json'))))
        url = '/api/imputation/weights?model=hourly-context:hourly_layered'
        manifest.write_text(json.dumps({**receipt, 'artifacts': [record]}))
        self.assertTrue(client.get(url).json()['sightingsSnapshotMatches'])
        for inventory in [[], {}, [record, record], [dict(record, bytes=0)], [dict(record, path='/elsewhere/other/run-20261107/' + self.path.name)]]:
            with self.subTest(inventory=inventory):
                manifest.write_text(json.dumps({**receipt, 'artifacts': inventory}))
                self.assertEqual(client.get(url).status_code, 503)
        manifest.write_text(json.dumps({**receipt, 'artifacts': [record]}))
        self.write(hourly_layered__mean=.5, hourly_layered__p_transient=.5)
        response = client.get(url)
        self.assertEqual(response.status_code, 503)
        self.assertIn('SHA-256', response.json()['detail'])

    def test_reject_known_labels_invalid_pairs_and_unregistered_paths(self):
        for change in [dict(ecotype_detail='SRKW'), dict(hourly_layered__mean=1.2), dict(hourly_layered__p_transient=.6)]:
            self.write(**change)
            with self.assertRaises(ValueError):
                self.store.weights('hourly-context:hourly_layered')
        with self.assertRaises(KeyError):
            self.store.weights('../../secret')

    def test_changed_source_and_missing_weights_remain_missing(self):
        self.write()
        before = self.store.weights('hourly-context:hourly_layered')
        self.write(hourly_layered__mean=None, hourly_layered__p_transient=None)
        after = self.store.weights('hourly-context:hourly_layered')
        self.assertNotEqual(before['sha256'], after['sha256'])
        self.assertIsNone(after['rows'][0]['srkw'])

    def test_observations_revalidate_and_only_decode_display_columns(self):
        sightings = self.store.sightings
        sightings.parent.mkdir(parents=True)
        row = dict(event_id='x', source='fixture', native_date=None, ecotype_detail='UNKNOWN',
                   latitude=0., longitude=None, unused='source-only')
        pq.write_table(pa.Table.from_pylist([row]), sightings)
        app = create_app(Sources(self.root / 'data', self.root / 'public', self.root / 'study.json'))
        client = self.enterContext(TestClient(app))
        with patch('imputation.pq.read_table', wraps=pq.read_table) as read:
            first = client.get('/api/imputation/observations')
            self.assertEqual(first.status_code, 200)
            self.assertEqual(first.headers['cache-control'], 'private, no-cache')
            self.assertEqual(read.call_args.kwargs['columns'], list(row)[:-1])
            self.assertEqual(first.json()['rows'], [{k: v for k, v in row.items() if k != 'unused'}])
            headers = {'If-None-Match': first.headers['etag']}
            cached = client.get('/api/imputation/observations', headers=headers)
            self.assertEqual((cached.status_code, cached.content), (304, b''))
            self.assertEqual(client.get('/api/imputation/observations').content, first.content)
            self.assertEqual(read.call_count, 1)
            pq.write_table(pa.Table.from_pylist([{**row, 'latitude': 1.}]), sightings)
            changed = client.get('/api/imputation/observations', headers=headers)
            self.assertEqual(changed.status_code, 200)
            self.assertNotEqual(changed.headers['etag'], first.headers['etag'])
            self.assertEqual(changed.json()['rows'][0]['latitude'], 1.)
            pq.write_table(pa.Table.from_pylist([row, row]), sightings)
            self.assertEqual(client.get('/api/imputation/observations', headers=headers).status_code, 503)

    def test_independent_specialists_are_not_normalized(self):
        path = self.root / 'models/specialists/run-20261107/unknown-weights.parquet'
        path.parent.mkdir(parents=True)
        pq.write_table(pa.Table.from_pylist([dict(event_id='a', ecotype_detail='UNKNOWN', srkw_specialist__mean=.7, transient_specialist__mean=.5)]), path)
        result = self.store.weights('specialists:raw_specialists')
        self.assertEqual(result['scope'], 'independent')
        self.assertEqual(result['rows'][0]['srkw'], .7)
        self.assertEqual(result['rows'][0]['transient'], .5)

    def test_fit_uses_exact_arm_and_source_summaries_not_unknown_scores(self):
        self.write()
        path = self.path.parent / 'overall-scores.csv'
        path.write_text('arm,records,native_dates,source_day_log_loss,source_day_brier,source_day_mean_p,source_day_observed_srkw\nhourly_layered,20,4,0.25,0.1,0.7,0.6\nother_arm,30,5,0.01,0.02,0.5,0.5\n')
        result = self.store.fit()
        self.assertEqual(len(result['rows']), 1)
        row = result['rows'][0]
        self.assertEqual(row['source'], 'Overall')
        self.assertEqual(row['logLoss'], .25)
        self.assertAlmostEqual(row['bias'], .1)
        self.assertIsNone(row['srkw'])
        self.assertEqual(len(row['sha256']), 64)
        path.write_text(path.read_text().replace('0.25', '0.35'))
        self.assertEqual(self.store.fit()['rows'][0]['logLoss'], .35)
