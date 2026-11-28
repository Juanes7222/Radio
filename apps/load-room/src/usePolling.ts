import { useEffect, useState } from "react";
import { api, errorMessage } from "./api";

export function usePolling<T>(path: string, automatic: boolean, nextInterval?: (data: T) => number) {
  const [result, setResult] = useState<{ data?: T; error?: string }>({});
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    if (!automatic) return;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    async function refresh() {
      let interval = 2_000;
      try {
        const data = await api<T>(path, { signal: controller.signal });
        if (!controller.signal.aborted) setResult({ data });
        interval = nextInterval?.(data) ?? interval;
      } catch (error) {
        if (!controller.signal.aborted) setResult((previous) => ({ ...previous, error: errorMessage(error) }));
      }
      if (!controller.signal.aborted) timer = setTimeout(refresh, interval);
    }
    void refresh();
    return () => { controller.abort(); clearTimeout(timer); };
  }, [path, automatic, nextInterval, revision]);
  return { ...result, update(data: T) { setResult({ data }); setRevision((value) => value + 1); } };
}
