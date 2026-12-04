import { useEffect, useRef, useState } from "react";
import { isRiverInfluenceFeature, riverInfluenceLayer } from "../data/riverInfluence";
import { loadMeteorologyLayer } from "../data/meteorology";
import { loadSeascapeLayer } from "../data/seascape";
import type { SeascapeCatalog, SeascapeFeature, SeascapeLayer } from "../data/seascape";

export default function useFeatureLayer(
  catalog: SeascapeCatalog | undefined,
  field: SeascapeFeature | undefined,
  slice?: string,
  details = false,
) {
  const [state, setState] = useState<{
    layer?: SeascapeLayer;
    error?: string;
    field?: SeascapeFeature;
    slice?: string;
    details?: boolean;
  }>({});
  const [attempt, setAttempt] = useState(0);
  const loaded = useRef<{ catalog: SeascapeCatalog; field: SeascapeFeature; slice?: string; attempt: number; layer: SeascapeLayer } | undefined>(undefined);
  useEffect(() => {
    const previous = loaded.current;
    if (previous?.catalog === catalog && previous?.field === field && previous?.slice === slice && previous?.attempt === attempt &&
        (!details || !previous.layer.qualifiersPending)) {
      setState(current => current.layer === previous.layer && !current.error ? current : {
        layer: previous.layer, field, slice, details,
      });
      return;
    }
    let active = true;
    const controller = new AbortController();
    if (catalog && field)
      (isRiverInfluenceFeature(field) ? Promise.resolve().then(()=>riverInfluenceLayer(catalog,field,slice?JSON.parse(slice):undefined)) : field.dataset === "meteorology" ? loadMeteorologyLayer(catalog, field, slice, controller.signal) : loadSeascapeLayer(catalog, field, slice, { details, signal: controller.signal }))
        .then((layer) => {
          if (active) {
            loaded.current = { catalog, field, slice, attempt, layer };
            setState({ layer, field, slice, details });
          }
        })
        .catch((error) => {
          if (active && !controller.signal.aborted) setState(previous => ({ layer: previous.field === field && previous.slice === slice ? previous.layer : undefined, error: String(error.message), field, slice, details }));
        });
    return () => {
      active = false;
      controller.abort();
    };
  }, [catalog, field, slice, attempt, details]);
  const current = state.layer?.field === field && state.slice === slice;
  const failed = state.field === field && state.slice === slice && state.details === details ? state.error : undefined;
  return {
    // Preserve the basemap between weather frames. Its legend keeps the displayed
    // day's date until the requested complete native frame replaces it atomically.
    layer: current || (field?.dataset === "meteorology" && state.layer?.field === field) ? state.layer : undefined,
    loading: Boolean(catalog && field && !current && !failed),
    detailsLoading: Boolean(current && details && state.layer?.qualifiersPending && !failed),
    error: current && details ? undefined : failed,
    detailsError: current && details ? failed : undefined,
    retry: () => {
      setState(previous => ({ ...previous, error: undefined }));
      setAttempt((a) => a + 1);
    },
  };
}
