import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Api } from '../auth/adminApi';

export const rankingCardKinds = [
  'SNOW_INSPECTION',
  'LOW_SOLAR_ROUTE',
  'HIGH_SOLAR_ROUTE',
  'VEGETATION_ROUTE',
] as const;

export type RankingCardKind = (typeof rankingCardKinds)[number];

export type RankingCandidate = {
  segmentId: string;
  lengthM: number;
  value: number;
  rank: number;
  evidence: Record<string, string | number | boolean | null>;
};

export type RankingResponse = {
  snapshotId: string;
  aggregationId: string;
  aggregationVersion: string;
  policyVersion: string;
  cardKind: RankingCardKind;
  targetKind: 'SEGMENT';
  status:
    'READY' | 'REFERENCE_ONLY' | 'BLOCKED' | 'UNAVAILABLE' | 'NOT_COMPUTED';
  reason: string | null;
  rankingBasis: string;
  direction: 'ASC' | 'DESC';
  unit: string;
  totalCount: number;
  eligibleCount: number;
  excludedCount: number;
  notEvaluatedCount: number;
  exclusionReasons: Record<string, number>;
  excludedSegments: { segmentId: string; reasonCode: string }[];
  limit: number;
  offset: number;
  items: RankingCandidate[];
  compositeScore: null;
  policyLimitations: string[];
};

export type MetricRow = {
  segment_id: string;
  length_m: number;
  mean_ndvi: number | null;
  n_target: number | null;
  n_inside: number | null;
  n_numeric: number | null;
  n_valid: number | null;
  numeric_coverage: number | null;
  valid_coverage: number | null;
  mean_status: string | null;
  quality_mask_status: string | null;
  observed_on: string | null;
  ndvi_source: Record<string, unknown>;
  mean_sun_minutes: number | null;
  coverage: number | null;
  window_start: string | null;
  window_end: string | null;
  window_minutes: number | null;
  sunlight_source: Record<string, unknown>;
};

export type AnalysisSnapshot = {
  snapshotId: string;
  mountainId: string;
  mountainName: string;
  referenceDate: string;
  asOf: string;
  season: 'spring' | 'summer' | 'autumn' | 'winter';
  targetSeasonYear: number;
  simulationDate: string | null;
  from: string | null;
  to: string | null;
  status: string;
  policyVersion: string | null;
  defaultFocus: RankingCardKind | null;
  summary: { totalSegments: number; metricStatus: string };
  sourceRefs: {
    trails?: { version?: string; segmentCount?: number; status?: string };
    ndvi?: {
      status?: string;
      reason?: string;
      assetId?: string;
      observedOn?: string;
      sourceSeason?: string;
      sourceSeasonYear?: number;
      targetSeasonYear?: number;
      fallback?: boolean;
      publicationRevision?: number;
      qualityStatus?: string;
      qualityMaskStatus?: string;
      algorithmVersion?: string;
      configHash?: string;
    };
    sunlight?: {
      status?: string;
      reason?: string;
      slots?: {
        from: string;
        to: string;
        status: string;
        analysisId: string | null;
        terrainVersion: string | null;
        segmentCount: number;
      }[];
    };
    weather?: {
      status?: string;
      sourceMappingStatus?: string;
      reason?: string;
    };
  };
  cards: {
    kind: RankingCardKind;
    status: RankingResponse['status'];
    reason: string | null;
    topCandidate: RankingCandidate | null;
    eligibleCount: number;
    totalCount: number;
    rankingBasis: string;
    policyVersion: string;
    targetKind: 'SEGMENT';
  }[];
  createdAt: string;
};

export type SnapshotSummary = {
  snapshotId: string;
  aggregationId: string;
  aggregationVersion: string;
  aggregationStatus: 'READY' | 'NOT_COMPUTED' | string;
  totalSegments: number;
  totalLengthM: number;
  ndvi: {
    numericSegments: number;
    numericLengthM: number;
    numericLengthRatio: number | null;
    lengthWeightedMean: number | null;
    verifiedSegments: number;
    verifiedLengthM: number;
    verifiedLengthWeightedMean: number | null;
    verifiedValueLengthM: number;
    unknownQualitySegments: number;
    unknownQualityLengthM: number;
    qualityFailedSegments: number;
    qualityFailedLengthM: number;
    unavailableSegments: number;
    population: string;
  };
  sunlight: {
    availableSegments: number;
    availableLengthM: number;
    availableLengthRatio: number | null;
    lengthWeightedMeanMinutes: number | null;
    lengthWeightedMeanExposureRatio: number | null;
    status: string;
    window: AnalysisSnapshot['sourceRefs']['sunlight'] extends infer T
      ? T extends { slots?: infer S }
        ? S
        : never
      : never;
  };
  weatherStatus: string;
  terrainStatus: string;
};

type SegmentPage = {
  snapshotId: string;
  aggregationStatus: string;
  total: number;
  limit: number;
  offset: number;
  segments: MetricRow[];
};

