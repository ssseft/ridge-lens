import { useCallback, useEffect, useState } from 'react';
import { AdminPage, type AdminSection } from '../pages/admin/AdminPage';
import { useAdminSession } from '../features/auth/useAdminSession';
import { HikeComparison } from '../features/comparison/HikeComparison';
import { Inspections } from '../features/inspection/Inspections';
import {
  observationLabel,
  type RasterAsset,
  type Season,
  seasonLabels,
  useRasterAssets,
} from '../features/raster/rasterAssets';
import { SegmentNdviDetails } from '../features/ndvi/SegmentNdvi';
import { useSunlight } from '../features/sunlight/sunlight';
import { TrailMap } from '../features/map/TrailMap';
import { type Trail, useTrails } from '../features/trail/trails';
import { AnalysisDashboard } from '../features/analysis/AnalysisDashboard';
import { RouteCandidateCards } from '../features/analysis/RouteCandidates';
import {
  useSnapshotAnalysis,
  type RankingCardKind,
} from '../features/analysis/snapshotAnalysis';
import { useRouteAnalysis } from '../features/analysis/routeAnalysis';
import { EnvironmentMonitor } from '../features/monitoring/EnvironmentMonitor';
import type { NdviSource } from '../features/monitoring/sources';

import { AnalysisResults } from '../pages/analysis/AnalysisResults';
import { TrailAnalysisPage } from '../pages/analysis/TrailAnalysisPage';
import { TrailComparisonPage } from '../pages/analysis/TrailComparisonPage';
import { AdminLayout } from './layouts/AdminLayout';
import './dashboard.css';

type Mountain = {
  id: string;
  name: string;
  longitude: number;
  latitude: number;
};

type MountainList =
  { status: 'loading' | 'error' } | { status: 'ready'; mountains: Mountain[] };

const hikeHours = Array.from({ length: 24 }, (_, hour) =>
  String(hour).padStart(2, '0'),
);

const lengthFormat = new Intl.NumberFormat('ko-KR', {
  maximumFractionDigits: 1,
  style: 'unit',
  unit: 'meter',
  unitDisplay: 'short',
});

function TrailDetails({
  trail,
  asset,
}: {
  trail: Trail;
  asset: RasterAsset | undefined;
}) {
  const { name, lengthM, difficulty, surface, sourceReferenceDate } =
    trail.properties;
  return (
    <section className="trail-details" aria-labelledby="trail-name">
      <h2 id="trail-name">{name ?? `구간 ${trail.id}`}</h2>
      <dl>
        <dt>길이</dt>
        <dd>{lengthFormat.format(lengthM)}</dd>
        <dt>난이도</dt>
        <dd>{difficulty ?? '자료 없음'}</dd>
        <dt>노면</dt>
        <dd>{surface ?? '자료 없음'}</dd>
        <dt>자료 기준일</dt>
        <dd>{sourceReferenceDate ?? '자료 없음'}</dd>
      </dl>
      {asset && (
        <SegmentNdviDetails
          key={JSON.stringify([
            trail.properties.mountainId,
            trail.id,
            asset.assetId,
            asset.revision,
          ])}
          mountainId={trail.properties.mountainId}
          segmentId={trail.id}
          asset={asset}
        />
      )}
    </section>
  );
}

