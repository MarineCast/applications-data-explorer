"""Validated Seascape metadata with selected-column encoding and bounded disk retention."""
from collections import OrderedDict
from datetime import date, datetime
import hashlib
import json
from pathlib import Path

import pyarrow as pa
import pyarrow.compute as pc
import pyarrow.parquet as pq

from prepare_flat_map import prepare_flat
from prepare_map import Exporter, feature_metadata, map_kind, validate_table
from prepare_seascape import packed, unpack
from seascape_support import read_table

MAX_ROWS = 1_000_000
MAX_ASSET_BYTES = 32 * 1024 * 1024
MAX_QUERY_BYTES = 128 * 1024 * 1024
CACHE_BYTES = 128 * 1024 * 1024


class DemandExporter(Exporter):
    def __init__(self, staging, snapshot, *, map_row_limit=True):
        super().__init__(staging, snapshot)
        self.map_row_limit = map_row_limit
        self.tables = {}
        self.validated_support = OrderedDict()

    def table(self, table, resolution, key, source, entries, dataset, product_id, feature_prefix='', slice_value=None):
        if self.map_row_limit and table.num_rows > MAX_ROWS:
            raise ValueError('Native product exceeds the local row budget')
        cells = table[key]
        validate_table(table, resolution, key, previous_cells=self.validated_support.get(resolution))
        if cells.get_total_buffer_size() <= 8 * 1024 * 1024:
            self.validated_support[resolution] = cells
            self.validated_support.move_to_end(resolution)
            if len(self.validated_support) > 2:
                self.validated_support.popitem(last=False)
        features = []
        for field in table.schema:
            if field.name in (key, 'H3_RESOLUTION'):
                continue
            column = table[field.name]
            if pa.types.is_floating(field.type) and pc.any(pc.invert(pc.is_finite(column))).as_py():
                raise ValueError('Nonfinite source value: ' + field.name)
            extrema = pc.min_max(column).as_py() if pa.types.is_integer(field.type) or pa.types.is_floating(field.type) else None
            if pa.types.is_integer(field.type) and extrema['min'] is not None and max(abs(extrema['min']), abs(extrema['max'])) > 2**53 - 1:
                raise ValueError('Unsafe JavaScript integer: ' + field.name)
            kind = map_kind(field, entries[field.name])
            if not kind:
                continue
            categories = sorted((v for v in pc.unique(column).to_pylist() if v is not None),
                                key=lambda v: (type(v).__name__, str(v))) if kind == 'categorical' else None
            value_range = [extrema['min'], extrema['max']] if kind == 'numeric' and extrema and extrema['min'] is not None else [0, max(1, len(categories or []) - 1)]
            features.append(feature_metadata(field, entries[field.name], resolution, table.num_rows, source, dataset,
                product_id, feature_prefix, table.column_names, key, kind, categories, value_range, table.num_rows - column.null_count))
        self.tables[(product_id, slice_value)] = {'source': source, 'resolution': resolution, 'key': key,
            'rows': table.num_rows, 'features': {f['column']: f for f in features}, 'columns': table.column_names}
        return {'rows': table.num_rows, 'columns': {}, 'sourceSha256': source['sha256'], 'sourcePath': source['path'],
                'resolution': resolution, 'deferred': {'version': 1, 'snapshot': self.snapshot_id,
                    'product': product_id, 'slice': slice_value, 'columns': table.column_names}}, features


