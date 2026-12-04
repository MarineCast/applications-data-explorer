export interface Observation { event_id: string; source: string; native_date: string | null; ecotype_detail: string; latitude: number | null; longitude: number | null }
export interface Weight { event_id: string; srkw: number | null; transient: number | null }
export interface ImputationModel { id: string; name: string; family: string; run: string; scope: 'conditional' | 'independent' }
export interface WeightResult { model: string; rows: Weight[]; sha256: string; file: string; scope: string; runStatus: string; sightingsSnapshotMatches?: boolean; outputBinding: 'verified' | 'unrecorded' }
export type Focus = 'both' | 'srkw' | 'transient' | 'uncertain';
export const colors = { srkw: '#007f91', transient: '#d66a32', uncertain: '#9169b1', unknown: '#7c8991', other: '#b0a26c' };
export function category(row: Observation, weight?: Weight) {
  if (row.ecotype_detail === 'SRKW') return 'srkw';
  if (row.ecotype_detail === 'TRANSIENT') return 'transient';
  if (row.ecotype_detail !== 'UNKNOWN') return 'other';
  if (weight?.srkw == null || weight.transient == null) return 'unknown';
  // Both-high and both-low specialist outputs also represent unresolved assignments.
  if ((weight.srkw >= .4 && weight.srkw <= .6) || (weight.transient >= .4 && weight.transient <= .6) || (weight.srkw > .6) === (weight.transient > .6)) return 'uncertain';
  return weight.srkw > weight.transient ? 'srkw' : 'transient';
}
export async function fetchImputation<T>(path: string, signal: AbortSignal): Promise<T> {
  const response = await fetch(`/api/imputation/${path}`, { signal });
  if (!response.ok) throw new Error(`Imputation data unavailable (${response.status}). Check the local API and retained outputs.`);
  return response.json();
}
