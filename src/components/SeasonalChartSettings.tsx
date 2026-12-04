import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { Settings, X } from 'lucide-react';

export default function SeasonalChartSettings({ children, align = 'start' }: { children: ReactNode; align?: 'start' | 'end' }) {
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const popup = useRef<HTMLDivElement>(null);
  const id = useId();

  useLayoutEffect(() => {
    const button = trigger.current;
    const panel = popup.current;
    if (!open || !button || !panel) return;

    // Use the top layer so the panel can open above the scrollable timeline.
    panel.showPopover?.();
    const timeline = button.closest('.seasonal-timeline');
    const embedded = !button.closest('.seasonal-chart-expanded');
    const place = () => {
      const anchor = button.getBoundingClientRect();
      const topEdge = embedded && timeline ? timeline.getBoundingClientRect().top : anchor.top;
      const above = topEdge - 20;
      const below = window.innerHeight - anchor.bottom - 20;
      const height = panel.offsetHeight;
      const preferredTop = above >= height || above >= below ? topEdge - height - 8 : anchor.bottom + 8;

      const left = align === 'end' ? anchor.right - panel.offsetWidth : anchor.left;
      panel.style.left = `${Math.max(12, Math.min(left, window.innerWidth - panel.offsetWidth - 12))}px`;
      panel.style.top = `${Math.max(12, Math.min(preferredTop, window.innerHeight - height - 12))}px`;
    };
    place();
    const observer = typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(place);
    observer?.observe(panel);
    if (timeline) observer?.observe(timeline);
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
    panel.querySelector('button')?.focus({ preventScroll: true });
    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', place, true);
    };
  }, [open, align]);

  useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent) => {
      if (event.target instanceof Node && !popup.current?.contains(event.target) && !trigger.current?.contains(event.target)) {
        setOpen(false);
      }
    };
    document.addEventListener('pointerdown', outside);
    return () => document.removeEventListener('pointerdown', outside);
  }, [open]);

  const close = () => {
    setOpen(false);
    trigger.current?.focus({ preventScroll: true });
  };

  return <>
    <button type="button" className="seasonal-chart-settings-trigger" ref={trigger}
      title="Forecast settings" aria-label={align==='end'?'More settings':'Forecast settings'} aria-haspopup="dialog" aria-expanded={open}
      aria-controls={open ? id : undefined} onClick={()=>setOpen(!open)} onKeyDown={event=>{
        if (open && event.key==='Escape') {
          event.preventDefault();
          close();
        }
      }}>
      <Settings size={15} aria-hidden="true"/>{align==='end'&&<span>More settings</span>}
    </button>
    {open&&<div ref={popup} popover="manual" id={id} className="seasonal-chart-settings"
      role="dialog" aria-labelledby={`${id}-heading`} onBlur={event=>{
        if (event.relatedTarget && event.relatedTarget!==trigger.current && !event.currentTarget.contains(event.relatedTarget)) {
          setOpen(false);
        }
      }} onKeyDown={event=>{
        if (event.key==='Escape' && !event.defaultPrevented) {
          event.preventDefault();
          close();
        }
      }}>
      <header>
        <h2 id={`${id}-heading`}>Forecast settings</h2>
        <button type="button" aria-label="Close forecast settings" onClick={close}><X size={16} aria-hidden="true"/></button>
      </header>
      {children}
    </div>}
  </>;
}
