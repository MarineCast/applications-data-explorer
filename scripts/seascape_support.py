"""Independent reader for reviewed-static-v1; no producer imports or writes."""
import hashlib
import json
import copy
from collections import OrderedDict
from pathlib import Path
from threading import Lock

import pyarrow as pa
import pyarrow.compute as pc
import pyarrow.parquet as pq

KEY = b'seascape_review'
CORE_POLICY = 'reviewed-core-static-v2'
CORE_SCHEMAS = json.loads(Path(__file__).with_name('seascape_core.json').read_text())


def digest(path):
    with Path(path).open('rb') as stream:
        return hashlib.file_digest(stream, 'sha256').hexdigest()


# A digest can stand in for decoding the same embedded receipt again. Never
# cache the outcome of an external audit check.
_BINDING_FILE_LIMIT = 16 * 1024 * 1024
_binding_cache = OrderedDict()
_binding_lock = Lock()


def audit_binding(path):
    path = Path(path)
    if path.stat().st_size > _BINDING_FILE_LIMIT:
        return review_binding(pq.read_schema(path))
    return public_file_binding(path)[1]


def public_file_binding(path):
    """Bind the whole public file and its embedded receipt from one open file."""
    with path.open('rb') as source:
        size = source.seek(0, 2)
        source.seek(0)
        if size > _BINDING_FILE_LIMIT:
            checksum = hashlib.file_digest(source, 'sha256').hexdigest()
            source.seek(0)
            return checksum, review_binding(pq.read_schema(source))
        data = source.read(size + 1)
    if len(data) != size:
        raise ValueError('Seascape file changed during footer inspection')
    checksum = hashlib.sha256(data).hexdigest()
    with _binding_lock:
        if checksum in _binding_cache:
            _binding_cache.move_to_end(checksum)
            return checksum, _parse_binding(_binding_cache[checksum])
    raw = (pq.read_schema(pa.BufferReader(data)).metadata or {}).get(KEY)
    binding = _parse_binding(raw)
    if raw is None or len(raw) <= 64 * 1024:
        with _binding_lock:
            _binding_cache[checksum] = raw
            if len(_binding_cache) > 64:
                _binding_cache.popitem(last=False)
    return checksum, binding


def review_binding(schema):
    return _parse_binding((schema.metadata or {}).get(KEY))


def _parse_binding(raw):
    if raw is None:
        return None
    binding = json.loads(raw)
    if binding.get('policy') not in {'reviewed-static-v1', CORE_POLICY}:
        raise ValueError('Unsupported reviewed Seascape policy')
    audit = Path(binding['audit_path'])
    if not audit.is_absolute():
        raise ValueError('Seascape audit path must be absolute')
    return binding


def audit_bindings(paths):
    return verify_audits(audit_binding(path) for path in paths)


def verify_audits(bindings):
    result = {}
    for binding in bindings:
        if binding:
            audit = Path(binding['audit_path'])
            if digest(audit) != binding['audit_sha256']:
                raise ValueError('Seascape audit checksum mismatch')
            result[str(audit)] = {'sha256': binding['audit_sha256']}
    return result


def _read_file(path):
    # Preserve dataset partition columns for releases under Hive-style directories.
    path = Path(path)
    if path.is_dir() or any('=' in part for part in path.parent.parts):
        return pq.read_table(path)
    with pq.ParquetFile(path) as source:
        return source.read()


