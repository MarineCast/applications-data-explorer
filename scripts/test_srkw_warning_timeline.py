import json
from hashlib import sha256
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest

import pandas as pd
from seasonal_activity import srkw_warning_timeline


class WarningTimelineTests(unittest.TestCase):
    def test_uses_sealed_decisions_and_only_corresponding_scored_actual(self):
        with TemporaryDirectory() as temp:
            root = Path(temp)
            folder = root/'rolling-issues'/'20261125'
            folder.mkdir(parents=True)
            row = dict(channel='known_srkw', lead=2, target_start='2026-12-02', target_end='2026-12-08',
                       warning_model='calendar_gap', busy_group_days=56, busy_warning=True, high_or_rising_warning=False)
            pd.DataFrame([row]).to_parquet(folder/'current.parquet')
            scored = pd.DataFrame([dict(row, issue=pd.Timestamp('2026-11-25'), actual=56)])
            scored.iloc[:0].to_parquet(folder/'outlook-weeks.parquet')
            def seal(directory, issue, saved):
                outputs = {p.name:sha256(p.read_bytes()).hexdigest() for p in directory.glob('*.parquet')}
                outputs['srkw-paired-busy-warnings.csv'] = ''
                (directory/'manifest.json').write_text(json.dumps(dict(issue=issue,saved_at_utc=saved,outputs=outputs)))
            seal(folder,'2026-11-25','2026-11-24T12:00:00Z')
            self.assertIsNone(srkw_warning_timeline(root)['rows'][0]['actual'])
            later = folder.with_name('20261210')
            later.mkdir()
            scored.to_parquet(later/'outlook-weeks.parquet')
            seal(later,'2026-12-10','2026-12-10T12:00:00Z')
            result, = srkw_warning_timeline(root)['rows']
            self.assertEqual((result['actual'],result['candidate'],result['reference']), (56,True,False))
            (folder/'current.parquet').write_bytes(b'changed')
            with self.assertRaisesRegex(ValueError,'digest'):
                srkw_warning_timeline(root)
