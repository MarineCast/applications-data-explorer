import { useState } from 'react';
import { modelLabel, normalizeMapWeights, weightPercent, type MapWeights, type SeasonalModel } from '../data/seasonal';

export default function SeasonalMapWeights({ models, weights, onApply }: {
  models: SeasonalModel[];
  weights: MapWeights;
  onApply: (weights: MapWeights) => void;
}) {
  const [draft, setDraft] = useState<Record<string, string>>({});
  const entered = Object.fromEntries(models.map(({ id }) => [id, draft[id] ?? String(weights[id])]));
  const proposed = Object.fromEntries(Object.entries(entered).map(([id, value]) => [id, value.trim() === '' ? NaN : Number(value)]));
  const normalized = normalizeMapWeights(proposed);
  return <form className="seasonal-map-weights" onSubmit={event => {
    event.preventDefault();
    if (normalized) onApply(proposed);
  }}>
    <p>Each view scales its applicable models to 100%. Use 0 to exclude a model.</p>
    <div className="seasonal-weight-inputs">
      {models.map(model => <label key={model.id} title={modelLabel(model)}>
        <span>{model.id}{normalized && <small aria-hidden="true">{weightPercent.format(normalized[model.id])}</small>}</span>
        <input aria-label={`${model.id} weight`} type="number" min="0" step="any" required value={entered[model.id]}
          onChange={event => setDraft(previous => ({ ...previous, [model.id]: event.target.value }))}/>
      </label>)}
    </div>
    <button type="submit" disabled={!normalized}>Apply weights</button>
    {!normalized && <p role="status">Enter nonnegative weights with at least one above zero.</p>}
  </form>;
}
