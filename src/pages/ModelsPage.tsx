import { lazy, Suspense, useEffect, useState } from 'react';
import { SlidersHorizontal, CalendarRange, Map } from 'lucide-react';
import './ModelsPage.css';
const ImputationPage = lazy(() => import('./ImputationPage'));
const SeasonalForecastPage = lazy(() => import('./SeasonalForecastPage'));
const modelViews = [
  { id: 'imputation', label: 'Imputation', icon: SlidersHorizontal },
  { id: 'forecasts', label: 'Seasonal Activity', icon: CalendarRange },
  { id: 'spatiotemporal', label: 'Spatiotemporal Activity', icon: Map },
] as const;
function selectedView() {
  if (window.location.hash.split('?')[0] === '#forecasts') return 'forecasts';
  const view = new URLSearchParams(window.location.hash.split('?')[1]).get('view');
  return modelViews.find(candidate => candidate.id === view)?.id ?? 'imputation';
}
export default function ModelsPage() {
  const [view, setView] = useState(selectedView);
  useEffect(() => {
    const update = () => setView(selectedView());
    window.addEventListener('hashchange', update);
    window.addEventListener('popstate', update);
    return () => { window.removeEventListener('hashchange', update); window.removeEventListener('popstate', update); };
  }, []);
  return <div className="models-workspace">
    <nav className="models-folder-tabs" aria-label="Model views">
      {modelViews.map(({id,label,icon: Icon})=><a key={id} href={`#models?view=${id}`}
        aria-current={view === id ? 'page' : undefined}>
        <Icon size={17} aria-hidden="true"/><span>{label}</span>
      </a>)}
    </nav>
    <div className="models-folder-content">
      <Suspense fallback={<main className="models-loading" role="status">Opening model explorer…</main>}>
        {view === 'imputation' ? <ImputationPage /> : <SeasonalForecastPage view={view === 'spatiotemporal' ? 'grid' : 'series'}/>}
      </Suspense>
    </div>
  </div>;
}
