import {
  useCallback,
  useEffect,
  useEffectEvent,
  useMemo,
  useState,
} from 'react';
import type { Api } from '../auth/adminApi';

export type RouteCardKind =
  'VEGETATION_ROUTE' | 'LOW_SOLAR_ROUTE' | 'HIGH_SOLAR_ROUTE';

export type RouteResult = {
  routeId: string;
  routeVersion: number;
  name: string;
  distanceM: number;
  ndvi: {
    mean: number | null;
    validLengthM: number;
    validLengthRatio: number;
    unknownQualityLengthM: number;
    status: string;
  };
  movementMinutes: number | null;
  sunlight: {
    exposureMinutes: number | null;
    exposureRatio: number | null;
    knownMinutes: number | null;
    unknownMinutes: number | null;
    status: string;
    windows: {
      segmentId: string;
      from: string;
      to: string;
      overlapMinutes: number;
      exposureMinutes: number;
    }[];
  };
  meanSlopeDegrees: number | null;
};

export type RouteCandidate = {
  routeId: string;
  routeVersion: number;
  value: number;
  rank: number;
};

export type RouteComparison = {
  status: string;
  reason: string | null;
  unit: string;
  totalCount: number;
  eligibleCount: number;
  excludedCount: number;
  topCandidate: RouteCandidate | null;
  rankings: RouteCandidate[];
};

export type RouteListing = {
  context: {
    contextId: string;
    snapshotId: string;
    group: {
      groupId: string;
      label: string;
      startNode: string;
      endNode: string;
      accessCondition: string;
      topologyVersion: string;
    } | null;
    aggregationId: string;
    departureAt: string | null;
    speedKmh: number | null;
    simulationDate: string | null;
    sourceRefs: Record<string, unknown>;
    algorithmVersion: string;
  };
  status: string;
  retiredCount: number;
  total: number;
  cards: Record<RouteCardKind, RouteComparison>;
  routes: RouteResult[];
};

export type RouteCatalogGroup = {
  groupId: string;
  label: string;
  accessCondition: string;
  startNode: string;
  endNode: string;
  topologyVersion: string;
  isDefault: boolean;
  routes: {
    routeId: string;
    name: string;
    routeVersion: number;
    status: string;
  }[];
};

type RouteCatalog = {
  topologyVersion: string;
  groups: RouteCatalogGroup[];
};

type RouteFeature = {
  type: 'Feature';
  geometry: { type: 'LineString'; coordinates: number[][] };
  properties: {
    seq: number;
    segmentId: string;
    direction: 'FORWARD' | 'REVERSE';
    lengthM: number;
    sourceVersion: string;
    entryNode: string;
    exitNode: string;
  };
};

export type RouteDetail = {
  context: RouteListing['context'];
  route: RouteResult;
  members: { type: 'FeatureCollection'; features: RouteFeature[] };
};

export type RouteAnalysisLoadState<T> =
  | { status: 'idle' | 'loading'; key?: string }
  | { status: 'error'; key: string; error: string }
  | { status: 'ready'; key: string; data: T };

const cardKinds: RouteCardKind[] = [
  'LOW_SOLAR_ROUTE',
  'HIGH_SOLAR_ROUTE',
  'VEGETATION_ROUTE',
];

function errorStatus(error: unknown) {
  return error instanceof Error
    ? Number(error.message.match(/\((\d+)\)/)?.[1])
    : 0;
}

