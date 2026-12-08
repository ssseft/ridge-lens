import { useEffect, useState } from 'react';

export type RasterAsset = {
  assetId: string;
  observedOn: string;
  qualityStatus: string;
  url: string;
};

type MountainSelection = { id: string };
type AssetResult =
  | { selection: MountainSelection; status: 'error' }
  | { selection: MountainSelection; status: 'ready'; assets: RasterAsset[] };

export function useRasterAssets(selection: MountainSelection | undefined) {
  const [result, setResult] = useState<AssetResult>();

  useEffect(() => {
    if (!selection) return;
    const current = selection;
    const controller = new AbortController();

    async function loadAssets() {
      try {
        const response = await fetch(
          `/api/mountains/${encodeURIComponent(current.id)}/raster-assets?type=NDVI`,
          { signal: controller.signal },
        );
        if (!response.ok) throw new Error('Raster list request failed');
        const assets: RasterAsset[] = await response.json();
        if (!controller.signal.aborted)
          setResult({ selection: current, status: 'ready', assets });
      } catch {
        if (!controller.signal.aborted)
          setResult({ selection: current, status: 'error' });
      }
    }

    void loadAssets();
    return () => controller.abort();
  }, [selection]);

  return result?.selection === selection ? result : undefined;
}

const seasons = ['겨울', '봄', '여름', '가을'];

export function observationLabel(observedOn: string) {
  const month = Number(observedOn.slice(5, 7));
  const season = seasons[Math.floor(month / 3) % seasons.length];
  return `${season} · ${observedOn}`;
}
