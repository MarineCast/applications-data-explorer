"""Read-only review of retained, all-unknown imputation exports (never OOF cases)."""
from functools import lru_cache
from hashlib import file_digest, sha256
import csv
import io
import json
import math
from pathlib import Path
from threading import Lock

import pyarrow.parquet as pq
from fastapi import APIRouter, HTTPException, Request
from fastapi.responses import JSONResponse, Response

RUNS = {
    'hourly-context': 'run-20261107', 'catalog-hourly': 'run-20261107',
    'specialists': 'run-20261107', 'pooled-improvements': 'run-20261107',
    'contributor-evidence': 'run-20261106', 'nearby-evidence': 'run-20261106',
    'historical-regimes': 'run-20261106', 'rebuilt-viewshed': 'run-20261106-rebuilt',
}
LABELS = {'hourly_layered': 'Layered hourly context', 'day_reference': 'Daily context reference',
          'normalized': 'Specialists · normalized', 'combined': 'Specialists · learned combination',
          'raw_specialists': 'Independent SRKW + transient specialists',
          'plus_weather_light': 'Hourly + weather & light', 'plus_ocean': 'Hourly + ocean',
          'plus_viewshed': 'Hourly + viewshed', 'blend_catalog': 'Hourly / catalog blend'}


def token(path):
    stat = path.stat()
    return (str(path), stat.st_dev, stat.st_ino, stat.st_size, stat.st_mtime_ns, stat.st_ctime_ns)


@lru_cache(maxsize=12)
def source_digest(signature):
    path = Path(signature[0])
    with path.open('rb') as source:
        digest = file_digest(source, 'sha256').hexdigest()
    if token(path) != signature:
        raise ValueError('Source changed during hashing; refresh to retry.')
    return digest


def read_bound(signature, columns):
    path = Path(signature[0])
    digest = source_digest(signature)
    table = pq.read_table(path, columns=columns)
    if token(path) != signature:
        raise ValueError('Source changed during read; refresh to retry.')
    return table, digest


def output_receipt(item, digest, size):
    path = item['path']
    names = ('staging-manifest.json', 'manifest.json') if item['family'] == 'rebuilt-viewshed' else ('manifest.json',)
    for name in names:
        try:
            metadata = json.loads((path.parent / name).read_text())
            break
        except FileNotFoundError:
            continue
    else:
        return {}, 'unrecorded'
    if not isinstance(metadata, dict):
        raise ValueError('Invalid imputation run manifest')
    inventories = [metadata[key] for key in ('artifacts', 'retained_files') if key in metadata]
    if not inventories:
        return metadata, 'unrecorded'
    # Producers record absolute workstation paths. Keep the family and run when
    # comparing relocated paths so a sibling run cannot stand in for this export.
    run_path = Path(item['family'], item['run'], path.name)
    matches = []
    for inventory in inventories:
        if not isinstance(inventory, list):
            raise ValueError('Invalid imputation output inventory')
        for record in inventory:
            if not isinstance(record, dict) or not isinstance(record.get('path'), str):
                raise ValueError('Invalid imputation artifact record')
            recorded = Path(record['path'])
            if recorded in (Path(path.name), run_path) or (
                recorded.is_absolute() and recorded.parts[-3:] == run_path.parts
            ):
                matches.append(record)
    if len(matches) != 1:
        raise ValueError('Expected one manifest entry for the selected imputation output')
    record = matches[0]
    if record.get('sha256') != digest:
        raise ValueError('Selected imputation output SHA-256 disagrees with its run manifest')
    if 'bytes' in record and (type(record['bytes']) is not int or record['bytes'] != size):
        raise ValueError('Selected imputation output size disagrees with its run manifest')
    return metadata, 'verified'


def probability(value):
    if value is None:
        return None
    value = float(value)
    if not math.isfinite(value) or not 0 <= value <= 1:
        raise ValueError('Invalid probability in retained model output')
    return value


