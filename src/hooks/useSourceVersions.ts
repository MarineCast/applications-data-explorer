import { useEffect, useState } from "react";

/** One subscription for catalog resources; a change invalidates only its owning domain. */
export default function useSourceVersions() {
  const [versions, setVersions] = useState<Record<string, string>>({});
  const [focus, setFocus] = useState(0);
  useEffect(() => {
    if (typeof EventSource === "undefined") return;
    const source = new EventSource("/api/local-data/events");
    const changed = (event: Event) => {
      try {
        const value: unknown = JSON.parse((event as MessageEvent<string>).data);
        if (value && typeof value === "object" && !Array.isArray(value) && Object.values(value).every(item => typeof item === "string")) {
          setVersions(value as Record<string, string>);
        }
      } catch { /* Reconnection sends current versions after malformed transport messages. */ }
    };
    const focused = () => setFocus(value => value + 1);
    source.addEventListener("sources", changed);
    window.addEventListener("focus", focused);
    return () => { source.close(); window.removeEventListener("focus", focused); };
  }, []);
  return { versions, focus };
}