export type SnapshotAnalysisState =
  | ({ status: 'idle' | 'auth-required' | 'loading'; error?: string } & {
      queryKey?: string;
    })
  | ({ status: 'error'; error: string } & { queryKey?: string })
  | ({
      status: 'ready';
      snapshot: AnalysisSnapshot;
      summary: SnapshotSummary;
      segments: MetricRow[];
      rankings: Partial<Record<RankingCardKind, RankingResponse>>;
      rankingErrors: Partial<Record<RankingCardKind, string>>;
    } & { queryKey?: string });

export type SnapshotDetailState =
  | ({ status: 'idle' | 'loading' } & { queryKey?: string })
  | ({ status: 'error'; error: string } & { queryKey?: string })
  | ({ status: 'ready'; segment: MetricRow } & { queryKey?: string });

const inFlightCreations = new Map<string, Promise<AnalysisSnapshot>>();

function seoulToday() {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Seoul',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date());
  const value = Object.fromEntries(
    parts.map(({ type, value }) => [type, value]),
  );
  return `${value.year}-${value.month}-${value.day}`;
}

function snapshotContext(referenceDate: string, hour: string) {
  const body: Record<string, string> = { referenceDate };
  if (hour) {
    const start = new Date(`${referenceDate}T${hour}:00:00+09:00`);
    const end = new Date(start.getTime() + 60 * 60 * 1000);
    body.simulationDate = referenceDate;
    body.from = `${referenceDate}T${hour}:00:00+09:00`;
    body.to = `${new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Seoul',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(end)}T${new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Seoul',
      hour: '2-digit',
      hourCycle: 'h23',
    }).format(end)}:00:00+09:00`;
    if (!Number.isFinite(start.getTime()))
      throw new Error('날짜와 시간을 확인해 주세요.');
  }
  return body;
}

function cacheKey(mountainId: string, context: Record<string, string>) {
  return `ridgelens.snapshot.${mountainId}.${JSON.stringify(context)}`;
}

function cachedSnapshotId(key: string) {
  try {
    return sessionStorage.getItem(key) ?? undefined;
  } catch {
    return undefined;
  }
}

function rememberSnapshot(key: string, snapshotId: string) {
  try {
    sessionStorage.setItem(key, snapshotId);
  } catch {
    // The snapshot remains available for this request even when storage is disabled.
  }
}

async function createSnapshotOnce(
  api: Api,
  key: string,
  mountainId: string,
  context: Record<string, string>,
) {
  const existing = inFlightCreations.get(key);
  if (existing) return existing;
  const request = api<AnalysisSnapshot>(
    `/api/admin/mountains/${encodeURIComponent(mountainId)}/analysis-snapshots`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(context),
    },
  ).then((snapshot) => {
    rememberSnapshot(key, snapshot.snapshotId);
    return snapshot;
  });
  inFlightCreations.set(key, request);
  try {
    return await request;
  } finally {
    inFlightCreations.delete(key);
  }
}

function errorMessage(error: unknown) {
  return error instanceof Error
    ? error.message
    : '분석 자료를 불러오지 못했습니다.';
}

