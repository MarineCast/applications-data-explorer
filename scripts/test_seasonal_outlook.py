import json
from pathlib import Path
import tempfile
import unittest

from fastapi import FastAPI
from fastapi.testclient import TestClient
from seasonal_activity import seasonal_router
from seasonal_outlook import ISSUE_FOLDER


class WholeAreaOutlookTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        root = Path(temp.name)
        self.folder = root / 'experiments' / ISSUE_FOLDER
        app = FastAPI()
        app.include_router(seasonal_router(root))
        self.client = TestClient(app)
        self.url = '/api/seasonal-activity/whole-area-outlook'

    def test_absent_issue_has_no_recommendation(self):
        for channel in ('known_srkw', 'known_transient', 'all_reports'):
            response = self.client.get(self.url, params={'channel': channel})
            self.assertEqual(response.status_code, 200)
            self.assertEqual(response.json(), {'outlook': None})
        self.assertEqual(self.client.get(self.url, params={'channel':'other'}).status_code, 422)

    def test_rejects_modified_selection(self):
        self.folder.mkdir(parents=True)
        (self.folder / 'manifest.json').write_text(json.dumps({
            'issue':'2026-11-24', 'data_through':'2026-11-06', 'outputs':{'annual-decisions.csv':'0' * 64},
        }))
        (self.folder / 'annual-decisions.csv').write_text('unverified')
        response = self.client.get(self.url, params={'channel':'known_srkw'})
        self.assertEqual(response.status_code, 503)
        self.assertIn('checksum', response.json()['detail'])
