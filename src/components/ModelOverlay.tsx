import type { CSSProperties, ReactNode, Ref } from 'react';
import { useLayoutEffect, useRef } from 'react';
import { CalendarRange, ChevronDown, ChevronLeft, SlidersHorizontal } from 'lucide-react';
import './ModelOverlay.css';
export default function ModelOverlay({kind, className, collapsed, onToggle, children, panelRef, style}: {
  panelRef?: Ref<HTMLElement>; style?: CSSProperties;
  kind: 'controls' | 'timeline'; className: string; collapsed: boolean; onToggle: () => void;
  children: ReactNode | ((toggle: ReactNode) => ReactNode);
}) {
  const label = kind === 'controls' ? 'model explorer' : 'timeline';
  const Icon = collapsed ? (kind === 'controls' ? SlidersHorizontal : CalendarRange) : (kind === 'controls' ? ChevronLeft : ChevronDown);
  const id = `model-${kind}-content`;
  const inline = typeof children === 'function';
  const toggleRef = useRef<HTMLButtonElement>(null);
  const restoreToggleFocus = useRef(false);
  useLayoutEffect(() => {
    if (!restoreToggleFocus.current) return;
    restoreToggleFocus.current = false;
    toggleRef.current?.focus({ preventScroll: true });
  }, [collapsed]);
  const toggle = <button ref={toggleRef} type="button" className="model-overlay-toggle"
    aria-label={`${collapsed ? 'Expand' : 'Collapse'} ${label}`} title={`${collapsed ? 'Expand' : 'Collapse'} ${label}`}
    aria-expanded={!collapsed} aria-controls={id} onClick={()=>{
      restoreToggleFocus.current = inline;
      onToggle();
    }}><Icon size={18} aria-hidden="true"/></button>;
  return <section ref={panelRef} style={style} className={`${className} model-overlay ${collapsed ? 'model-overlay-collapsed' : ''}`} aria-label={label}>
    {(!inline||collapsed)&&toggle}
    <div id={id} hidden={collapsed} className="model-overlay-content">{typeof children==='function'?children(collapsed?null:toggle):children}</div>
  </section>;
}
