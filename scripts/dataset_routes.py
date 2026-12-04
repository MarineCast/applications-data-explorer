"""Dataset-scoped read contract; encodings and scientific validation stay in Reader."""
from copy import deepcopy

DOMAINS = frozenset({'seascape', 'governance', 'human', 'oceanography',
                     'meteorology', 'orca', 'hydrology', 'river-influence', 'viewshed'})
NATIVE_DOMAINS = frozenset({'seascape', 'governance', 'human', 'oceanography'})


def source_prefix(domain):
    return '/local-data/' + ('seascape' if domain in NATIVE_DOMAINS else domain) + '/'


def scoped_catalog(catalog, domain):
    """Rebind asset URLs only. Their content hashes and original bytes do not change."""
    result = deepcopy(catalog)
    prefix = source_prefix(domain)

    def rebind(value):
        if isinstance(value, dict):
            if isinstance(value.get('url'), str) and 'sha256' in value:
                if not value['url'].startswith(prefix):
                    raise ValueError('Unexpected dataset asset namespace')
                value['url'] = f'/api/datasets/{domain}/assets/' + value['url'][len(prefix):]
            for child in value.values():
                rebind(child)
        elif isinstance(value, list):
            for child in value:
                rebind(child)

    rebind(result)
    # Component adapters do not carry the combined Seascape envelope. Describe
    # their actual source status without inventing publication or release evidence.
    if domain in NATIVE_DOMAINS and domain != 'seascape':
        info = result['datasets'][domain]
        result.update(version=2, release=info['release'], artifact=f'{domain} native products',
                      receiptStatus='validated local dataset', publishedAt=info.get('publishedAt', ''),
                      manifestSha256=info.get('manifestSha256', ''),
                      sourceCompleteness=info.get('limitations', ''), resolutions={})
    result['datasetApi'] = {'version': 1, 'domain': domain}
    return result


def dataset_router(response):
    from fastapi import APIRouter, Request
    from fastapi.responses import JSONResponse

    router = APIRouter(prefix='/api/datasets', tags=['datasets'])

    @router.api_route('/{domain}/catalog', methods=['GET', 'HEAD'])
    async def catalog(domain: str):
        if domain not in DOMAINS:
            return JSONResponse({'error': 'Unknown dataset.'}, 404)
        return response(domain, {'path': f'/api/datasets/{domain}/catalog'})

    @router.api_route('/{domain}/product', methods=['GET', 'HEAD'])
    async def product(domain: str, request: Request):
        parameters = dict(request.query_params)
        if (domain != 'seascape' or set(parameters) - {'snapshot', 'product', 'column', 'slice', 'details'}
                or not all(parameters.get(name) for name in ('snapshot', 'product', 'column'))
                or len(parameters.get('snapshot', '')) != 64
                or parameters.get('details', 'false') not in {'true', 'false'}
                or len(request.query_params.multi_items()) != len(parameters)
                or any(len(value) > 300 for value in parameters.values())):
            return JSONResponse({'error': 'Unsupported selected-product request.'}, 400)
        return response(domain, {'path': f'/api/datasets/{domain}/product', **parameters})

    @router.api_route('/{domain}/assets/{asset:path}', methods=['GET', 'HEAD'])
    async def asset(domain: str, asset: str):
        if domain not in DOMAINS or any(part in {'.', '..', ''} for part in asset.split('/')):
            return JSONResponse({'error': 'Unsupported dataset asset.'}, 400)
        return response(domain, {'path': f'/api/datasets/{domain}/assets/{asset}'})

    return router