export function useRouteAnalysis({
  api,
  enabled,
  mountainId,
  snapshotId,
}: {
  api: Api;
  enabled: boolean;
  mountainId?: string;
  snapshotId?: string;
}) {
  const [catalog, setCatalog] = useState<RouteAnalysisLoadState<RouteCatalog>>({
    status: 'idle',
  });
  const [listing, setListing] = useState<RouteAnalysisLoadState<RouteListing>>({
    status: 'idle',
  });
  const [detail, setDetail] = useState<RouteAnalysisLoadState<RouteDetail>>({
    status: 'idle',
  });
  const [groupChoice, setGroupChoice] = useState<{
    mountainId: string;
    groupId: string;
  }>();
  const [conditionChoice, setConditionChoice] = useState<{
    mountainId: string;
    departureAt: string;
    speedKmh?: number;
  }>();
  const [selected, setSelected] = useState<{
    mountainId: string;
    routeId: string;
  }>();
  const [refresh, setRefresh] = useState(0);
  const [flow, setFlow] = useState({ scope: '', revision: 0 });
  const [recovery, setRecovery] = useState<{
    revision: number;
    routeId?: string;
    stopped: boolean;
  }>();
  const startFlow = useCallback(() => {
    setFlow((current) => ({ ...current, revision: current.revision + 1 }));
  }, []);

  const catalogKey = mountainId ?? '';
  const activeCatalog =
    catalog.status === 'ready' && catalog.key === catalogKey
      ? catalog.data
      : undefined;
  const currentGroups = useMemo(
    () =>
      activeCatalog?.groups.filter(
        (group) => group.topologyVersion === activeCatalog.topologyVersion,
      ) ?? [],
    [activeCatalog],
  );
  const chosenGroup =
    groupChoice && groupChoice.mountainId === mountainId
      ? groupChoice.groupId
      : (currentGroups.find((group) => group.isDefault)?.groupId ?? '');
  const activeConditions =
    conditionChoice?.mountainId === mountainId ? conditionChoice : undefined;
  const departureAt = activeConditions?.departureAt ?? '';
  const speedKmh = activeConditions?.speedKmh;
  const listingParams = new URLSearchParams();
  if (chosenGroup) listingParams.set('groupId', chosenGroup);
  if (departureAt) listingParams.set('departureAt', departureAt);
  if (speedKmh != null) listingParams.set('speedKmh', String(speedKmh));
  const listingQuery = listingParams.toString();
  const scope = JSON.stringify([enabled, mountainId, snapshotId, listingQuery]);
  if (flow.scope !== scope) {
    setFlow({ scope, revision: flow.revision + 1 });
  }
  const activeRecovery =
    recovery?.revision === flow.revision ? recovery : undefined;
  const stopped = activeRecovery?.stopped === true;
  const listingKey = JSON.stringify([
    snapshotId,
    mountainId,
    chosenGroup,
    departureAt,
    speedKmh,
    refresh,
  ]);
  const visibleListing = useMemo(
    () =>
      enabled &&
      (listing.status === 'ready' || listing.status === 'error') &&
      listing.key === listingKey
        ? listing
        : enabled && snapshotId
          ? catalog.status === 'error' && catalog.key === catalogKey
            ? ({
                status: 'error',
                key: listingKey,
                error: catalog.error,
              } as const)
            : ({ status: 'loading', key: listingKey } as const)
          : ({ status: 'idle' } as const),
    [listing, listingKey, enabled, snapshotId, catalog, catalogKey],
  );
  const selectedRouteId =
    selected && selected.mountainId === mountainId
      ? selected.routeId
      : undefined;
  const selectedRoute =
    visibleListing.status === 'ready'
      ? visibleListing.data.routes.find(
          (route) => route.routeId === selectedRouteId,
        )
      : undefined;
  const detailKey = selectedRoute
    ? JSON.stringify([
        listingKey,
        visibleListing.status === 'ready'
          ? visibleListing.data.context.contextId
          : '',
        selectedRoute.routeId,
        selectedRoute.routeVersion,
        flow.revision,
      ])
    : '';
  const visibleDetail =
    (detail.status === 'ready' || detail.status === 'error') &&
    detail.key === detailKey
      ? detail
      : selectedRoute && enabled
        ? ({ status: 'loading', key: detailKey } as const)
        : ({ status: 'idle' } as const);
  const visibleCatalog =
    !enabled || !mountainId
      ? ({ status: 'idle' } as const)
      : catalog.key === catalogKey
        ? catalog
        : ({ status: 'loading', key: catalogKey } as const);
  const selectRoute = useCallback(
    (routeId: string | undefined) => {
      if (!mountainId) return;
      startFlow();
      setSelected(routeId ? { mountainId, routeId } : undefined);
    },
    [mountainId, startFlow],
  );
  const isCurrent = useEffectEvent(
    (key: string, source: 'listing' | 'detail') =>
      enabled && key === (source === 'listing' ? listingKey : detailKey),
  );
  const canLoadListing = useEffectEvent(() => !stopped);
  const recover = useEffectEvent(() => {
    setDetail({ status: 'idle' });
    if (activeRecovery) {
      setRecovery({ ...activeRecovery, stopped: true });
      return false;
    }
    setRecovery({
      revision: flow.revision,
      routeId: selectedRouteId,
      stopped: false,
    });
    setRefresh((value) => value + 1);
    return true;
  });
  const recoveryNotice = stopped
    ? '경로 분석 결과가 다시 변경되었습니다. 경로 새로고침을 눌러 최신 결과를 확인해 주세요.'
    : activeRecovery && visibleListing.status === 'loading'
      ? '경로 분석 결과가 변경되어 최신 목록을 확인하고 있습니다.'
      : activeRecovery?.routeId &&
          visibleListing.status === 'ready' &&
          !visibleListing.data.routes.some(
            ({ routeId }) => routeId === activeRecovery.routeId,
          )
        ? '이전에 선택한 경로는 최신 비교 대상에 없습니다. 목록에서 다른 경로를 선택해 주세요.'
        : undefined;

  useEffect(() => {
    if (!enabled || !mountainId) return;
    const controller = new AbortController();
    const key = mountainId;
    void api<RouteCatalog>(
      `/api/admin/mountains/${encodeURIComponent(key)}/routes`,
      {
        signal: controller.signal,
      },
    )
      .then((data) => {
        if (!controller.signal.aborted)
          setCatalog({ status: 'ready', key, data });
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted)
          setCatalog({ status: 'error', key, error: String(error) });
      });
    return () => controller.abort();
  }, [api, enabled, mountainId]);

  useEffect(() => {
    if (
      !enabled ||
      !snapshotId ||
      !mountainId ||
      !activeCatalog ||
      !canLoadListing()
    )
      return;
    const controller = new AbortController();
    const key = listingKey;
    void api<RouteListing>(
      `/api/admin/analysis-snapshots/${encodeURIComponent(snapshotId)}/routes?${listingQuery}`,
      { signal: controller.signal },
    )
      .then((data) => {
        if (controller.signal.aborted || !isCurrent(key, 'listing')) return;
        setListing({ status: 'ready', key, data });
        setSelected((current) =>
          current?.mountainId === mountainId &&
          data.routes.some((route) => route.routeId === current.routeId)
            ? current
            : undefined,
        );
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted || !isCurrent(key, 'listing')) return;
        if (errorStatus(error) === 409 && recover()) return;
        setListing({ status: 'error', key, error: String(error) });
      });
    return () => controller.abort();
  }, [
    api,
    enabled,
    snapshotId,
    mountainId,
    activeCatalog,
    listingKey,
    listingQuery,
  ]);

  useEffect(() => {
    if (
      !enabled ||
      !snapshotId ||
      !mountainId ||
      stopped ||
      !selectedRoute ||
      visibleListing.status !== 'ready'
    )
      return;
    const controller = new AbortController();
    const key = detailKey;
    const params = new URLSearchParams({
      contextId: visibleListing.data.context.contextId,
      routeVersion: String(selectedRoute.routeVersion),
    });
    const groupId = visibleListing.data.context.group?.groupId;
    if (groupId) params.set('groupId', groupId);
    if (departureAt) params.set('departureAt', departureAt);
    if (speedKmh != null) params.set('speedKmh', String(speedKmh));
    void api<RouteDetail>(
      `/api/admin/analysis-snapshots/${encodeURIComponent(snapshotId)}/routes/${encodeURIComponent(selectedRoute.routeId)}?${params}`,
      { signal: controller.signal },
    )
      .then((data) => {
        if (!controller.signal.aborted && isCurrent(key, 'detail'))
          setDetail({ status: 'ready', key, data });
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted || !isCurrent(key, 'detail')) return;
        if (errorStatus(error) === 409 && recover()) return;
        setDetail({ status: 'error', key, error: String(error) });
      });
    return () => controller.abort();
  }, [
    api,
    enabled,
    snapshotId,
    mountainId,
    selectedRoute,
    visibleListing,
    detailKey,
    departureAt,
    speedKmh,
    stopped,
  ]);

  return {
    catalog: visibleCatalog,
    groups: currentGroups,
    selectedGroupId: chosenGroup,
    selectGroup: (groupId: string) =>
      mountainId && setGroupChoice({ mountainId, groupId }),
    departureAt,
    speedKmh,
    applyConditions: (next: { departureAt: string; speedKmh?: number }) => {
      if (!mountainId) return;
      startFlow();
      setConditionChoice({ mountainId, ...next });
    },
    listing: visibleListing,
    selectRoute,
    selectedRouteId,
    detail: visibleDetail,
    recoveryNotice,
    reload: () => {
      startFlow();
      setRefresh((value) => value + 1);
    },
    cardKinds,
  };
}

export type RouteAnalysisController = ReturnType<typeof useRouteAnalysis>;
