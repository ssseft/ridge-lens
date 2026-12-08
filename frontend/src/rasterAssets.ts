import { useEffect, useState } from 'react';

export type RasterAsset = {
  assetId: string;
  revision: number;
  observedOn: string;
  season: Season;
  seasonYear: number;
  source: string | null;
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

export const seasonLabels = {
  spring: '봄',
  summer: '여름',
  autumn: '가을',
  winter: '겨울',
};

export type Season = keyof typeof seasonLabels;

export function observationLabel({
  season,
  seasonYear,
  observedOn,
}: RasterAsset) {
  return `${seasonYear}년 ${seasonLabels[season]} · ${observedOn}`;
}
