import { useEffect, useState } from 'react';

export type TrailCollection = {
  type: 'FeatureCollection';
  sourceVersion?: string;
  features: {
    type: 'Feature';
    id: string;
    geometry: { type: 'LineString'; coordinates: [number, number][] };
    properties: {
      mountainId: string;
      name: string | null;
      lengthM: number;
      difficulty: string | null;
      surface: string | null;
      sourceReferenceDate: string | null;
    };
  }[];
};

export type Trail = TrailCollection['features'][number];

type MountainSelection = { id: string };

type TrailResult =
  | { selection: MountainSelection; status: 'error' }
  | {
      selection: MountainSelection;
      status: 'ready';
      collection: TrailCollection;
    };

export function useTrails(
  selection: MountainSelection | undefined,
): TrailResult | undefined {
  const [result, setResult] = useState<TrailResult>();

  useEffect(() => {
    if (!selection) return;
    const current = selection;
    const controller = new AbortController();

    async function loadTrails() {
      try {
        const response = await fetch(
          `/api/mountains/${encodeURIComponent(current.id)}/trails`,
          { signal: controller.signal },
        );
        if (!response.ok) throw new Error('Trail request failed');
        const collection: TrailCollection = await response.json();
        if (!controller.signal.aborted)
          setResult({ selection: current, status: 'ready', collection });
      } catch {
        if (!controller.signal.aborted)
          setResult({ selection: current, status: 'error' });
      }
    }

    void loadTrails();
    return () => controller.abort();
  }, [selection]);

  return result?.selection === selection ? result : undefined;
}
