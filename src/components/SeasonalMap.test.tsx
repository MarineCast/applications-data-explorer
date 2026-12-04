import { act, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import type { ComponentProps } from 'react';
import type { ForecastRow, MapSlice } from '../data/seasonal';
import SeasonalMap from './SeasonalMap';

type HoverEvent = { features: { properties: { region: string; name?: string } }[]; lngLat: [number, number] };
const events = vi.hoisted(() => new Map<string, (event?: HoverEvent) => void>());

vi.mock('maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url', () => ({ default: '/map-worker.js' }));
vi.mock('maplibre-gl', () => ({
  setWorkerUrl: vi.fn(),
  Map: class {
    getStyle() { return { layers: [] }; }
    getSource() { return { setData: vi.fn() }; }
    addSource() {}
    addLayer() {}
    isMoving() { return false; }
    remove() {}
    on(type: string, ...args: unknown[]) {
      events.set(type, args.at(-1) as (event?: HoverEvent) => void);
      return { unsubscribe: () => events.delete(type) };
    }
  },
  Popup: class {
    content?: HTMLElement;
    setDOMContent(element: HTMLElement) {
      this.content?.remove();
      this.content = element;
      return this;
    }
    setLngLat() { return this; }
    addTo() { document.body.append(this.content!); }
    remove() { this.content?.remove(); }
  },
}));

afterEach(() => {
  vi.unstubAllGlobals();
  events.clear();
});

const row: ForecastRow = {
  model_id: 'A0', region: 'r1', valid_start: '2024-01-01', valid_end: '2024-01-08',
  calendar_days: 7, expected_rate: 0, lower_rate: null, upper_rate: null, expected_count: 0,
  observed_count: null, seasonal_index: null, positive_week_probability: null,
  conditional_positive_count: null, support_group_days: 0, history_years: 5,
  support_status: 'archive_reports_only', coverage_status: 'unknown', value: 0,
};

it('shows the displayed period and metric and clears prior values when the forecast changes', () => {
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
  const data: MapSlice = {
    rows: [row, { ...row, region: 'r2', value: null }],
    geometry: { type: 'FeatureCollection', features: [] },
    scale: [0, 1],
  };
  const props: ComponentProps<typeof SeasonalMap> = {
    data, selected: 'r1', modelId: 'A0', modelName: 'A0 - Baseline', metric: 'expected_rate',
    difference: false, onSelect: vi.fn(), period: '2024-01-01', granularity: 'weekly',
  };
  const hover = (region: string, name?: string) =>
    events.get('mousemove')!({ features: [{ properties: { region, name } }], lngLat: [0, 0] });
  const { rerender, unmount } = render(<SeasonalMap {...props}/>);
  act(() => events.get('load')!());
  expect(screen.getByRole('button',{name:/Map colors · A0 · Expected reporting rate · Week of 2024-01-01/}))
    .toHaveTextContent('A0 · 2024-01-01Expected reporting rate01');

  hover('r1', 'Named region');
  expect(screen.getByRole('tooltip')).toHaveTextContent('Named region');
  expect(screen.getByRole('tooltip')).toHaveTextContent('Week of 2024-01-01 · A0 - Baseline');
  expect(screen.getByRole('tooltip')).toHaveTextContent('Expected reporting rate: 0 report-group-days / calendar day');

  hover('r2');
  expect(screen.getByRole('tooltip')).toHaveTextContent('Region r2');
  expect(screen.getByRole('tooltip')).toHaveTextContent('Expected reporting rate: Unavailable');

  const updated = { ...data, rows: [{ ...row, value: -2 }] };
  rerender(<SeasonalMap {...props} data={updated} granularity="monthly" difference comparisonId="A5"/>);
  expect(screen.queryByRole('tooltip')).not.toBeInTheDocument();
  hover('r1');
  expect(screen.getByRole('tooltip')).toHaveTextContent('Jan 2024 · A0 − A5');
  expect(screen.getByRole('tooltip')).toHaveTextContent('Expected reporting rate: -2 report-group-days / calendar day');

  events.get('mouseleave')!();
  expect(screen.queryByRole('tooltip')).not.toBeInTheDocument();
  unmount();
  expect(events.has('mousemove')).toBe(false);
});
