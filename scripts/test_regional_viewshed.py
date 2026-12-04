import hashlib
import json
from pathlib import Path
import tempfile
import unittest

import pyarrow as pa
import pyarrow.parquet as pq

from local_data import Reader, Sources
from regional_viewshed import CONTRACT

A, B, T = '87129ac42ffffff', '8728db245ffffff', '87129ac56ffffff'


class RegionalViewshedTest(unittest.TestCase):
    def test_default_delivery_both_directions_and_failed_replacement(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            delivery = root/'Data/Viewshed'
            delivery.mkdir(parents=True)
            roles, files = {}, {}
            for role in ('land', 'water'):
                names = {key: f'{role.upper()}_{name}'
                         for key, name in [('static', 'STATIC_WEIGHTS_R7.parquet'),
                                           ('observation', 'OBSERVATION_GEOMETRY_R7.parquet'),
                                           ('metadata', 'STATIC_WEIGHTS_R7_metadata.json')]}
                row = dict(source_h3=A, target_h3=T, weight_static_viewability=0.0,
                           weight_terrain=0.0, weight_distance=0.5, weight_vegetation=1.0)
                second = dict(row, source_h3=B, weight_static_viewability=0.5, weight_terrain=0.5)
                pq.write_table(pa.Table.from_pylist([row, second]), delivery/names['static'])
                pq.write_table(pa.Table.from_pylist([
                    dict(source_h3=r['source_h3'], target_h3=T, source_type=role,
                         distance_km=5.0, line_of_sight_support=r['weight_terrain'],
                         line_of_sight_state='positive' if r['weight_terrain'] else 'derived_zero',
                         vegetation_attenuation=1.0 if role == 'land' else None,
                         vegetation_state='positive' if role == 'land' else 'not_applicable',
                         physical_viewability=r['weight_terrain'],
                         physical_viewability_state='positive' if r['weight_terrain'] else 'derived_zero',
                         distance_adjusted_viewability=r['weight_static_viewability'])
                    for r in [second, row]
                ]), delivery/names['observation'])
                (delivery/names['metadata']).write_text(json.dumps(dict(
                    artifact_kind='human.viewshed.static_pair_kernel', status='complete',
                    source_type=role, row_count=2,
                )))
                roles[role] = dict(**names, rows=2, sources=2, targets=1, observers=6)
                for name in names.values():
                    data = (delivery/name).read_bytes()
                    files[name] = dict(bytes=len(data), sha256=hashlib.sha256(data).hexdigest())
            (delivery/'regional-delivery.json').write_text(json.dumps(dict(
                contract=CONTRACT, h3_resolution=7, roles=roles, files=files,
                study_id='test', validated_at_utc='2026-11-05T12:00:00Z',
                raster_resolution_m=30, max_distance_m=30000,
            )))
            reader = Reader(Sources(root/'Data', root/'public', root/'study.json'))
            try:
                catalog = reader.request({'path': '/local-data/viewshed/catalog.json'})['json']
                self.assertEqual(catalog['contract'], CONTRACT)
                prefix = f"/local-data/viewshed/{catalog['snapshot']}/"
                for role in ('land', 'water'):
                    def load(suffix):
                        return reader.request({'path': prefix+role+'/'+suffix})['json']['rows']
                    overview, = load('overview.json')
                    self.assertEqual(overview['weight_static_viewability'], .25)
                    self.assertEqual(overview['pair_count'], 2)
                    self.assertEqual('weight_vegetation' in overview, role == 'land')
                    target = load(f'target/{T}.json')
                    self.assertEqual(target[-1]['weight_static_viewability'], 0)
                    self.assertEqual(target[-1]['vegetation_attenuation'], 1 if role == 'land' else None)
                    self.assertEqual(load(f'source/{A}.json'), target[-1:])
                with self.assertRaises(ValueError):
                    reader.request({'path': prefix+'water/target/abc.json'})
                damaged = delivery/roles['water']['static']
                with damaged.open('ab') as handle:
                    handle.write(b'wrong generation')
                with self.assertRaisesRegex(ValueError, 'checksum mismatch'):
                    reader.request({'path': '/local-data/viewshed/catalog.json'})
            finally:
                reader.close()
