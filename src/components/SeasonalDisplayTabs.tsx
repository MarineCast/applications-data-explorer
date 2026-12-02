export type SeasonalDisplay = 'plot' | 'table';

export default function SeasonalDisplayTabs({ id, label, view, onChange }: {
  id: string;
  label: string;
  view: SeasonalDisplay;
  onChange: (view: SeasonalDisplay) => void;
}) {
  return <div className="seasonal-view-tabs seasonal-curve-switch" role="tablist" aria-label={label}>
    {(['plot','table'] as const).map(mode=><button key={mode} type="button" id={`${id}-${mode}`} role="tab"
      aria-selected={view===mode} aria-controls={`${id}-panel`} tabIndex={view===mode?0:-1}
      onClick={()=>onChange(mode)} onKeyDown={event=>{
        if (!['ArrowLeft','ArrowRight','Home','End'].includes(event.key)) return;
        event.preventDefault();
        const next = event.key==='Home' ? 'plot' : event.key==='End' ? 'table' : mode==='plot' ? 'table' : 'plot';
        onChange(next);
        document.getElementById(`${id}-${next}`)?.focus();
      }}>{mode==='plot'?'Plot':'Table'}</button>)}
  </div>;
}
