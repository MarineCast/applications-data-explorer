"""Read immutable local forecast bundles produced by the OrcaCast seasonal workflow."""

from hashlib import sha256
from io import BytesIO
import json
import re

import pandas as pd

SCHEMA = 'orcacast.app_seasonal_forecasts.v1'


def directory(root, run):
    parent = root / 'app-forecasts'
    if not re.fullmatch(r'[A-Za-z0-9][A-Za-z0-9_-]{0,95}', run):
        raise KeyError('Unknown forecast bundle')
    folder = parent / run
    if parent.is_symlink() or folder.is_symlink() or not folder.is_dir():
        raise KeyError('Unknown forecast bundle')
    return folder


def manifest(folder):
    path = folder / 'manifest.json'
    if path.is_symlink():
        raise ValueError('Invalid generated forecast manifest')
    data = json.loads(path.read_bytes())
    if data.get('schema') != SCHEMA or data.get('status') != 'complete':
        raise ValueError('Incomplete generated forecast bundle')
    return data


def artifact(folder, name, receipt):
    path = folder / name
    if path.is_symlink():
        raise ValueError('Unsafe generated forecast artifact')
    data = path.read_bytes()
    if sha256(data).hexdigest() != receipt['artifacts'][name]:
        raise ValueError('Generated forecast checksum mismatch')
    return BytesIO(data)


def bundles(root):
    parent = root / 'app-forecasts'
    if not parent.exists():
        return {'runs': []}
    if parent.is_symlink():
        raise ValueError('Unsafe generated forecast root')
    rows, unavailable = [], []
    for folder in parent.iterdir():
        if folder.name.startswith('.') or not folder.is_dir():
            continue
        try:
            receipt = manifest(directory(root, folder.name))
            rows.append(
                dict(
                    id=folder.name,
                    generated=receipt['generated_at_utc'],
                    issue=receipt['requested_issue'],
                    through=receipt['archive_observations']['through'],
                    year=receipt['year'],
                )
            )
        except (OSError, KeyError, TypeError, ValueError):
            unavailable.append(folder.name)
    return {
        'runs': sorted(rows, key=lambda row: row['generated'], reverse=True),
        'unavailable': sorted(unavailable),
    }


def models(root, run, channel):
    folder = directory(root, run)
    receipt = manifest(folder)
    table = pd.read_csv(artifact(folder, 'models.csv', receipt))
    return {'models': table[table.channel.eq(channel)].to_dict('records')}


def series(root, run, channel, family, model, grain, scope, region=None):
    folder = directory(root, run)
    receipt = manifest(folder)
    filters = [
        ('channel', '=', channel),
        ('family', '=', family),
        ('model_id', '=', model),
        ('granularity', '=', grain),
        ('scope', '=', scope),
    ]
    table = pd.read_parquet(artifact(folder, 'forecasts.parquet', receipt), filters=filters)
    regions = sorted(table.region.unique().tolist())
    if not regions or region is not None and region not in regions:
        raise KeyError('Unknown generated series')
    selected = region or regions[0]
    rows = table[table.region.eq(selected)].sort_values('valid_start').copy()
    if rows[['valid_start', 'valid_end']].duplicated().any() or not (rows.valid_end > rows.valid_start).all():
        raise ValueError('Invalid target intervals')
    for date_field in ('valid_start', 'valid_end', 'data_through'):
        rows[date_field] = rows[date_field].dt.strftime('%Y-%m-%d')
    return {
        'regions': regions,
        'region': selected,
        'rows': json.loads(rows.to_json(orient='records', double_precision=15)),
    }
