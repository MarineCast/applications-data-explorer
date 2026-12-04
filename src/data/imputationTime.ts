export type TimeGrain = 'range' | 'daily' | 'weekly' | 'monthly' | 'yearly';
export const DAY = 86400000;
export const dateNumber = (date: string) => Date.parse(date + 'T00:00:00Z') / DAY;
export const dateText = (day: number) => new Date(day * DAY).toISOString().slice(0, 10);
/** Calendar periods in native-date space, clipped to the user's retained window. */
export function timeSlice(cursor: number, grain: TimeGrain, start: number, end: number): [number, number] {
  if (grain === 'range') return [start, end];
  const day = Math.max(start, Math.min(end, cursor));
  const date = new Date(day * DAY);
  let first = day, last = day;
  if (grain === 'weekly') { first = day - (date.getUTCDay() + 6) % 7; last = first + 6; }
  if (grain === 'monthly') {
    first = Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 1) / DAY;
    last = Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 1) / DAY - 1;
  }
  if (grain === 'yearly') {
    first = Date.UTC(date.getUTCFullYear(), 0, 1) / DAY;
    last = Date.UTC(date.getUTCFullYear() + 1, 0, 1) / DAY - 1;
  }
  return [Math.max(start, first), Math.min(end, last)];
}
