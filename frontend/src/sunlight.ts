import { useEffect, useState } from 'react';

export type SunlightWindow = {
  analysisId: string | null;
  terrainVersion: string | null;
  from: string;
  to: string;
  segments: Record<
    string,
    { meanSunMinutes: number | null; coverage: number | null }
  >;
};

export function useSunlight(mountainId: string | undefined, hikeTime: string) {
  const from = hikeTime ? new Date(hikeTime + ':00+09:00') : undefined;
  const path =
    mountainId && from && Number.isFinite(from.getTime())
      ? '/api/mountains/' +
        encodeURIComponent(mountainId) +
        '/trails/sunlight?' +
        new URLSearchParams({
          from: from.toISOString(),
          to: new Date(from.getTime() + 3600000).toISOString(),
        })
      : undefined;
  const [result, setResult] = useState<{
    path: string;
    data?: SunlightWindow;
  }>();

  useEffect(() => {
    if (!path) return;
    const request = path;
    const controller = new AbortController();
    async function load() {
      try {
        const response = await fetch(request, { signal: controller.signal });
        if (!response.ok) throw new Error('Sunlight request failed');
        const data: SunlightWindow = await response.json();
        if (!controller.signal.aborted) setResult({ path: request, data });
      } catch {
        if (!controller.signal.aborted) setResult({ path: request });
      }
    }
    void load();
    return () => controller.abort();
  }, [path]);

  return path && result?.path === path ? result : undefined;
}
