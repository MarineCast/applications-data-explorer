import { useEffect, useId, useRef, useState } from 'react';
import type { FormEvent, PointerEvent } from 'react';
import AtlasDialog from './AtlasDialog';
import { periodLabel, type Granularity } from '../data/seasonal';

interface Props {
  periods: string[];
  granularity: Granularity;
  periodName: string;
  selectedIndex: number;
  archiveThrough?: string;
  onSelect: (period: string) => void;
}

export default function SeasonalPeriodSlider({ periods, granularity, periodName, selectedIndex, archiveThrough, onSelect }: Props) {
  const track = useRef<HTMLDivElement>(null);
  const jumpButton = useRef<HTMLButtonElement>(null);
  const jumpId = useId();
  const [jumpOpen, setJumpOpen] = useState(false);
  const [date, setDate] = useState('');
  const [dateUnavailable, setDateUnavailable] = useState(false);
  const [hoveredPeriod, setHoveredPeriod] = useState<string | null>(null);
  const hoveredIndex = hoveredPeriod === null ? -1 : periods.indexOf(hoveredPeriod);
  const previewVisible = hoveredIndex >= 0;
  const last = periods.length - 1;
  const selected = periods[selectedIndex];
  const yearStarts = periods.flatMap((period,index)=>{
    const year = period.slice(0,4);
    return index===0 || !periods[index-1].startsWith(year) ? [{period,index,year}] : [];
  });
  const stopPosition = (index: number) => `${index * 100 / Math.max(1, last)}%`;

  const preview = (event: PointerEvent<HTMLDivElement>) => {
    if (event.pointerType === 'touch' || last < 0 || !track.current) return;
    // Use the dots' bounds so the preview shares the same inset as the slider thumb.
    const { left, width } = track.current.getBoundingClientRect();
    if (!width) return;
    const fraction = Math.min(1, Math.max(0, (event.clientX - left) / width));
    setHoveredPeriod(periods[Math.round(fraction * last)]);
  };

  useEffect(() => {
    if (!previewVisible) return;
    const hideOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setHoveredPeriod(null);
    };
    document.addEventListener('keydown', hideOnEscape);
    return () => document.removeEventListener('keydown', hideOnEscape);
  }, [previewVisible]);

  const closeJump = () => {
    setJumpOpen(false);
    requestAnimationFrame(()=>jumpButton.current?.focus());
  };

  const jumpToDate = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const year = date.slice(0,4);
    const covered = !archiveThrough?.startsWith(year) || date <= archiveThrough;
    const period = covered && periods.filter(start=>start.startsWith(year) && start<=date).at(-1);
    if (!period) {
      setDateUnavailable(true);
      return;
    }
    onSelect(period);
    closeJump();
  };

  return <>
    <div className="seasonal-scrubber-meta">
      <span>{selected && periodLabel(selected,granularity)}</span>
      <span className="seasonal-scrubber-position">
        <span>{selectedIndex+1} / {periods.length}</span>
        <button type="button" className="seasonal-date-jump" ref={jumpButton} aria-haspopup="dialog" onClick={()=>{
          setDate(selected??'');
          setDateUnavailable(false);
          setJumpOpen(true);
        }}>Jump to date</button>
      </span>
    </div>
    <div className="seasonal-scrubber-track" onPointerMove={preview}
      onPointerLeave={()=>setHoveredPeriod(null)} onPointerCancel={()=>setHoveredPeriod(null)}>
      <div ref={track} className="seasonal-period-dots" aria-hidden="true"
        data-density={periods.length>90?'dense':periods.length>30?'medium':'sparse'}>
        {periods.map((period,index)=><span key={period} style={{left:stopPosition(index)}}
          data-year-start={index===0||period.slice(0,4)!==periods[index-1].slice(0,4)}
          data-preview={index===hoveredIndex}/>)}
      </div>
      <input aria-label={`Forecast ${periodName} slider`}
        aria-valuetext={selectedIndex>=0?periodLabel(periods[selectedIndex],granularity):undefined}
        disabled={last<=0} type="range" min={0} max={Math.max(0,last)} value={Math.max(0,selectedIndex)}
        onChange={e=>onSelect(periods[Number(e.target.value)])}/>
      {hoveredIndex>=0&&<div className="seasonal-period-preview">
        <span role="tooltip" className="seasonal-period-tooltip"
          style={{left:`clamp(40px, ${stopPosition(hoveredIndex)}, calc(100% - 40px))`}}>
          {periodLabel(periods[hoveredIndex],granularity)}
        </span>
      </div>}
    </div>
    <div className="seasonal-year-markers" role="group" aria-label="Forecast year markers">
      {yearStarts.map(({period,index,year})=><button type="button" key={year} style={{left:stopPosition(index)}}
        data-edge={index===0?'start':index===last?'end':undefined}
        aria-label={`Jump to ${year}`} aria-current={selected?.startsWith(year)?'true':undefined}
        onClick={()=>onSelect(period)}>{year}</button>)}
    </div>
    {jumpOpen&&<AtlasDialog title="Jump to date" onClose={closeJump}>
      <form className="seasonal-date-jump-form" onSubmit={jumpToDate}>
        <label htmlFor={jumpId}>Forecast date</label>
        <input id={jumpId} type="date" required value={date} aria-invalid={dateUnavailable||undefined}
          aria-describedby={dateUnavailable?`${jumpId}-error`:`${jumpId}-help`}
          onChange={event=>{setDate(event.target.value);setDateUnavailable(false);}}/>
        <p id={`${jumpId}-help`}>Select the forecast {periodName} containing this date.</p>
        {dateUnavailable&&<p id={`${jumpId}-error`} role="alert">Choose a date covered by the selected forecast periods.</p>}
        <button type="submit">Go to date</button>
      </form>
    </AtlasDialog>}
  </>;
}