export function App() {
  const [initialImage, setInitialImage] = useState<NdviSource>();
  const [list, setList] = useState<MountainList>({ status: 'loading' });
  const [mountainRevision, setMountainRevision] = useState(0);
  const [publicationRevision, setPublicationRevision] = useState(0);
  const [selection, setSelection] = useState<{ id: string }>();
  const [selectedTrailId, setSelectedTrailId] = useState<string>();
  const [referenceId, setReferenceId] = useState<string>();
  const [comparisonTrailId, setComparisonTrailId] = useState<string>();
  const [compareRouteIds, setCompareRouteIds] = useState<string[]>([]);
  const selectTrail = useCallback((id: string | undefined) => {
    setSelectedTrailId(id);
    setComparisonTrailId(id);
  }, []);
  const [season, setSeason] = useState<Season>();
  const [selectedAssetId, setSelectedAssetId] = useState<string>();
  const [hikeDate, setHikeDate] = useState('');
  const [hikeHour, setHikeHour] = useState('');
  const [rankingCardChoice, setRankingCardChoice] = useState<RankingCardKind>();
  const [adminSection, setAdminSection] = useState<AdminSection>('overview');
  const admin = useAdminSession();
  const [requestedView, setView] = useState<
    'monitor' | 'map' | 'detail' | 'segments' | 'routes' | 'admin' | 'login'
  >('monitor');
  const view =
    requestedView === 'login'
      ? admin.session
        ? 'monitor'
        : 'admin'
      : requestedView;
  const [mapLayer, setMapLayer] = useState<
    'trails' | 'ndvi' | 'sunlight' | 'ranking'
  >('trails');
  const hikeTime = hikeDate && hikeHour ? `${hikeDate}T${hikeHour}:00` : '';
  const sunlight = useSunlight(selection?.id, hikeTime, publicationRevision);
  const trails = useTrails(selection);
  const rasterAssets = useRasterAssets(
    view === 'monitor' ? undefined : selection,
    publicationRevision,
  );
  const analysis = useSnapshotAnalysis({
    api: admin.api,
    enabled: Boolean(admin.session) && view !== 'monitor',
    mountainId: selection?.id,
    referenceDate: hikeDate,
    hour: hikeDate ? hikeHour : '',
    selectedSegmentId: selectedTrailId,
    publicationRevision,
  });

  useEffect(() => {
    const controller = new AbortController();

    async function loadMountains() {
      try {
        const response = await fetch('/api/mountains', {
          signal: controller.signal,
        });
        if (!response.ok) throw new Error('Mountain list request failed');
        const mountains: Mountain[] = await response.json();
        if (controller.signal.aborted) return;
        setList({ status: 'ready', mountains });
        const initialMountain =
          mountains.find(({ id }) => id === 'gwanaksan') ?? mountains[0];
        setSelection((current) =>
          current && mountains.some(({ id }) => id === current.id)
            ? { id: current.id }
            : initialMountain && { id: initialMountain.id },
        );
      } catch {
        if (!controller.signal.aborted) setList({ status: 'error' });
      }
    }

    void loadMountains();
    return () => controller.abort();
  }, [mountainRevision]);

  const mountains = list.status === 'ready' ? list.mountains : [];
  const mountain = mountains.find(({ id }) => id === selection?.id);
  const assets = rasterAssets?.status === 'ready' ? rasterAssets.assets : [];
  const selectedSeason = season ?? assets.at(-1)?.season;
  const seasonalAssets = assets.filter(
    (asset) => asset.season === selectedSeason,
  );
  // The API orders observations by date, then by asset ID.
  const selectedAsset =
    seasonalAssets.find(({ assetId }) => assetId === selectedAssetId) ??
    seasonalAssets.at(-1);
  const rasterStatus = !mountain
    ? ''
    : !rasterAssets
      ? 'NDVI 관측 목록을 불러오는 중입니다.'
      : rasterAssets.status === 'error'
        ? 'NDVI 관측 목록을 불러오지 못했습니다.'
        : selectedSeason && seasonalAssets.length === 0
          ? `${seasonLabels[selectedSeason]} NDVI 관측 미등록`
          : assets.length === 0
            ? '등록된 NDVI 관측이 없습니다.'
            : '';
  const collection = trails?.status === 'ready' ? trails.collection : undefined;
  const selectedTrail = collection?.features.find(
    ({ id }) => id === selectedTrailId,
  );
  const comparisonTrail = collection?.features.find(
    ({ id }) => id === comparisonTrailId,
  );
  const referenceTrail = collection?.features.find(
    ({ id }) => id === referenceId,
  );
  const readyAnalysis =
    analysis.state.status === 'ready' ? analysis.state : undefined;
  const routeAnalysis = useRouteAnalysis({
    api: admin.api,
    enabled: Boolean(admin.session) && (view === 'map' || view === 'routes'),
    mountainId: selection?.id,
    snapshotId: readyAnalysis?.snapshot.snapshotId,
  });
  const selectedRouteDetail =
    routeAnalysis.detail.status === 'ready'
      ? routeAnalysis.detail.data
      : undefined;
  const selectRoute = routeAnalysis.selectRoute;
  const openRouteDetail = useCallback(
    (routeId: string | undefined) => {
      selectRoute(routeId);
      if (routeId) setView('routes');
    },
    [selectRoute],
  );
  const analysisReady = readyAnalysis !== undefined;
  const pinnedAssetId = readyAnalysis?.snapshot.sourceRefs.ndvi?.assetId;
  const mapAsset = readyAnalysis
    ? pinnedAssetId
      ? assets.find(({ assetId }) => assetId === pinnedAssetId)
      : undefined
    : selectedAsset;
  const snapshotSunlight = readyAnalysis
    ? {
        analysisId:
          readyAnalysis.snapshot.sourceRefs.sunlight?.slots?.[0]?.analysisId ??
          null,
        terrainVersion:
          readyAnalysis.snapshot.sourceRefs.sunlight?.slots?.[0]
            ?.terrainVersion ?? null,
        from:
          readyAnalysis.snapshot.sourceRefs.sunlight?.slots?.[0]?.from ?? '',
        to: readyAnalysis.snapshot.sourceRefs.sunlight?.slots?.[0]?.to ?? '',
        segments: Object.fromEntries(
          readyAnalysis.segments.map((row) => [
            row.segment_id,
            { meanSunMinutes: row.mean_sun_minutes, coverage: row.coverage },
          ]),
        ),
      }
    : undefined;
  const segmentSun =
    selectedTrail && snapshotSunlight?.segments[selectedTrail.id];
  const snapshotGeometryMatches =
    readyAnalysis !== undefined &&
    Boolean(collection) &&
    collection?.sourceVersion ===
      readyAnalysis?.snapshot.sourceRefs.trails?.version &&
    collection?.features.length === readyAnalysis?.summary.totalSegments &&
    collection?.features.every(({ id }) =>
      readyAnalysis?.segments.some((row) => row.segment_id === id),
    );
  const activeCardKind =
    rankingCardChoice ??
    readyAnalysis?.snapshot.defaultFocus ??
    'SNOW_INSPECTION';
  const activeRanking = readyAnalysis?.rankings[activeCardKind];
  const rankingBySegment = new Map(
    activeRanking?.items.map((item) => [item.segmentId, item.rank]) ?? [],
  );
  const trailStatus = !mountain
    ? ''
    : !trails
      ? '등산로를 불러오는 중입니다.'
      : trails.status === 'error'
        ? '등산로를 불러오지 못했습니다.'
        : trails.collection.features.length === 0
          ? '등록된 등산로가 없습니다.'
          : selectedTrail
            ? ''
            : '지도에서 등산로를 선택하면 구간 정보를 볼 수 있습니다.';
  const status = {
    loading: '산 목록을 불러오는 중입니다.',
    error: '산 목록을 불러오지 못했습니다.',
    ready: mountains.length === 0 ? '등록된 산이 없습니다.' : '',
  }[list.status];
  const toMap = () => {
    setInitialImage(undefined);
    setView('monitor');
  };
  const analysisResults = (
    <AnalysisResults
      trails={trails}
      selectedId={view === 'segments' ? comparisonTrail?.id : selectedTrail?.id}
      onSelect={selectTrail}
      sunlight={sunlight?.data}
      segmentOnly={view === 'segments'}
      cardList={view === 'map'}
      sunlightStatus={
        !hikeTime
          ? '일조 조회 시각 선택 필요'
          : !sunlight
            ? '일조 조회 중'
            : !sunlight.data
              ? '일조 조회 실패'
              : !sunlight.data.analysisId
                ? '일조 미산출'
                : '선택 시간의 잠재 직사 일조'
      }
    />
  );
  const hikeLabel = hikeTime
    ? `${hikeDate} ${hikeHour}:00 · 한국시간`
    : '산행 날짜와 시간 선택 필요';
  const openAdmin = (section: AdminSection) => {
    setAdminSection(section);
    setView('admin');
  };
  const openInspection = () => openAdmin('inspection');

  return (
    <AdminLayout
      adminSection={view === 'admin' ? adminSection : undefined}
      signedIn={Boolean(admin.session)}
      sessionPending={admin.pending || admin.session === undefined}
      onAnalysis={toMap}
      onAdmin={openAdmin}
      onLogin={() => setView('login')}
      onLogout={() => {
        if (requestedView === 'login') setView('monitor');
        void admin.logout();
      }}
      analysisOpen={view !== 'map'}
      monitoringOpen={view === 'monitor'}
      loginOpen={view === 'admin' && admin.session === null}
    >
      {view === 'monitor' && (
        <EnvironmentMonitor
          initialImage={initialImage}
          mountains={mountains}
          mountain={mountain}
          collection={collection}
          trailMessage={trailStatus || status}
          api={admin.api}
          signedIn={Boolean(admin.session)}
          sessionPending={admin.pending || admin.session === undefined}
          onLogin={() => setView('login')}
          onMountainChange={(id) => {
            setSelection({ id });
            selectTrail(undefined);
            setReferenceId(undefined);
            setCompareRouteIds([]);
            setRankingCardChoice(undefined);
          }}
        />
      )}
      <div className="analysis-map-view" hidden={view !== 'map'}>
        <aside className="sidebar" aria-label="산행 설정">
          <h1>산별 종합 환경 분석</h1>
          <p>산을 선택하면 등록된 환경 자료를 확인할 수 있습니다.</p>
          <div className="field">
            <label htmlFor="mountain">대상 산</label>
            <div className="select-wrap">
              <select
                id="mountain"
                value={selection?.id ?? ''}
                onChange={(event) => {
                  setSelection({ id: event.target.value });
                  setCompareRouteIds([]);
                  selectTrail(undefined);
                  setReferenceId(undefined);
                  setSeason(undefined);
                  setSelectedAssetId(undefined);
                  setHikeDate('');
                  setHikeHour('');
                  setMapLayer('trails');
                  setRankingCardChoice(undefined);
                }}
                disabled={mountains.length === 0}
                aria-describedby="mountain-status"
              >
                {mountains.length === 0 && <option value="">산 선택</option>}
                {mountains.map(({ id, name }) => (
                  <option key={id} value={id}>
                    {name}
                  </option>
                ))}
              </select>
            </div>
            <div className="status" id="mountain-status" role="status">
              {status}
            </div>
          </div>
          <details className="dashboard-advanced-conditions">
            <summary>고급 분석 조건 · 산행 날짜와 시작 시각</summary>
            <p>
              잠재 일조와 기상 자료의 조회 시점을 지정합니다. 한국시간
              기준입니다.
            </p>
            <div className="dashboard-period">
              <div className="field">
                <label htmlFor="hike-date">산행 날짜 (한국시간)</label>
                <input
                  id="hike-date"
                  type="date"
                  value={hikeDate}
                  onChange={(event) => setHikeDate(event.target.value)}
                  disabled={!mountain}
                />
              </div>
              <div className="field">
                <label htmlFor="hike-time">시작 시각</label>
                <div className="select-wrap">
                  <select
                    id="hike-time"
                    value={hikeHour}
                    onChange={(event) => setHikeHour(event.target.value)}
                    disabled={!mountain}
                  >
                    <option value="">정시 선택</option>
                    {hikeHours.map((hour) => (
                      <option key={hour} value={hour}>
                        {hour}:00
                      </option>
                    ))}
                  </select>
                </div>
                <div className="status" role="status">
                  {mountain &&
                    hikeTime &&
                    (sunlight === undefined
                      ? '잠재 일조 결과를 불러오는 중입니다.'
                      : !sunlight.data
                        ? '잠재 일조 결과를 불러오지 못했습니다.'
                        : !sunlight.data.analysisId
                          ? '이 시간대의 모의 결과가 없습니다.'
                          : '')}
                </div>
              </div>
            </div>
          </details>
          <a
            className="button analysis-primary dashboard-show-results"
            href="#dashboard-results-heading"
          >
            종합 결과 보기
          </a>
          <div className="status" role="status">
            {trailStatus}
          </div>
          <section className="dashboard-mountain" aria-label="산별 자료 현황">
            <header>
              <h2>{mountain?.name ?? '산별 자료 현황'}</h2>
              <span className="badge">
                {selectedSeason
                  ? `NDVI · ${seasonLabels[selectedSeason]}`
                  : '계절 자료 없음'}
              </span>
            </header>
            <p>전체 등산로 분석 요약</p>
            <div className="dashboard-summary">
              <dl>
                <dt>등록 등산로 구간</dt>
                <dd>
                  {collection
                    ? `${collection.features.length}개`
                    : trails?.status === 'error' || list.status === 'error'
                      ? '조회 실패'
                      : '확인 중'}
                </dd>
                <dt>NDVI 관측 영상</dt>
                <dd>
                  {rasterAssets?.status === 'ready'
                    ? `${assets.length}개`
                    : rasterAssets?.status === 'error'
                      ? '조회 실패'
                      : list.status === 'error'
                        ? '조회 실패'
                        : '확인 중'}
                </dd>
                <dt>선택 영상 관측일</dt>
                <dd>
                  {selectedAsset
                    ? observationLabel(selectedAsset)
                    : '자료 없음'}
                </dd>
                <dt>잠재 일조 모의</dt>
                <dd>
                  {!hikeTime
                    ? '시점 미선택'
                    : sunlight === undefined
                      ? '조회 중'
                      : !sunlight.data
                        ? '조회 실패'
                        : sunlight.data.analysisId
                          ? '결과 있음'
                          : '미산출'}
                </dd>
                <dt>분석 시간대</dt>
                <dd>
                  {sunlight?.data?.analysisId
                    ? `${sunlight.data.from.slice(11, 16)}–${sunlight.data.to.slice(11, 16)}`
                    : '미산출'}
                </dd>
              </dl>
            </div>
          </section>
          <section className="dashboard-guidance">
            <h3>현장 상태 확인</h3>
            <p>
              선택한 산의 등산로, NDVI, 잠재 일조 자료를 확인할 수 있습니다.
            </p>
            <span className="badge" data-tone="warning">
              현장 확인 필요
            </span>
            <p>구간을 선택해 현장점검 기록과 분석 근거를 확인하세요.</p>
          </section>
          <fieldset className="layer-selector">
            <legend>지도 레이어</legend>
            <div className="dashboard-layer-unavailable">
              종합 분석 후보 <span>미산출</span>
            </div>
            {(
              [
                ['trails', '등산로 네트워크'],
                ['ndvi', 'NDVI 식생지수'],
                ['sunlight', '잠재 일조'],
                ['ranking', '목적별 상위 후보'],
              ] as const
            ).map(([value, label]) => (
              <label key={value}>
                <input
                  type="radio"
                  name="map-layer"
                  value={value}
                  checked={mapLayer === value}
                  onChange={() => setMapLayer(value)}
                />
                {label}
                <span aria-hidden="true">
                  {value === 'trails'
                    ? '표시 중'
                    : mapLayer === value
                      ? '선택'
                      : '숨김'}
                </span>
              </label>
            ))}
            {mapLayer === 'ndvi' &&
              rasterAssets?.status === 'ready' &&
              !mapAsset && (
                <p>
                  {analysisReady
                    ? '스냅샷에 고정된 NDVI 영상이 현재 공개 자료 목록에 없습니다.'
                    : '선택한 관측 영상이 없습니다.'}
                </p>
              )}
            {analysisReady && !snapshotGeometryMatches && (
              <p role="status">
                등산로 원천 버전이 스냅샷과 달라 순위 색상을 표시하지 않습니다.
              </p>
            )}
            {mapLayer === 'sunlight' &&
              sunlight?.data &&
              !sunlight.data.analysisId && (
                <p>선택한 시간의 일조 모의 결과가 없습니다.</p>
              )}
          </fieldset>
          <section
            className="dashboard-data"
            aria-label="자료 기준 및 비교 범위"
          >
            <h3>자료 기준 및 비교 범위</h3>
            <dl>
              <dt>NDVI 관측일</dt>
              <dd>{selectedAsset?.observedOn ?? '자료 없음'}</dd>
              <dt>영상 품질</dt>
              <dd>
                {selectedAsset?.qualityStatus === 'APPLIED'
                  ? '마스크 적용'
                  : selectedAsset
                    ? '미확인'
                    : '자료 없음'}
              </dd>
              <dt>산행 예정 시각</dt>
              <dd>{hikeTime ? `${hikeDate} ${hikeHour}:00` : '선택 필요'}</dd>
            </dl>
            <details>
              <summary className="button">자료 상세 보기</summary>
              <div className="field">
                <label htmlFor="ndvi-season">NDVI 계절</label>
                <div className="select-wrap">
                  <select
                    id="ndvi-season"
                    value={selectedSeason ?? ''}
                    disabled={rasterAssets?.status !== 'ready'}
                    aria-describedby="ndvi-list-status"
                    onChange={(event) => {
                      setSeason(event.target.value as Season);
                      setSelectedAssetId(undefined);
                    }}
                  >
                    {!selectedSeason && (
                      <option value="" disabled>
                        계절 선택
                      </option>
                    )}
                    {(Object.keys(seasonLabels) as Season[]).map((key) => (
                      <option key={key} value={key}>
                        {seasonLabels[key]}
                        {rasterAssets?.status === 'ready' &&
                          !assets.some((asset) => asset.season === key) &&
                          ' · 미등록'}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="field">
                <label htmlFor="ndvi-observation">NDVI 관측</label>
                <div className="select-wrap">
                  <select
                    id="ndvi-observation"
                    value={selectedAsset?.assetId ?? ''}
                    disabled={seasonalAssets.length === 0}
                    aria-describedby="ndvi-list-status"
                    onChange={(event) => setSelectedAssetId(event.target.value)}
                  >
                    {seasonalAssets.length === 0 && (
                      <option value="">관측 영상 없음</option>
                    )}
                    {seasonalAssets.map((asset) => (
                      <option key={asset.assetId} value={asset.assetId}>
                        {observationLabel(asset)}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="status" id="ndvi-list-status" role="status">
                  {rasterStatus}
                </div>
              </div>
              <section
                className="dashboard-weather"
                aria-label="산 대표 기상 요약"
              >
                {!mountain || !hikeTime ? (
                  <>
                    <h3>산 대표 기상</h3>
                    <p>산과 산행 날짜·시간을 선택하세요.</p>
                  </>
                ) : !trails ? (
                  <>
                    <h3>산 대표 기상</h3>
                    <p role="status">등산로 자료를 불러오는 중입니다.</p>
                  </>
                ) : trails.status === 'error' ? (
                  <>
                    <h3>산 대표 기상</h3>
                    <p role="status">
                      등산로 조회 실패로 기상을 조회할 수 없습니다.
                    </p>
                  </>
                ) : !collection?.features.length ? (
                  <>
                    <h3>산 대표 기상</h3>
                    <p>등록된 구간이 없어 기상을 조회할 수 없습니다.</p>
                  </>
                ) : (
                  <HikeComparison
                    mountainId={mountain.id}
                    segmentId={collection.features[0].id}
                    hikeTime={hikeTime}
                  />
                )}
              </section>
            </details>
          </section>
        </aside>
        <TrailMap
          mountain={mountain}
          collection={collection}
          trailStatus={trailStatus}
          selectedId={selectedTrail?.id}
          rasterAsset={mapAsset}
          sunlight={snapshotSunlight}
          layer={mapLayer}
          rankingBySegment={
            snapshotGeometryMatches ? rankingBySegment : new Map()
          }
          rankingCardKind={
            analysisReady
              ? (readyAnalysis?.snapshot.defaultFocus ?? 'SNOW_INSPECTION')
              : undefined
          }
          rankingStatus={
            snapshotGeometryMatches ? activeRanking?.status : undefined
          }
          routeMembers={selectedRouteDetail?.members}
          routeName={selectedRouteDetail?.route.name}
          selectedRouteId={routeAnalysis.selectedRouteId}
          onSelectRoute={openRouteDetail}
          onSelect={selectTrail}
        />
        <aside className="analysis-panel" aria-label="산별 분석 결과">
          <h2 id="dashboard-results-heading" tabIndex={-1}>
            {mountain
              ? `${mountain.name} 종합 분석 결과`
              : '산별 종합 분석 결과'}
          </h2>
          <p>지도나 목적별 순위 목록에서 구간을 선택해 근거를 확인하세요.</p>
          <div className="dashboard-results-area">
            {view === 'map' && (
              <AnalysisDashboard
                state={analysis.state}
                selectedCard={activeCardKind}
                onCardChange={setRankingCardChoice}
                selectedSegmentId={selectedTrail?.id}
                onSelect={(id) => {
                  if (snapshotGeometryMatches) selectTrail(id);
                }}
                onRetry={analysis.retry}
                onPage={(kind, offset) =>
                  void analysis.loadRankingPage(kind, offset)
                }
              />
            )}
            <button
              className="button"
              type="button"
              onClick={() => setView('routes')}
            >
              등산로 구간 및 경로 비교
            </button>
            {readyAnalysis && (
              <RouteCandidateCards
                listing={routeAnalysis.listing}
                selectedRouteId={routeAnalysis.selectedRouteId}
                recoveryNotice={routeAnalysis.recoveryNotice}
                onReload={routeAnalysis.reload}
                onSelect={openRouteDetail}
              />
            )}
          </div>
          <section
            className="dashboard-data dashboard-evidence"
            aria-label="선택 구간 판단 근거"
          >
            <h3>
              {selectedTrail
                ? `구간 ${selectedTrail.id} · 선택 근거`
                : '선택 구간 · 판단 근거'}
            </h3>
            {selectedTrail ? (
              <>
                <dl>
                  <dt>스냅샷 잠재 일조</dt>
                  <dd>
                    {segmentSun?.meanSunMinutes == null
                      ? '스냅샷 자료 없음'
                      : `${segmentSun.meanSunMinutes.toFixed(1)}분`}
                  </dd>
                  <dt>NDVI 관측일</dt>
                  <dd>
                    {analysisReady
                      ? (readyAnalysis?.snapshot.sourceRefs.ndvi?.observedOn ??
                        '자료 없음')
                      : '분석 스냅샷 확인 중'}
                  </dd>
                  <dt>구간 분석 상태</dt>
                  <dd>
                    {analysis.detail.status === 'ready'
                      ? (analysis.detail.segment.mean_status ?? '미산출')
                      : analysis.detail.status === 'loading'
                        ? '상세 조회 중'
                        : '자료 없음'}
                  </dd>
                </dl>
                {analysis.detail.status === 'ready' && (
                  <dl className="snapshot-segment-metrics">
                    <dt>평균 NDVI</dt>
                    <dd>{analysis.detail.segment.mean_ndvi ?? '자료 없음'}</dd>
                    <dt>NDVI 품질</dt>
                    <dd>
                      {analysis.detail.segment.quality_mask_status ?? '미확인'}
                    </dd>
                    <dt>수치 커버리지</dt>
                    <dd>
                      {analysis.detail.segment.numeric_coverage == null
                        ? '자료 없음'
                        : `${(analysis.detail.segment.numeric_coverage * 100).toFixed(1)}%`}
                    </dd>
                    <dt>잠재 일조 시간창</dt>
                    <dd>
                      {analysis.detail.segment.window_start &&
                      analysis.detail.segment.window_end
                        ? `${analysis.detail.segment.window_start}–${analysis.detail.segment.window_end}`
                        : '고정 시간창 없음'}
                    </dd>
                    <dt>영상 분석 버전</dt>
                    <dd>
                      {String(
                        analysis.detail.segment.ndvi_source.algorithmVersion ??
                          '자료 없음',
                      )}
                    </dd>
                    <dt>산별 평균 비교</dt>
                    <dd>
                      직접 비교 불가 · 참고 평균과 공식 순위 모집단 기준이
                      다릅니다.
                    </dd>
                  </dl>
                )}
                <div className="dashboard-evidence-actions">
                  <button
                    className="button"
                    type="button"
                    onClick={() => setView('detail')}
                  >
                    상세 분석
                  </button>
                  <button
                    className="button analysis-primary"
                    type="button"
                    onClick={openInspection}
                  >
                    현장점검 열기
                  </button>
                </div>
              </>
            ) : (
              <p>지도 또는 결과 목록에서 구간을 선택하세요.</p>
            )}
            {view === 'map' && selectedTrail && (
              <details
                id="segment-evidence"
                className="dashboard-segment-details"
              >
                <summary>구간 자료·점검 이력·비교</summary>
                <TrailDetails trail={selectedTrail} asset={selectedAsset} />
                <section
                  id="segment-inspections"
                  aria-label="선택 구간 점검 이력"
                >
                  <Inspections
                    key={`${selectedTrail.properties.mountainId}/${selectedTrail.id}`}
                    mountain={selectedTrail.properties.mountainId}
                    segment={selectedTrail.id}
                  />
                </section>
                <section className="trail-details" aria-label="비교 구간 선택">
                  {referenceTrail ? (
                    <>
                      <p>
                        A ·{' '}
                        {referenceTrail.properties.name ??
                          `구간 ${referenceTrail.id}`}
                      </p>
                      <p>
                        {referenceId === selectedTrail.id
                          ? '지도 또는 목록에서 B 구간을 선택하세요.'
                          : `B · ${selectedTrail.properties.name ?? `구간 ${selectedTrail.id}`}`}
                      </p>
                      <button
                        type="button"
                        onClick={() => setReferenceId(undefined)}
                      >
                        비교 해제
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setReferenceId(selectedTrail.id)}
                    >
                      이 구간을 A로 지정
                    </button>
                  )}
                  {referenceTrail && !hikeTime && (
                    <p>비교할 산행 날짜와 시간을 선택하세요.</p>
                  )}
                </section>
                {segmentSun && (
                  <section
                    className="trail-details"
                    data-analysis-id={snapshotSunlight?.analysisId ?? undefined}
                  >
                    <h2>잠재 직사 일조</h2>
                    <p>
                      {segmentSun.meanSunMinutes === null
                        ? '이 구간의 유효 셀이 없습니다.'
                        : `평균 ${segmentSun.meanSunMinutes.toFixed(1)}분`}
                    </p>
                    {segmentSun.coverage !== null && (
                      <p>유효 셀 {(segmentSun.coverage * 100).toFixed(1)}%</p>
                    )}
                  </section>
                )}
                {hikeTime && mountain && (
                  <HikeComparison
                    mountainId={mountain.id}
                    segmentId={selectedTrail.id}
                    referenceId={
                      referenceTrail && referenceId !== selectedTrail.id
                        ? referenceId
                        : undefined
                    }
                    hikeTime={hikeTime}
                    assetId={selectedAsset?.assetId}
                    revision={selectedAsset?.revision}
                    season={selectedSeason}
                    sunlight={sunlight?.data}
                  />
                )}
              </details>
            )}
          </section>
        </aside>
      </div>
      {view === 'detail' && selectedTrail && (
        <TrailAnalysisPage
          trail={selectedTrail}
          mountainName={mountain?.name ?? '선택 산'}
          trailCount={collection?.features.length ?? 0}
          hikeTime={hikeTime}
          hikeLabel={hikeLabel}
          asset={selectedAsset}
          season={selectedSeason}
          sunlight={sunlight?.data}
          referenceId={
            referenceTrail && referenceId !== selectedTrail.id
              ? referenceId
              : undefined
          }
          onBack={toMap}
          onInspection={openInspection}
          onCompare={() => setView('segments')}
        />
      )}
      {(view === 'segments' || view === 'routes') && (
        <TrailComparisonPage
          view={view}
          mountainName={mountain?.name ?? '산 선택 필요'}
          hikeTime={hikeTime}
          hikeLabel={hikeLabel}
          asset={selectedAsset}
          season={selectedSeason}
          sunlight={sunlight?.data}
          reference={referenceTrail}
          selected={comparisonTrail}
          chooser={analysisResults}
          onModeChange={setView}
          onBack={toMap}
          onSetReference={() => setReferenceId(comparisonTrail?.id)}
          onRemoveReference={() => setReferenceId(undefined)}
          onRemoveSelected={() => {
            if (selectedTrailId === comparisonTrailId)
              setSelectedTrailId(undefined);
            setComparisonTrailId(undefined);
          }}
          onShowTrail={(trail, target) => {
            setSelectedTrailId(trail.id);
            setView(target);
          }}
          routeAnalysis={routeAnalysis}
          compareRouteIds={compareRouteIds}
          onCompareRoutesChange={setCompareRouteIds}
          onShowRouteOnMap={(routeId) => {
            if (routeAnalysis.selectedRouteId !== routeId)
              routeAnalysis.selectRoute(routeId);
            setView('map');
          }}
        />
      )}
      {view === 'admin' && (
        <AdminPage
          onOpenImage={(id, source) => {
            setSelection({ id });
            selectTrail(undefined);
            setReferenceId(undefined);
            setCompareRouteIds([]);
            setRankingCardChoice(undefined);
            setInitialImage(source);
            setView('monitor');
          }}
          mountains={mountains}
          mountain={mountain?.id}
          segment={selectedTrail?.id}
          page={adminSection}
          onPageChange={setAdminSection}
          admin={admin}
          onBack={toMap}
          onMountainRegistered={() => setMountainRevision((value) => value + 1)}
          onPublicationChanged={() =>
            setPublicationRevision((value) => value + 1)
          }
        />
      )}
    </AdminLayout>
  );
}
