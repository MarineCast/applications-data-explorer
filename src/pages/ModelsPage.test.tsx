import { beforeEach, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import ModelsPage from './ModelsPage';
vi.mock('./ImputationPage', () => ({ default: () => <main><h1>Ecotype imputation</h1></main> }));
vi.mock('./SeasonalForecastPage', () => ({ default: ({ view }: {view: string}) =>
  <main><h1>{view === 'grid' ? 'Spatiotemporal reporting activity' : 'Seasonal reporting activity'}</h1></main> }));
beforeEach(() => window.history.replaceState(null, '', '/#models'));
it('starts with imputation and supports switching and history within Models', async () => {
  const user = userEvent.setup();
  render(<ModelsPage />);
  expect(await screen.findByRole('heading', { name: 'Ecotype imputation' })).toBeVisible();
  expect(screen.getByRole('link', { name: 'Imputation' })).toHaveAttribute('aria-current', 'page');
  await user.click(screen.getByRole('link', { name: 'Seasonal Activity' }));
  expect(await screen.findByRole('heading', { name: 'Seasonal reporting activity' })).toBeVisible();
  expect(window.location.hash).toBe('#models?view=forecasts');
  await user.click(screen.getByRole('link', { name: 'Spatiotemporal Activity' }));
  expect(await screen.findByRole('heading', { name: 'Spatiotemporal reporting activity' })).toBeVisible();
  expect(window.location.hash).toBe('#models?view=spatiotemporal');
  expect(screen.getByRole('link', { name: 'Spatiotemporal Activity' })).toHaveAttribute('aria-current', 'page');
  window.history.replaceState(null, '', '/#models?view=forecasts');
  fireEvent.popState(window);
  expect(await screen.findByRole('heading', { name: 'Seasonal reporting activity' })).toBeVisible();
  expect(screen.getByRole('link', { name: 'Seasonal Activity' })).toHaveAttribute('aria-current', 'page');
});
it.each([
  ['imputation', 'Ecotype imputation'],
  ['forecasts', 'Seasonal reporting activity'],
  ['spatiotemporal', 'Spatiotemporal reporting activity'],
])('restores a direct %s link', async (view, heading) => {
  window.history.replaceState(null, '', `/#models?view=${view}`);
  render(<ModelsPage />);
  expect(await screen.findByRole('heading', { name: heading })).toBeVisible();
});