class ImputationStore:
    def __init__(self, data, models):
        self.sightings = Path(data) / 'MarineMammals/Orca/Sightings/sightings.parquet'
        self.models = Path(models)

    def roster(self):
        entries = []
        for family, run in RUNS.items():
            path = self.models / family / run / ('unknown-ecotype-weights.parquet' if family == 'rebuilt-viewshed' else 'unknown-weights.parquet')
            if not path.exists():
                continue
            columns = pq.read_schema(path).names
            pairs = [(c[:-6], c, c[:-6] + '__p_transient') for c in columns if c.endswith('__mean') and c[:-6] + '__p_transient' in columns]
            pairs += [(c[:-8], c, c[:-8] + '__p_transient') for c in columns if c.endswith('__p_srkw') and c[:-8] + '__p_transient' in columns]
            if family == 'rebuilt-viewshed':
                pairs = [('baseline', 'P_SRKW_CONDITIONAL', 'P_TRANSIENT_CONDITIONAL'), ('viewshed', 'P_SRKW_WITH_VIEWSHED', 'P_TRANSIENT_WITH_VIEWSHED')]
            if family == 'specialists':
                pairs.append(('raw_specialists', 'srkw_specialist__mean', 'transient_specialist__mean'))
            for arm, srkw, transient in pairs:
                if arm == 'hourly_layered' and family != 'hourly-context':
                    continue
                entries.append(dict(id=f'{family}:{arm}', name=LABELS.get(arm, arm.replace('_', ' ').capitalize()), family=family, run=run,
                                    scope='independent' if arm == 'raw_specialists' else 'conditional', path=path, srkw=srkw, transient=transient))
        return entries

    def catalog(self):
        return {'models': [{k: v for k, v in item.items() if k not in {'path', 'srkw', 'transient'}} for item in self.roster()],
                'default': 'hourly-context:hourly_layered', 'description': 'Retained retrospective predictions for unknown reports; observed labels are unchanged.'}

    def fit(self):
        """Saved evaluation summaries, kept separate from map assignments."""
        rows, files = [], {}
        for item in self.roster():
            arm = item['id'].split(':', 1)[1]
            independent = item['scope'] == 'independent'
            names = ['specialist-source-scores.csv'] if independent else ['overall-scores.csv', 'source-scores.csv']
            for name in names:
                path = item['path'].parent / name
                if not path.exists():
                    continue
                key = str(path)
                if key not in files:
                    signature = token(path)
                    raw = path.read_bytes()
                    parsed = list(csv.DictReader(io.StringIO(raw.decode('utf-8'))))
                    if signature != token(path):
                        raise ValueError('Evaluation source changed during read')
                    files[key] = {'rows': parsed, 'sha256': sha256(raw).hexdigest()}
                for row in files[key]['rows']:
                    if row.get('arm') not in (['srkw_specialist', 'transient_specialist'] if independent else [arm]):
                        continue
                    def number(column):
                        value = row.get(column)
                        if value in (None, '', 'nan'):
                            return None
                        value = float(value)
                        if not math.isfinite(value):
                            raise ValueError('Non-finite evaluation metric')
                        return value
                    mean = number('source_day_mean_positive_probability' if independent else 'source_day_mean_p')
                    observed = number('source_day_observed_positive_fraction' if independent else 'source_day_observed_srkw')
                    rows.append({'model': item['id'], 'source': row.get('source', 'Overall'),
                                 'target': row.get('positive_ecotype', 'SRKW / transient'),
                                 'logLoss': number('source_day_log_loss'), 'brier': number('source_day_brier'),
                                 'bias': mean - observed if mean is not None and observed is not None else None,
                                 'records': number('records'), 'dates': number('native_dates'),
                                 'srkw': number('srkw'), 'transient': number('transient'),
                                 'file': key, 'sha256': files[key]['sha256']})
        return {'rows': rows, 'scope': 'Saved known-label evaluation, independent of map date/source filters. '
                'Losses average reports within source/date, dates within source, then sources equally. '
                'Cross-run rankings are descriptive: cohorts, predictors and validation guards can differ.'}

    def observations(self):
        cols = ['event_id', 'source', 'native_date', 'ecotype_detail', 'latitude', 'longitude']
        table, digest = read_bound(token(self.sightings), cols)
        rows = table.to_pylist()
        seen = set()
        for row in rows:
            if row['event_id'] in seen:
                raise ValueError('Duplicate sighting identity')
            seen.add(row['event_id'])
            row['native_date'] = str(row['native_date'])[:10] if row['native_date'] is not None else None
            for key in ('latitude', 'longitude'):
                value = row[key]
                row[key] = float(value) if value is not None and math.isfinite(value) else None
        return {'rows': rows, 'sha256': digest, 'file': str(self.sightings)}

    def weights(self, model):
        item = next((x for x in self.roster() if x['id'] == model), None)
        if item is None:
            raise KeyError(model)
        columns = ['event_id', 'ecotype_detail', item['srkw'], item['transient']]
        signature = token(item['path'])
        table, digest = read_bound(signature, columns)
        metadata, binding = output_receipt(item, digest, signature[3])
        rows, seen = [], set()
        for row in table.to_pylist():
            if row['event_id'] in seen or row['ecotype_detail'].upper() != 'UNKNOWN':
                raise ValueError('Expected unique unknown-report weights')
            seen.add(row['event_id'])
            s, t = probability(row[item['srkw']]), probability(row[item['transient']])
            if item['scope'] == 'conditional' and s is not None and t is not None and abs(s + t - 1) > 1e-6:
                raise ValueError('Conditional weights must sum to one')
            rows.append({'event_id': row['event_id'], 'srkw': s, 'transient': t})
        inputs = metadata.get('inputs', [])
        input_hashes = {item['sha256'] for item in inputs if isinstance(item, dict) and isinstance(item.get('sha256'), str)}
        matches = bool(input_hashes) and self.sightings.exists() and source_digest(token(self.sightings)) in input_hashes
        return {'model': model, 'rows': rows, 'sha256': digest, 'file': str(item['path']),
                'runStatus': metadata.get('status', 'unrecorded'), 'scope': item['scope'],
                'inputs': inputs, 'sightingsSnapshotMatches': matches, 'outputBinding': binding}


