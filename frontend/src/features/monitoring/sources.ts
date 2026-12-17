export type Season = 'spring' | 'summer' | 'autumn' | 'winter';
export const seasonName: Record<Season, string> = {
  spring: '봄',
  summer: '여름',
  autumn: '가을',
  winter: '겨울',
};

export type NdviSource = {
  assetId: string;
  season: Season;
  seasonYear: number;
  observedOn: string | null;
  sourceVersion: string;
  sha256: string;
  qualityStatus: string;
  publicationStatus: string;
  publicationRevision: number;
  analysisId: string | null;
  algorithmVersion: string | null;
  configHash: string | null;
  rasterUrl: string | null;
  sourceLabel: string | null;
  statsCount: number;
  verifiedStatsCount: number;
  unknownStatsCount: number;
  provider: string | null;
  collection: string | null;
  itemId: string | null;
};

export type MonitoringSources = {
  mountainId: string;
  defaultSeason: { season: Season; seasonYear: number };
  defaultNdviAssetId: string | null;
  suggestedSunlightDate: string | null;
  ndviSources: NdviSource[];
  sunlightDates: { simulationDate: string; publicationStatus: string }[];
};
export type OpenImage = (mountain: string, source: NdviSource) => void;
export function canMap(source: NdviSource) {
  return (
    (source.publicationStatus === 'PUBLISHED' ||
      (source.publicationStatus === 'REFERENCE_ONLY' &&
        source.qualityStatus === 'UNKNOWN')) &&
    !!source.analysisId &&
    !!source.rasterUrl &&
    source.publicationRevision > 0
  );
}
