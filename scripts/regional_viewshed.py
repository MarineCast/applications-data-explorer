"""Serve native regional Viewshed summaries and one H3 partition per request."""
from __future__ import annotations

import hashlib
import json
import re

import h3
import pyarrow.parquet as pq

CONTRACT = 'regional_static_viewshed_v1'
KEYS = ['source_h3', 'target_h3']
WEIGHTS = ['weight_static_viewability', 'weight_terrain', 'weight_distance', 'weight_vegetation']
OBSERVATION = ['source_type', 'distance_km', 'line_of_sight_support', 'line_of_sight_state',
               'vegetation_attenuation', 'vegetation_state', 'physical_viewability',
               'physical_viewability_state', 'distance_adjusted_viewability']


class RegionalViewshed:
    """Serve a verified delivery generation with in-memory overviews per source role."""

    def __init__(self, root):
        self.root = root
        raw = (root/'regional-delivery.json').read_bytes()
        manifest = json.loads(raw)
        if manifest['contract'] != CONTRACT or manifest['h3_resolution'] != 7:
            raise ValueError('Unsupported regional Viewshed delivery')
        self.snapshot = hashlib.sha256(raw).hexdigest()
        self.roles = manifest['roles']
        if set(self.roles) != {'land', 'water'}:
            raise ValueError('Regional Viewshed requires both source roles')
        expected_files = set()
        for role, entry in self.roles.items():
            prefix = role.upper()
            expected = {'static': f'{prefix}_STATIC_WEIGHTS_R7.parquet',
                        'observation': f'{prefix}_OBSERVATION_GEOMETRY_R7.parquet',
                        'metadata': f'{prefix}_STATIC_WEIGHTS_R7_metadata.json'}
            if any(entry[key] != filename for key, filename in expected.items()):
                raise ValueError('Unexpected regional Viewshed product path')
            expected_files.update(expected.values())
            if any(type(entry[key]) is not int or entry[key] <= 0
                   for key in ('rows', 'sources', 'targets', 'observers')):
                raise ValueError('Invalid regional Viewshed population')
        if set(manifest['files']) != expected_files:
            raise ValueError('Incomplete regional Viewshed bindings')
        for name, binding in manifest['files'].items():
            path = root/name
            if not path.resolve().is_relative_to(root.resolve()):
                raise ValueError('Viewshed artifact outside delivery')
            with path.open('rb') as handle:
                digest = hashlib.file_digest(handle, 'sha256').hexdigest()
            if path.stat().st_size != binding['bytes'] or digest != binding['sha256']:
                raise ValueError(f'Regional Viewshed checksum mismatch: {name}')
        for role, entry in self.roles.items():
            metadata = json.loads((root/entry['metadata']).read_text())
            if (metadata['artifact_kind'] != 'human.viewshed.static_pair_kernel'
                    or metadata['status'] != 'complete' or metadata['source_type'] != role
                    or metadata['row_count'] != entry['rows']):
                raise ValueError('Invalid regional static metadata')
            for kind, columns in [('static', WEIGHTS), ('observation', OBSERVATION)]:
                parquet = pq.ParquetFile(root/entry[kind])
                if (parquet.metadata.num_rows != entry['rows']
                        or not set(KEYS + columns).issubset(parquet.schema_arrow.names)):
                    raise ValueError('Regional Viewshed schema or row count mismatch')
        self.overviews = {}
        self.catalog = {
            'contract': CONTRACT, 'snapshot': self.snapshot,
            'study_id': manifest['study_id'], 'validated_at_utc': manifest['validated_at_utc'],
            'h3_resolution': 7, 'raster_resolution_m': manifest['raster_resolution_m'],
            'max_distance_m': manifest['max_distance_m'],
            'roles': {role: {key: entry[key] for key in ('rows', 'sources', 'targets', 'observers')}
                      for role, entry in self.roles.items()},
        }

    def overview(self, role):
        """Average each target over its stored pairs for this role, including modeled zeros."""
        if role not in self.overviews:
            entry = self.roles[role]
            metrics = WEIGHTS if role == 'land' else WEIGHTS[:-1]
            table = pq.read_table(self.root/entry['static'], columns=['target_h3', *metrics])
            grouped = table.group_by('target_h3').aggregate(
                [(metric, 'mean') for metric in metrics] + [('target_h3', 'count')]
            ).sort_by('target_h3')
            if grouped.num_rows != entry['targets']:
                raise ValueError('Regional Viewshed target coverage mismatch')
            self.overviews[role] = [
                {'target_h3': row['target_h3'], 'pair_count': row['target_h3_count'],
                 **{metric: row[metric+'_mean'] for metric in metrics}}
                for row in grouped.to_pylist()
            ]
        return self.overviews[role]

    def pairs(self, role, axis, cell):
        """Join one source or target partition to its observation rows on the pair key."""
        entry = self.roles[role]
        filters = [(axis+'_h3', '=', cell)]
        weights = pq.read_table(self.root/entry['static'], columns=KEYS+WEIGHTS, filters=filters)
        geometry = pq.read_table(self.root/entry['observation'], columns=KEYS+OBSERVATION, filters=filters)
        observations = {(row['source_h3'], row['target_h3']): row for row in geometry.to_pylist()}
        if len(observations) != geometry.num_rows or weights.num_rows != geometry.num_rows:
            raise ValueError('Regional Viewshed pair partition mismatch')
        rows = []
        for row in weights.to_pylist():
            observation = observations.pop((row['source_h3'], row['target_h3']))
            if observation['source_type'] != role:
                raise ValueError('Regional Viewshed source role mismatch')
            rows.append({**row, **observation})
        return sorted(rows, key=lambda row: (-row['weight_static_viewability'], row['source_h3'], row['target_h3']))

    def request(self, path):
        """Dispatch snapshot-bound requests for native R7 overviews and pair partitions."""
        prefix = f'/local-data/viewshed/{self.snapshot}/'
        if not path.startswith(prefix):
            raise ValueError('Stale regional Viewshed snapshot')
        route = path.removeprefix(prefix)
        match = re.fullmatch(r'(land|water)/(overview\.json|(source|target)/([0-9a-f]{15})\.json)', route)
        if not match:
            raise ValueError('Unsupported regional Viewshed request')
        role, _, axis, cell = match.groups()
        if axis and (not h3.is_valid_cell(cell) or h3.get_resolution(cell) != 7):
            raise ValueError('Expected native R7 Viewshed cell')
        rows = self.pairs(role, axis, cell) if axis else self.overview(role)
        return {'json': {'snapshot': self.snapshot, 'role': role, 'axis': axis, 'cell': cell, 'rows': rows}}