export function useSnapshotAnalysis({
  api,
  enabled,
  mountainId,
  referenceDate,
  hour,
  selectedSegmentId,
}: {
  api: Api;
  enabled: boolean;
  mountainId?: string;
  referenceDate: string;
  hour: string;
  selectedSegmentId?: string;
}) {
  const [state, setState] = useState<SnapshotAnalysisState>({ status: 'idle' });
  const [detail, setDetail] = useState<SnapshotDetailState>({ status: 'idle' });
  const [retry, setRetry] = useState(0);
  const sequence = useRef(0);
  const pageRequest = useRef<AbortController | undefined>(undefined);
  const queryContext = useMemo(
    () => snapshotContext(referenceDate || seoulToday(), hour),
    [referenceDate, hour],
  );
  const expectedQueryKey = useMemo(
    () =>
      mountainId ? `${cacheKey(mountainId, queryContext)}:${retry}` : undefined,
    [mountainId, queryContext, retry],
  );
  const visibleState: SnapshotAnalysisState = !enabled
    ? { status: 'auth-required' }
    : !mountainId
      ? { status: 'idle' }
      : state.queryKey === expectedQueryKey
        ? state
        : { status: 'loading' };

  useEffect(() => {
    if (!enabled || !mountainId) return;
    const selectedMountainId = mountainId;
    const controller = new AbortController();
    const requestSequence = ++sequence.current;
    const context = queryContext;
    const key = cacheKey(selectedMountainId, context);
    const stateKey = expectedQueryKey as string;
    const root = '/api/admin/analysis-snapshots/';
    const request = { signal: controller.signal };
    async function load() {
      try {
        let snapshot: AnalysisSnapshot | undefined;
        let snapshotId = cachedSnapshotId(key);
        if (snapshotId) {
          try {
            snapshot = await api<AnalysisSnapshot>(
              `${root}${snapshotId}`,
              request,
            );
          } catch (error) {
            if (!errorMessage(error).includes('(404)')) throw error;
            snapshotId = undefined;
            try {
              sessionStorage.removeItem(key);
            } catch {
              // Ignore unavailable browser storage.
            }
          }
        }
        if (!snapshot) {
          if (controller.signal.aborted) return;
          snapshot = await createSnapshotOnce(
            api,
            key,
            selectedMountainId,
            context,
          );
          snapshotId = snapshot.snapshotId;
        }
        if (controller.signal.aborted) return;

        let summary = await api<SnapshotSummary>(
          `${root}${snapshotId}/summary`,
          request,
        );
        if (summary.aggregationStatus !== 'READY') {
          await api(`${root}${snapshotId}/metrics`, {
            method: 'POST',
            signal: controller.signal,
          });
          summary = await api<SnapshotSummary>(
            `${root}${snapshotId}/summary`,
            request,
          );
        }
        if (summary.aggregationStatus !== 'READY')
          throw new Error('지표 집계가 아직 준비되지 않았습니다.');

        const [updatedSnapshot, page] = await Promise.all([
          api<AnalysisSnapshot>(`${root}${snapshotId}`, request),
          api<SegmentPage>(
            `${root}${snapshotId}/segments?limit=1000&offset=0`,
            request,
          ),
        ]);
        if (page.segments.length !== page.total)
          throw new Error('전체 스냅샷 구간을 불러오지 못했습니다.');

        const rankingResults = await Promise.allSettled(
          rankingCardKinds.map((kind) =>
            api<RankingResponse>(
              `${root}${snapshotId}/rankings?${new URLSearchParams({ cardKind: kind, limit: '10', offset: '0' })}`,
              request,
            ),
          ),
        );
        if (controller.signal.aborted || requestSequence !== sequence.current)
          return;
        const rankings: Partial<Record<RankingCardKind, RankingResponse>> = {};
        const rankingErrors: Partial<Record<RankingCardKind, string>> = {};
        rankingResults.forEach((result, index) => {
          const kind = rankingCardKinds[index];
          if (result.status === 'fulfilled') rankings[kind] = result.value;
          else rankingErrors[kind] = errorMessage(result.reason);
        });
        setState({
          status: 'ready',
          queryKey: stateKey,
          snapshot: updatedSnapshot,
          summary,
          segments: page.segments,
          rankings,
          rankingErrors,
        });
      } catch (error) {
        if (!controller.signal.aborted && requestSequence === sequence.current)
          setState({
            status: 'error',
            error: errorMessage(error),
            queryKey: stateKey,
          });
      }
    }

    void load();
    return () => controller.abort();
  }, [
    api,
    enabled,
    mountainId,
    referenceDate,
    hour,
    retry,
    queryContext,
    expectedQueryKey,
  ]);

  const snapshotId =
    visibleState.status === 'ready'
      ? visibleState.snapshot.snapshotId
      : undefined;
  const detailKey =
    snapshotId && selectedSegmentId
      ? `${snapshotId}/${selectedSegmentId}`
      : undefined;
  const visibleDetail: SnapshotDetailState =
    !enabled || !detailKey
      ? { status: 'idle' }
      : detail.queryKey === detailKey
        ? detail
        : { status: 'loading' };

  useEffect(() => {
    if (!enabled || !snapshotId || !selectedSegmentId) return;
    const controller = new AbortController();
    const currentSnapshotId = snapshotId;
    const currentDetailKey = `${snapshotId}/${selectedSegmentId}`;
    void api<{ snapshotId: string; segment: MetricRow }>(
      `/api/admin/analysis-snapshots/${currentSnapshotId}/segments/${encodeURIComponent(selectedSegmentId)}`,
      { signal: controller.signal },
    )
      .then((response) => {
        if (
          !controller.signal.aborted &&
          response.snapshotId === currentSnapshotId
        )
          setDetail({
            status: 'ready',
            segment: response.segment,
            queryKey: currentDetailKey,
          });
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted)
          setDetail({
            status: 'error',
            error: errorMessage(error),
            queryKey: currentDetailKey,
          });
      });
    return () => controller.abort();
  }, [api, enabled, snapshotId, selectedSegmentId]);

  const loadRankingPage = useCallback(
    async (cardKind: RankingCardKind, offset: number) => {
      if (!snapshotId) return;
      pageRequest.current?.abort();
      const controller = new AbortController();
      pageRequest.current = controller;
      const id = snapshotId;
      try {
        const result = await api<RankingResponse>(
          `/api/admin/analysis-snapshots/${id}/rankings?${new URLSearchParams({ cardKind, limit: '10', offset: String(offset) })}`,
          { signal: controller.signal },
        );
        if (!controller.signal.aborted)
          setState((current) =>
            current.status === 'ready' && current.snapshot.snapshotId === id
              ? {
                  ...current,
                  rankings: { ...current.rankings, [cardKind]: result },
                }
              : current,
          );
      } catch (error) {
        if (!controller.signal.aborted)
          setState((current) =>
            current.status === 'ready' && current.snapshot.snapshotId === id
              ? {
                  ...current,
                  rankingErrors: {
                    ...current.rankingErrors,
                    [cardKind]: errorMessage(error),
                  },
                }
              : current,
          );
      }
    },
    [api, snapshotId],
  );

  return {
    state: visibleState,
    detail: visibleDetail,
    loadRankingPage,
    retry: () => setRetry((value) => value + 1),
  };
}