def read_table(path, *, area):
    """Validate compact values, then attach audited qualifiers for the inspector.

    Public filled areas/0-or-1 flags stay public values. Source-null areas remain
    recoverable in the bound audit and never substitute for the delivered values.
    """
    public = _read_file(path)
    binding = review_binding(public.schema)
    if binding is None:
        return public
    if binding['area'] != area or 'date' in public.column_names:
        raise ValueError('Reviewed Seascape area/grain mismatch')
    audit = Path(binding['audit_path'])
    if digest(audit) != binding['audit_sha256']:
        raise ValueError('Seascape audit checksum mismatch')
    native = _read_file(audit)
    if native.num_rows != binding['native_rows'] or native.num_columns != binding['native_columns']:
        raise ValueError('Seascape audit shape mismatch')
    field = f'{area.upper()}_EXTENT_ALL_TIME_M2'
    if binding['policy'] == CORE_POLICY:
        if area not in CORE_SCHEMAS:
            raise ValueError('Unapproved compact core area')
        resolution = pc.unique(native['H3_RESOLUTION']).to_pylist()
        if len(resolution) != 1:
            raise ValueError('Compact core requires one native resolution')
        columns = {'h3_index': native['H3_INDEX']}
        mapping = {'h3_index': 'H3_INDEX'}
        for metric in CORE_SCHEMAS[area]['metrics']:
            if resolution[0] not in metric['resolutions']:
                continue
            source = metric['source_column']
            if source not in native.column_names:
                candidates = [n for n in native.column_names if n.rsplit('__', 1)[-1] == source.rsplit('__', 1)[-1]]
                if len(candidates) != 1:
                    raise ValueError('Missing or ambiguous approved Seascape source field: '+source)
                source = candidates[0]
            value = native[source]
            if metric['units'] == '0/1':
                if not pa.types.is_boolean(value.type):
                    raise ValueError('Expected nullable native boolean: '+source)
                value = pc.cast(value, pa.int64())
            columns[metric['proposed_column']] = value
            mapping[metric['proposed_column']] = source
        expected = pa.table(columns)
        context = json.loads((public.schema.metadata or {}).get(b'seascape_domain', b'{}'))
        if context.get('core_schema', {}).get('source_columns') != mapping:
            raise ValueError('Compact Seascape source-column mapping mismatch')
        for metric in CORE_SCHEMAS[area]['metrics']:
            if metric['proposed_column'] not in columns:
                continue
            entry = context.get('fields', {}).get(metric['proposed_column'], {})
            unit = '1' if metric['units'] == '0/1' else metric['units']
            if entry.get('unit') != unit:
                raise ValueError('Compact Seascape unit mismatch')
        parameters = {}
        if area == 'nearshore-transitions':
            for name in ['DEPTH_THRESHOLD_M', 'NEARSHORE_BAND_WIDTH_M']:
                matches = [n for n in native.column_names if n.rsplit('__', 1)[-1] == name]
                if matches:
                    values = pc.unique(native[matches[0]]).to_pylist()
                    if len(matches) != 1 or len(values) != 1:
                        raise ValueError('Nonuniform compact nearshore parameter')
                    parameters[name.lower()] = values[0]
        if context.get('core_schema', {}).get('parameters', {}) != parameters:
            raise ValueError('Compact Seascape parameter mismatch')
        result = public.rename_columns(['H3_INDEX' if n == 'h3_index' else n for n in public.column_names])
        for name in native.column_names:
            if name not in result.column_names:
                result = result.append_column(name, native[name])
    elif area in {'seagrass', 'bivalve', 'kelp'}:
        values = pc.fill_null(native[field], 0)
        if pc.any(pc.less(values, 0)).as_py():
            raise ValueError('Negative mapped habitat area')
        flag = f'{area.upper()}_EXTENT_BOOL'
        expected = pa.table({'H3_INDEX': native['H3_INDEX'], field: values,
                             flag: pc.cast(pc.greater(values, 0), pa.int64())})
        result = native.set_column(native.schema.get_field_index(field), field, public[field])
        result = result.append_column(flag, public[flag])
    elif area in {'bathymetry', 'freshwater'}:
        expected = native.drop(['H3_RESOLUTION'])
        result = native
    else:
        raise ValueError('Unapproved Seascape compact area')
    if not expected.equals(public, check_metadata=False):
        raise ValueError('Reviewed Seascape table differs from audited projection')
    # Retain original row-level QC/source arrays in Details; only reviewed
    # public measurements and flags remain selectable.
    metadata = dict(public.schema.metadata or {})
    context = json.loads(metadata.get(b'seascape_domain', b'{}'))
    source = json.loads((native.schema.metadata or {}).get(b'seascape_domain', b'{}'))
    context['fields'] = {**source.get('fields', {}), **context.get('fields', {})}
    if binding['policy'] == CORE_POLICY:
        for name in set(native.column_names) - set(public.column_names):
            entry = copy.deepcopy(context['fields'].get(name, {}))
            entry['picker_visible'] = False
            for key, value in entry.items():
                if key.isdigit() and isinstance(value, dict):
                    value['picker_visible'] = False
            context['fields'][name] = entry
    metadata[b'seascape_domain'] = json.dumps(context, sort_keys=True).encode()
    return result.replace_schema_metadata(metadata)
