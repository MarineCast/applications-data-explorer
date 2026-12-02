import type { SeascapeLayer } from "../data/seascape";

/** A pending qualifier is a loading state, not unknown source support. */
export default function FeatureDetailsStatus({ layer, error, onRetry }: {
  layer?: SeascapeLayer;
  error?: string;
  onRetry: () => void;
}) {
  if (!layer?.qualifiersPending) return null;
  return error ? <div role="alert" className="source-note">
    Original row qualifiers could not be loaded. {error} <button className="button" onClick={onRetry}>Retry details</button>
  </div> : <p role="status" className="source-note">Loading original row qualifiers…</p>;
}
