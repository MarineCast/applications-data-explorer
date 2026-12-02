"""Lazy native encodings must preserve the eager consumer's scientific contract."""
from datetime import date
import hashlib
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

import h3
import pyarrow as pa
import pyarrow.parquet as pq

from prepare_flat_map import prepare_flat
from prepare_seascape import unpack
from seascape_store import Store


class SelectedSeascapeTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.root = Path(self.temp.name)
        self.source = self.root / 'source'
        self.source.mkdir()
        self.table = pa.table({'H3_INDEX': [h3.latlng_to_cell(lat, -123, 6) for lat in (48, 49)],
            'H3_RESOLUTION': [6, 6], 'METRIC': [0., None], 'OTHER': [1.25, 11.5],
            'BOOLEAN': [False, None], 'CATEGORY': ['partial', 'unknown'],
            'EMPTY': pa.array([None, None], type=pa.float64()),
            'VINTAGE': [date(2020, 1, 1), None]})
        self.write(self.table)

    def tearDown(self):
        self.temp.cleanup()

    def write(self, table):
        pq.write_table(table, self.source / 'fixture-r6-static.parquet')
        pq.write_table(table.append_column('date', pa.array([date(2021, 1, 1)] * 2)), self.source / 'fixture-r6-dynamic.parquet')
        (self.source / 'catalog.json').write_text(json.dumps({'fixture': {'last_updated_utc': '2026-11-06',
            'static': {'6': 'fixture-r6-static.parquet'}, 'dynamic': {'6': 'fixture-r6-dynamic.parquet'}}}))

    def query(self, store, **changes):
        return store.query({'snapshot': store.catalog['manifestSha256'], 'product': 'seascape-fixture-static-r6',
            'column': 'METRIC', **changes})

    def test_catalog_metadata_matches_eager_without_encoding_any_assets(self):
        store = Store(self.source, self.root / 'lazy')
        prepare_flat(self.source, None, self.root / 'eager')
        eager = json.loads((self.root / 'eager/catalog.json').read_text())
        self.assertEqual(store.catalog['features'], eager['features'])
        self.assertEqual(list(store.exporter.blobs.iterdir()), [])
        selected = self.query(store)
        self.assertEqual(set(selected['columns']), {'METRIC'})
        self.assertEqual(len(list(store.exporter.blobs.iterdir())), 2)
        complete = self.query(store, details='true')
        native = eager['products']['seascape-fixture-static-r6']
        for name, binding in complete['columns'].items():
            self.assertEqual(binding['sha256'], native['columns'][name]['sha256'])
            body = Path(store.asset(binding['url'])['file']).read_bytes()
            self.assertEqual(hashlib.sha256(body).hexdigest(), binding['sha256'])
        self.assertEqual(complete['cells']['sha256'], native['cells']['sha256'])
        self.assertEqual(unpack(json.loads(Path(store.asset(complete['columns']['METRIC']['url'])['file']).read_bytes())), [0., None])
        sliced = self.query(store, product='seascape-fixture-dynamic-r6', slice='2021-01-01')
        self.assertEqual(sliced['selection']['slice'], '2021-01-01')
        self.assertEqual(sliced['columns']['METRIC']['sha256'], selected['columns']['METRIC']['sha256'])

    def test_evicted_assets_regenerate_exactly_and_only_registered_paths_are_readable(self):
        store = Store(self.source, self.root / 'lazy')
        with patch('seascape_store.CACHE_BYTES', 210):
            first = self.query(store)
            self.query(store, column='OTHER')
            self.assertLessEqual(store.retained_bytes, 210)
            for binding in [first['cells'], first['columns']['METRIC']]:
                body = Path(store.asset(binding['url'])['file']).read_bytes()
                self.assertEqual(hashlib.sha256(body).hexdigest(), binding['sha256'])
                self.assertLessEqual(store.retained_bytes, 210)
            with self.assertRaisesRegex(ValueError, 'not part'):
                store.asset('/etc/passwd')

    def test_invalid_selections_and_response_budgets_fail_closed(self):
        store = Store(self.source, self.root / 'lazy')
        for parameters in [{'snapshot': 'stale'}, {'product': '../private'}, {'column': 'VINTAGE'}, {'slice': 'missing'}]:
            with self.subTest(parameters=parameters), self.assertRaises(ValueError):
                self.query(store, **parameters)
        with patch('seascape_store.MAX_ASSET_BYTES', 1), self.assertRaisesRegex(ValueError, 'byte budget'):
            self.query(store)
        with patch('seascape_store.MAX_QUERY_BYTES', 1), self.assertRaisesRegex(ValueError, 'byte budget'):
            self.query(store)
        with patch('seascape_store.MAX_ROWS', 1), self.assertRaisesRegex(ValueError, 'row budget'):
            Store(self.source, self.root / 'too-many')

    def test_catalog_still_rejects_duplicate_native_support_and_nonfinite_values(self):
        for table in [self.table.take(pa.array([0, 0])), self.table.set_column(2, 'METRIC', pa.array([float('inf'), None]))]:
            self.write(table)
            with self.assertRaises(ValueError):
                Store(self.source, self.root / 'invalid')

    def test_flat_reader_rejects_public_product_outside_the_delivery(self):
        path = self.source / 'fixture-r6-static.parquet'
        outside = path.rename(self.root / path.name)
        path.symlink_to(outside)
        with self.assertRaisesRegex(ValueError, 'outside the delivery'):
            Store(self.source, self.root / 'encoding')

    def test_verified_cells_survive_reordering_and_only_new_cells_need_h3_checks(self):
        old = self.table['H3_INDEX'].to_pylist()
        new = h3.latlng_to_cell(50, -123, 6)
        # Check equal, reordered, partially overlapping and subset supports in turn.
        years = [(2021, old), (2022, old[::-1]), (2023, [old[1], new]), (2024, [new])]
        annual = []
        for year, keys in years:
            table = self.table.slice(0, len(keys)).set_column(0, 'H3_INDEX', pa.array(keys))
            annual.append(table.append_column('date', pa.array([date(year, 1, 1)] * len(keys))))
        pq.write_table(pa.concat_tables(annual), self.source / 'fixture-r6-dynamic.parquet')
        with patch('prepare_map.h3.is_valid_cell', wraps=h3.is_valid_cell) as validate:
            store = Store(self.source, self.root / 'shared')
        self.assertEqual([call.args[0] for call in validate.call_args_list], old + [new])
        self.assertFalse(store.exporter.validated_support)
        for year, keys in years:
            product = self.query(store, product='seascape-fixture-dynamic-r6', slice=f'{year}-01-01')
            payload = json.loads(Path(store.asset(product['cells']['url'])['file']).read_bytes())
            self.assertEqual(payload['ids'], keys)

    def test_each_slice_rejects_bad_keys_and_declared_resolutions_even_with_verified_support(self):
        day = pa.array([date(2022, 1, 1)] * 2)
        known = self.table['H3_INDEX'][0].as_py()
        for name, invalid in [
            ('duplicate', self.table.take(pa.array([1, 1]))),
            ('null', self.table.set_column(0, 'H3_INDEX', pa.array([known, None]))),
            ('malformed', self.table.set_column(0, 'H3_INDEX', pa.array([known, 'bad']))),
            ('foreign', self.table.set_column(0, 'H3_INDEX', pa.array([known, h3.cell_to_parent(known, 5)]))),
            ('resolution', self.table.set_column(1, 'H3_RESOLUTION', pa.array([6, None]))),
            ('alias', self.table.append_column('h3_resolution', pa.array([5, 6]))),
        ]:
            pq.write_table(invalid.append_column('date', day), self.source / 'fixture-r6-dynamic.parquet')
            with self.subTest(name=name), self.assertRaises(ValueError):
                Store(self.source, self.root / name)

    def test_dictionary_native_ids_compare_by_value_across_different_dictionaries(self):
        from prepare_map import validate_table
        ordered = self.table['H3_INDEX'].to_pylist()
        first = pa.array(ordered).dictionary_encode()
        second = pa.array(ordered[::-1]).dictionary_encode()
        self.assertEqual(validate_table(pa.table({'cell': first}), 6, 'cell'), ordered)
        self.assertEqual(validate_table(pa.table({'cell': second}), 6, 'cell',
                                        previous_cells=pa.chunked_array([first])), [])
        repeated = pa.DictionaryArray.from_arrays([0, 1], pa.array([ordered[0], ordered[0]]))
        with self.assertRaisesRegex(ValueError, 'Duplicate'):
            validate_table(pa.table({'cell': repeated}), 6, 'cell', previous_cells=pa.chunked_array([first]))

    def test_bounded_history_scan_and_large_history_fallback_preserve_each_slice(self):
        later = self.table.set_column(2, 'METRIC', pa.array([7., 8.]))
        pq.write_table(pa.concat_tables([self.table.append_column('date', pa.array([date(2021, 1, 1)] * 2)),
            later.append_column('date', pa.array([date(2022, 1, 1)] * 2))]), self.source / 'fixture-r6-dynamic.parquet')
        cached = Store(self.source, self.root / 'cached')
        with patch('prepare_flat_map.DYNAMIC_SCAN_BYTES', 1):
            fallback = Store(self.source, self.root / 'fallback')
        self.assertEqual(cached.catalog, fallback.catalog)
        for store in (cached, fallback):
            for day, expected in [('2021-01-01', [0., None]), ('2022-01-01', [7., 8.])]:
                product = self.query(store, product='seascape-fixture-dynamic-r6', slice=day)
                body = Path(store.asset(product['columns']['METRIC']['url'])['file']).read_bytes()
                self.assertEqual(unpack(json.loads(body)), expected)