class Store:
    def __init__(self, root, output, *, map_row_limit=True):
        self.root, self.output = Path(root), Path(output)

        def exporter(staging, snapshot):
            return DemandExporter(staging, snapshot, map_row_limit=map_row_limit)

        self.catalog, self.exporter = prepare_flat(self.root, None, self.output, exporter_factory=exporter)
        self.exporter.validated_support.clear()
        self.routes = {}
        self.columns = {}
        self.files = OrderedDict()
        self.retained_bytes = 0
        self.sizes = {}
        self.table_cache = None

    def table(self, product, slice_value):
        key = product, slice_value
        if self.table_cache and self.table_cache[0] == key:
            return self.table_cache[1]
        entry = self.exporter.tables[key]
        path = self.root / entry['source']['path']
        area = path.name.rsplit('-r', 1)[0]
        if slice_value is None:
            table = read_table(path, area=area)
        else:
            native_date = date.fromisoformat(slice_value) if pa.types.is_date(pq.read_schema(path).field('date').type) else datetime.fromisoformat(slice_value)
            table = pq.read_table(path, filters=[('date', '=', native_date), ('H3_RESOLUTION', '=', entry['resolution'])]).drop(['date'])
        ids = validate_table(table, entry['resolution'], entry['key'])
        if len(ids) != entry['rows'] or table.column_names != entry['columns']:
            raise ValueError('Native source changed during selected-product read')
        self.table_cache = (key, table) if table.nbytes <= 64 * 1024 * 1024 else None
        return table

    def encode(self, product, slice_value, column, table=None):
        key = product, slice_value, column
        binding = self.columns.get(key)
        if binding and self.path(binding['url']).is_file():
            self.files.move_to_end(binding['url'])
            return binding
        entry = self.exporter.tables[(product, slice_value)]
        table = table if table is not None else self.table(product, slice_value)
        if column == entry['key']:
            payload = {'ids': table[column].to_pylist(), 'resolution': entry['resolution'], 'sourceSha256': entry['source']['sha256']}
        else:
            values = table[column].to_pylist()
            temporal = pa.types.is_date(table[column].type) or pa.types.is_timestamp(table[column].type)
            wire = [v.isoformat() if v is not None else None for v in values] if temporal else values
            payload = packed(wire)
            if unpack(payload) != wire:
                raise ValueError('Selected column failed exact encoding readback')
        body = json.dumps(payload, allow_nan=False, separators=(',', ':')).encode()
        if len(body) > MAX_ASSET_BYTES:
            raise ValueError('Selected column exceeds the local response byte budget')
        checksum = hashlib.sha256(body).hexdigest()
        url = f'/api/datasets/seascape/assets/{self.exporter.snapshot_id}/assets/{checksum}.json'
        path = self.exporter.blobs / f'{checksum}.json'
        if url not in self.files:
            while self.files and self.retained_bytes + len(body) > CACHE_BYTES:
                old, size = self.files.popitem(last=False)
                self.path(old).unlink()
                self.retained_bytes -= size
            path.write_bytes(body)
            self.files[url] = len(body)
            self.retained_bytes += len(body)
        else:
            self.files.move_to_end(url)
        # Independent disk readback retains the eager exporter's lossless guarantee.
        if path.read_bytes() != body:
            raise ValueError('Selected asset failed disk readback')
        self.routes[url] = key
        self.sizes[url] = len(body)
        binding = {'url': url, 'sha256': checksum}
        self.columns[key] = binding
        return binding

    def path(self, url):
        # Only called after registered lookup or with a generated hash URL.
        return self.exporter.blobs / url.rsplit('/', 1)[-1]

    def query(self, parameters):
        if parameters['snapshot'] != self.exporter.snapshot_id:
            raise ValueError('Selected source snapshot changed; reload the catalog')
        product, slice_value, column = parameters['product'], parameters.get('slice'), parameters['column']
        entry = self.exporter.tables.get((product, slice_value))
        if entry is None or column not in entry['features']:
            raise ValueError('Unknown native product, slice or selectable metric')
        field = entry['features'][column]
        names = list(dict.fromkeys([column] + (field['qualifiers'] if parameters.get('details') == 'true' else [])))
        table = self.table(product, slice_value)
        cells = self.encode(product, slice_value, entry['key'], table)
        columns = {name: self.encode(product, slice_value, name, table) for name in names}
        total = sum(self.sizes[binding['url']] for binding in [cells, *columns.values()])
        if total > MAX_QUERY_BYTES:
            raise ValueError('Selected product exceeds the local response byte budget')
        return {'rows': entry['rows'], 'cells': cells, 'columns': columns,
                'sourcePath': entry['source']['path'], 'sourceSha256': entry['source']['sha256'],
                'selection': {'snapshot': parameters['snapshot'], 'product': product, 'slice': slice_value, 'column': column}}

    def asset(self, url):
        if url not in self.routes:
            raise ValueError('Asset is not part of a current selected product')
        binding = self.encode(*self.routes[url])
        if binding['url'] != url:
            raise ValueError('Source changed during asset regeneration')
        return {'file': str(self.path(url))}
