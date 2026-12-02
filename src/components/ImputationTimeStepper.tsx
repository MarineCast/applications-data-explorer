import { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, Play, Pause } from 'lucide-react';
import { dateText, timeSlice, type TimeGrain } from '../data/imputationTime';
interface Props { grain: TimeGrain; window: [number, number]; slice: [number, number]; onGrain: (grain: TimeGrain) => void; onCursor: (day: number) => void }
export default function ImputationTimeStepper({ grain, window: [start, end], slice: [first, last], onGrain, onCursor }: Props) {
  const [playing, setPlaying] = useState(false);
  const [delay, setDelay] = useState(1000);
  useEffect(() => {
    const pauseWhenHidden = () => { if (document.hidden) setPlaying(false); };
    document.addEventListener('visibilitychange', pauseWhenHidden);
    return () => document.removeEventListener('visibilitychange', pauseWhenHidden);
  }, []);
  useEffect(() => {
    if (!playing || grain === 'range' || last >= end) return;
    const timer = window.setTimeout(() => {
      const next = last + 1;
      onCursor(next);
      if (timeSlice(next, grain, start, end)[1] >= end) setPlaying(false);
    }, delay);
    return () => window.clearTimeout(timer);
  }, [playing, delay, grain, start, end, last, onCursor]);
  return <div className="imputation-stepper">
    <label>Step through time <select aria-label="Time grain" value={grain} onChange={e => onGrain(e.target.value as TimeGrain)}>
      <option value="range">Off · full selected range</option><option value="daily">Daily</option><option value="weekly">Weekly</option><option value="monthly">Monthly</option><option value="yearly">Yearly</option>
    </select></label>
    {grain !== 'range' && <><div className="imputation-step-buttons"><button aria-label="Previous period" disabled={first <= start} onClick={() => { setPlaying(false); onCursor(first - 1); }}><ChevronLeft size={16} /></button><button aria-label={playing ? 'Pause animation' : 'Play animation'} aria-pressed={playing} disabled={timeSlice(start, grain, start, end)[1] >= end} onClick={() => { if (!playing && last >= end) onCursor(start); setPlaying(v => !v); }}>{playing ? <Pause size={16} /> : <Play size={16} />}</button><output aria-live={playing ? 'off' : 'polite'}>{dateText(first)}{last !== first && ` → ${dateText(last)}`}</output><button aria-label="Next period" disabled={last >= end} onClick={() => { setPlaying(false); onCursor(last + 1); }}><ChevronRight size={16} /></button></div><label>Speed<select aria-label="Playback speed" value={delay} onChange={e => setDelay(Number(e.target.value))}><option value={2000}>0.5× · 2 sec / step</option><option value={1000}>1× · 1 sec / step</option><option value={500}>2× · 0.5 sec / step</option><option value={250}>4× · 0.25 sec / step</option></select></label><small>Calendar periods{grain === 'weekly' ? ' · Monday–Sunday' : ''}; clipped to your window. Points are not aggregated.</small></>}
  </div>;
}
