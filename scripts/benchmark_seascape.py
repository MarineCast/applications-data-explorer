"""Measure fresh local encodings; reference Data in place and clean owned encodings."""
import argparse
import contextlib
import io
import json
from pathlib import Path
import tempfile
from time import perf_counter

from prepare_flat_map import prepare_flat
from prepare_seascape import digest
from seascape_store import Store


def benchmark(source, *, eager=False):
    result = {'source_catalog_sha256': digest(source / 'catalog.json'),
              'scope': 'Single-process wall time, fresh encoding caches; filesystem caches remain warm. Not browser load time.'}
    with tempfile.TemporaryDirectory(prefix='marinecast-seascape-benchmark-') as directory:
        result['temporary_directory'] = directory
        start = perf_counter()
        store = Store(source, Path(directory) / 'selected')
        result['catalog_seconds'] = perf_counter() - start
        result['catalog_bytes'] = len(json.dumps(store.catalog, separators=(',', ':')).encode())
        result['catalog_encoded_assets'] = len(list(store.exporter.blobs.iterdir()))
        result['features'] = len(store.catalog['features'])
        field = next(f for f in store.catalog['features']
                     if f['resolution'] == 6 and f['column'].lower() == 'bathymetry__bathymetry')
        parameters = {'snapshot': store.catalog['manifestSha256'], 'product': field['productId'], 'column': field['column']}
        result['selected_column'] = field['column']
        products = {}
        for details in (False, True):
            name = 'details' if details else 'map'
            start = perf_counter()
            product = store.query(parameters | {'details': str(details).lower()})
            products[name] = product
            result[name] = {'seconds': perf_counter() - start, 'rows': product['rows'], 'columns': len(product['columns']),
                'asset_bytes': sum(store.sizes[b['url']] for b in [product['cells'], *product['columns'].values()])}
        result['retained_selected_bytes'] = store.retained_bytes
        if eager:
            start = perf_counter()
            with contextlib.redirect_stdout(io.StringIO()):
                prepare_flat(source, None, Path(directory) / 'eager')
            result['eager_catalog_seconds'] = perf_counter() - start
            catalog = json.loads((Path(directory) / 'eager/catalog.json').read_text())
            native = catalog['products'][field['productId']]
            if (store.catalog['features'] != catalog['features'] or native['cells']['sha256'] != products['map']['cells']['sha256']
                    or any(native['columns'][column]['sha256'] != binding['sha256'] for column, binding in products['details']['columns'].items())):
                raise ValueError('Selected/eager metadata or asset hash mismatch')
            result['eager_retained_bytes'] = sum(p.stat().st_size for p in (Path(directory) / 'eager').rglob('*') if p.is_file())
            result['parity'] = 'All feature metadata, selected native cells and bathymetry columns match exactly.'
    result['temporary_encodings_cleaned'] = not Path(directory).exists()
    return result


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--seascape', type=Path, required=True, help='Current flat Seascape delivery, read in place')
    parser.add_argument('--eager', action='store_true', help='Also encode the full domain and check exact parity; allow about 300 MB temporary disk')
    args = parser.parse_args()
    print(json.dumps(benchmark(args.seascape.resolve(), eager=args.eager), indent=2))
