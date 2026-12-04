import { useEffect, useRef, useState } from 'react';
import type { CSSProperties, KeyboardEvent, PointerEvent, RefObject } from 'react';

const WORKSPACE_TOP_INSET = 16;
const VERTICAL_INSETS = ['paddingTop', 'paddingBottom', 'borderTopWidth', 'borderBottomWidth'] as const;
type Axis = 'height' | 'width';
type Size = Record<Axis, number>;
type Limits = { widthReduction: number; heightGrowth: number; availableHeight: number };

interface TimelineElements {
  panel: RefObject<HTMLElement | null>;
  body: RefObject<HTMLDivElement | null>;
}

export default function useSeasonalTimelineResize(enabled: boolean, { panel, body }: TimelineElements) {
  const drag = useRef<{
    pointer: number;
    startX: number;
    startY: number;
    adjustment: Size;
  } | null>(null);
  const [requestedSize, setRequestedSize] = useState<Size>({ height: 0, width: 0 });
  const [bounds, setBounds] = useState<Limits>();

  useEffect(() => {
    const timeline = panel.current;
    const content = body.current;
    const workspace = timeline?.parentElement;
    if (!enabled || !timeline || !content || !workspace) return;

    const measure = () => {
      const box = timeline.getBoundingClientRect();
      const css = getComputedStyle(timeline);
      if (css.position !== 'absolute' || !box.height) return;

      const availableWidth = workspace.clientWidth - parseFloat(css.left) - parseFloat(css.right);
      const minWidth = parseFloat(css.getPropertyValue('--seasonal-timeline-min-width')) || box.width;
      const availableHeight = Math.max(0, Math.floor(box.bottom - workspace.getBoundingClientRect().top - WORKSPACE_TOP_INSET));
      // Only the embedded plot or table consumes the added height.
      const embedded = content.querySelector('.seasonal-chart:not(.seasonal-chart-expanded)');
      const addedHeight = embedded ? parseFloat(css.getPropertyValue('--seasonal-timeline-growth')) || 0 : 0;
      const insets = VERTICAL_INSETS.reduce((sum, key) => sum + (parseFloat(css[key]) || 0), 0);
      const defaultHeight = Math.round(content.getBoundingClientRect().height + insets - addedHeight);
      const widthReduction = Math.max(0, Math.floor(availableWidth - minWidth));
      const heightGrowth = Math.max(0, availableHeight - defaultHeight);
      setBounds(previous =>
        previous?.widthReduction === widthReduction && previous.heightGrowth === heightGrowth && previous.availableHeight === availableHeight
          ? previous : { widthReduction, heightGrowth, availableHeight });
    };

    measure();
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure);
    [workspace, content].forEach(element => observer?.observe(element));
    window.addEventListener('resize', measure);
    return () => {
      drag.current = null;
      observer?.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [enabled, panel, body]);

  const widthReduction = bounds?.widthReduction ?? 0;
  const heightGrowth = bounds?.heightGrowth ?? 0;
  const widthAdjustment = Math.max(-widthReduction, requestedSize.width);
  const heightAdjustment = Math.min(heightGrowth, requestedSize.height);
  const apply = ({ width, height }: Partial<Size>) => {
    setRequestedSize(previous => ({
      width: width === undefined ? previous.width : Math.max(-widthReduction, Math.min(0, width)),
      height: height === undefined ? previous.height : Math.max(0, Math.min(heightGrowth, height)),
    }));
  };
  const reset = () => apply({ width: 0, height: 0 });
  const canResizeWidth = widthReduction > 0;
  const canResize = canResizeWidth || heightGrowth > 0;

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0 || !canResize || drag.current) return;
    event.preventDefault();
    event.currentTarget.focus({ preventScroll: true });
    drag.current = {
      pointer: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      adjustment: { width: widthAdjustment, height: heightAdjustment },
    };
    event.currentTarget.setPointerCapture?.(event.pointerId);
  };
  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const active = drag.current;
    if (!active || active.pointer !== event.pointerId) return;
    // The panel stays anchored at the bottom left.
    apply({
      width: active.adjustment.width + event.clientX - active.startX,
      height: active.adjustment.height + active.startY - event.clientY,
    });
  };
  const stop = (event: PointerEvent<HTMLDivElement>) => {
    if (drag.current?.pointer === event.pointerId) drag.current = null;
  };
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const step = event.shiftKey ? 48 : 16;
    if (event.key === 'Home') reset();
    else if (event.key === 'End') apply({ width: 0, height: heightGrowth });
    else if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
      apply({ width: widthAdjustment + (event.key === 'ArrowRight' ? step : -step) });
    } else if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
      apply({ height: heightAdjustment + (event.key === 'ArrowUp' ? step : -step) });
    } else return;
    event.preventDefault();
  };

  return {
    canResize,
    canResizeWidth,
    sizeReset: {
      enabled: requestedSize.width !== 0 || requestedSize.height !== 0,
      onReset: reset,
    },
    style: {
      '--seasonal-timeline-growth': `${heightAdjustment}px`,
      '--seasonal-timeline-width-adjustment': `${widthAdjustment}px`,
      '--seasonal-timeline-limit': bounds ? `${bounds.availableHeight}px` : undefined,
    } as CSSProperties,
    handle: {
      onPointerDown,
      onPointerMove,
      onPointerUp: stop,
      onPointerCancel: stop,
      onLostPointerCapture: stop,
      onDoubleClick: reset,
      onKeyDown,
    },
  };
}