def imputation_router(data, models):
    router = APIRouter(prefix='/api/imputation')
    store = ImputationStore(data, models)

    def read(method, *args):
        try:
            return method(*args)
        except KeyError as error:
            raise HTTPException(404, 'Unknown imputation model') from error
        except (OSError, ValueError) as error:
            raise HTTPException(503, str(error)) from error

    @router.get('/catalog')
    def catalog():
        return read(store.catalog)

    @router.get('/fit')
    def fit():
        return read(store.fit)

    observation_lock = Lock()
    cached_observations = None

    def observation_response(request):
        nonlocal cached_observations
        with observation_lock:
            signature = token(store.sightings)
            if cached_observations and cached_observations[0] == signature:
                _, body, etag = cached_observations
            else:
                cached_observations = None
                body = JSONResponse(store.observations()).body
                if token(store.sightings) != signature:
                    raise ValueError('Sightings changed during encoding; refresh to retry.')
                etag = '"' + sha256(body).hexdigest() + '"'
                if len(body) <= 32 * 1024 * 1024:
                    cached_observations = signature, body, etag
        # Gzip can change the wire bytes. Revalidate the shared JSON representation.
        headers = {'Cache-Control': 'private, no-cache', 'ETag': 'W/' + etag, 'Vary': 'Accept-Encoding'}
        validators = [value.strip().removeprefix('W/') for value in request.headers.get('if-none-match', '').split(',')]
        if etag in validators or '*' in validators:
            return Response(status_code=304, headers=headers)
        return Response(body, media_type='application/json', headers=headers)

    @router.get('/observations')
    def observations(request: Request):
        return read(observation_response, request)

    @router.get('/weights')
    def weights(model: str):
        return JSONResponse(read(store.weights, model))

    return router
