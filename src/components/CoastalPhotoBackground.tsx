import { useCallback, useEffect, useRef, useState } from 'react';
import { Pause, Play } from 'lucide-react';
import type { AppTheme } from '../theme/appTheme';
import type { startCoastalCinemagraph } from './coastalPhotoMotion';

type Motion = ReturnType<typeof startCoastalCinemagraph>;
const photos = { light: '/assets/home/salish-sea-preview.png', dark: '/assets/home/salish-sea-night-soft.png' };

function Photo({ theme, paused, enableMotion, onPhotoSettled, onMotionAvailable }: {
  theme: AppTheme; paused: boolean; enableMotion: boolean;
  onPhotoSettled: (theme: AppTheme, settled: boolean) => void;
  onMotionAvailable: (theme: AppTheme, available: boolean) => void;
}) {
  const image = useRef<HTMLImageElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const motion = useRef<Motion | null>(null);
  const pausedRef = useRef(paused);
  const [loaded, setLoaded] = useState(false);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    pausedRef.current = paused;
    motion.current?.setPaused(paused);
  }, [paused]);
  useEffect(() => {
    const surface = canvas.current, img = image.current;
    if (!loaded || !enableMotion || !img || !surface || typeof WebGLRenderingContext === 'undefined') return;
    let disposed = false;
    void import('./coastalPhotoMotion').then(({ startCoastalCinemagraph }) => {
      if (disposed) return;
      motion.current = startCoastalCinemagraph(surface, img, pausedRef.current, theme === 'dark');
      setReady(true);
      onMotionAvailable(theme, true);
    }).catch(() => {
      if (!disposed) onMotionAvailable(theme, false);
    });
    return () => {
      disposed = true;
      motion.current?.dispose();
      motion.current = null;
    };
  }, [enableMotion, loaded, onMotionAvailable, theme]);
  useEffect(() => () => onPhotoSettled(theme, false), [onPhotoSettled, theme]);
  return <>
    <img ref={image} className="coastal-background" src={photos[theme]} alt="" fetchPriority="high" decoding="async" draggable={false}
      onLoad={() => { setLoaded(true); onPhotoSettled(theme, true); }} onError={() => onPhotoSettled(theme, true)} />
    <canvas ref={canvas} className={`coastal-motion ${ready ? 'is-ready' : ''}`} />
  </>;
}

export default function CoastalCinemagraph({ theme = 'light', sweep = false, onSweepComplete }: {
  theme?: AppTheme; sweep?: boolean; onSweepComplete?: () => void;
}) {
  const [paused, setPaused] = useState(() => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? true);
  const [enableMotion, setEnableMotion] = useState(!paused);
  const [settled, setSettled] = useState<Partial<Record<AppTheme, boolean>>>({});
  const onPhotoSettled = useCallback((mode: AppTheme, value: boolean) => {
    setSettled(current => ({ ...current, [mode]: value }));
  }, []);
  const [available, setAvailable] = useState<Partial<Record<AppTheme, boolean>>>({});
  const onMotionAvailable = useCallback((mode: AppTheme, value: boolean) => {
    setAvailable(current => ({ ...current, [mode]: value }));
  }, []);
  useEffect(() => {
    const preference = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    const onPreference = () => {
      setPaused(preference?.matches ?? true);
      if (preference && !preference.matches) setEnableMotion(true);
    };
    preference?.addEventListener('change', onPreference);
    return () => preference?.removeEventListener('change', onPreference);
  }, []);
  const showSweep = sweep && settled[theme];
  const nightVisible = sweep && !showSweep ? theme === 'light' : theme === 'dark';
  const photoProps = { paused, enableMotion, onPhotoSettled, onMotionAvailable };
  return <>
    <div className="coastal-backdrop" aria-hidden="true">
      {(theme === 'light' || sweep) && <Photo theme="light" {...photoProps} />}
      <div className={`coastal-night-layer ${nightVisible ? 'is-night' : ''} ${showSweep ? 'is-sweeping' : ''}`}
        onAnimationEnd={event => {
          if (event.target === event.currentTarget && event.animationName === `coastal-${theme}-from-east`) onSweepComplete?.();
        }}>
        {(theme === 'dark' || sweep) && <Photo theme="dark" {...photoProps} />}
      </div>
    </div>
    {(available[theme] || (!enableMotion && typeof WebGLRenderingContext !== 'undefined')) &&
      <button className="coastal-motion-toggle" onClick={() => { setEnableMotion(true); setPaused(value => !value); }}
        aria-label={paused ? 'Play background animation' : 'Pause background animation'}
        title={paused ? 'Play background animation' : 'Pause background animation'}>
        {paused ? <Play size={15} /> : <Pause size={15} />}
      </button>}
  </>;
}
