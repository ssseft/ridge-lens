import { useState, type FormEvent } from 'react';
import { RouteCandidateCards } from '../../features/analysis/RouteCandidates';
import type {
  RouteAnalysisController,
  RouteResult,
} from '../../features/analysis/routeAnalysis';

const number = new Intl.NumberFormat('ko-KR', { maximumFractionDigits: 1 });
const percent = new Intl.NumberFormat('ko-KR', {
  style: 'percent',
  maximumFractionDigits: 1,
});

function timeInput(value: string) {
  if (!value) return '';
  const date = new Date(value);
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Seoul',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(date);
  const fields = Object.fromEntries(
    parts.map(({ type, value }) => [type, value]),
  );
  return `${fields.year}-${fields.month}-${fields.day}T${fields.hour}:${fields.minute}`;
}

function sunlightText(route: RouteResult) {
  if (route.sunlight.exposureRatio != null)
    return `${percent.format(route.sunlight.exposureRatio)} · 시간 슬롯 평균 근사`;
  const states: Record<string, string> = {
    SPEED_REQUIRED: '속도 입력 필요',
    DEPARTURE_REQUIRED: '출발 시각 입력 필요',
    NO_PINNED_SIMULATION: '고정된 일조 모의일 없음',
    SIMULATION_DATE_MISMATCH: '모의일과 출발일이 다름',
    MISSING_OR_UNVERIFIED_SLOTS: '시간 슬롯 자료 부족',
    INCONSISTENT_SLOTS: '슬롯 분석 조건 불일치',
    UNAVAILABLE: '미산출',
    REFERENCE_ONLY: '참고 비교',
  };
  return states[route.sunlight.status] ?? '자료 없음';
}

function ndviText(route: RouteResult) {
  if (route.ndvi.mean == null) return '미산출';
  return `${route.ndvi.mean.toFixed(3)} · 유효 자료 ${percent.format(route.ndvi.validLengthRatio)}`;
}

function listingStatus(status: string) {
  const labels: Record<string, string> = {
    COMPARABLE: '비교 가능',
    NO_COMPARISON_GROUP: '비교 그룹 선택 필요',
    NO_VERIFIED_ROUTES: '검수 경로 없음',
    INSUFFICIENT_ROUTES: '비교 대상 부족',
    STALE_TOPOLOGY: '등산로 변경으로 재검수 필요',
    SNAPSHOT_TRAIL_MISMATCH: '분석·등산로 버전 불일치',
  };
  return labels[status] ?? '미산출';
}

function metric(
  route: RouteResult,
  key: 'distance' | 'ndvi' | 'valid' | 'time' | 'sun' | 'slope',
) {
  if (key === 'distance') return `${number.format(route.distanceM / 1000)} km`;
  if (key === 'ndvi') return ndviText(route);
  if (key === 'valid') return percent.format(route.ndvi.validLengthRatio);
  if (key === 'time')
    return route.movementMinutes == null
      ? '속도 입력 필요'
      : `${number.format(route.movementMinutes)}분`;
  if (key === 'sun') return sunlightText(route);
  return route.meanSlopeDegrees == null
    ? '검증된 경사 자료 없음'
    : `${number.format(route.meanSlopeDegrees)}°`;
}

export function RouteComparison({
  analysis,
  compareRouteIds,
  onCompareChange,
  onShowMap,
}: {
  analysis: RouteAnalysisController;
  compareRouteIds: string[];
  onCompareChange: (ids: string[]) => void;
  onShowMap: (routeId: string) => void;
}) {
  const [departureDraft, setDepartureDraft] = useState(
    timeInput(analysis.departureAt),
  );
  const [speedDraft, setSpeedDraft] = useState(
    analysis.speedKmh == null ? '' : String(analysis.speedKmh),
  );
  const [inputError, setInputError] = useState('');

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setInputError('');
    const speed = speedDraft.trim() ? Number(speedDraft) : undefined;
    if (speed != null && (!Number.isFinite(speed) || speed <= 0)) {
      setInputError('보행속도는 0보다 큰 숫자로 입력해 주세요.');
      return;
    }
    const departureAt = departureDraft ? `${departureDraft}:00+09:00` : '';
    if (departureAt && !Number.isFinite(Date.parse(departureAt))) {
      setInputError('한국시간 출발 시각을 확인해 주세요.');
      return;
    }
    analysis.applyConditions({ departureAt, speedKmh: speed });
    onCompareChange([]);
  };

  const listing = analysis.listing;
  const routes = listing.status === 'ready' ? listing.data.routes : [];
  const detail =
    analysis.detail.status === 'ready' ? analysis.detail.data : undefined;
  const comparisonRoutes = routes.filter((route) =>
    compareRouteIds.includes(route.routeId),
  );
  const activeGroup = analysis.groups.find(
    (group) => group.groupId === analysis.selectedGroupId,
  );
  const onlyStaleGroups =
    analysis.catalog.status === 'ready' &&
    analysis.catalog.data.groups.length > 0 &&
    analysis.groups.length === 0;

  return (
    <div className="route-comparison-content">
      <section className="analysis-card route-condition-panel">
        <h2>동일 조건 비교</h2>
        <p>
          검수된 경로 그룹과 출발 조건을 선택합니다. 기본 속도와 출발 시각은
          설정하지 않았습니다.
        </p>
        {analysis.catalog.status === 'error' ? (
          <p role="status">등록 경로 그룹을 불러오지 못했습니다.</p>
        ) : analysis.catalog.status === 'idle' ? (
          <p role="status">
            관리자 로그인 후 등록 경로 그룹을 조회할 수 있습니다.
          </p>
        ) : analysis.catalog.status === 'loading' ? (
          <p role="status">등록 경로 그룹을 불러오는 중입니다.</p>
        ) : analysis.groups.length === 0 ? (
          <p role="status">
            {onlyStaleGroups
              ? '등산로 원천 버전이 변경되어 기존 비교 그룹의 경로를 재검수해야 합니다.'
              : '등록된 비교 그룹이 없습니다. 경로 등록·검수 후 다시 확인해 주세요.'}
          </p>
        ) : (
          <>
            <label className="route-condition-field" htmlFor="route-group">
              비교 그룹
              <select
                id="route-group"
                value={analysis.selectedGroupId}
                onChange={(event) => {
                  analysis.selectGroup(event.target.value);
                  analysis.selectRoute(undefined);
                  onCompareChange([]);
                }}
              >
                <option value="">비교 그룹 선택</option>
                {analysis.groups.map((group) => (
                  <option key={group.groupId} value={group.groupId}>
                    {group.label}
                    {group.isDefault ? ' · 기본 그룹' : ''}
                  </option>
                ))}
              </select>
            </label>
            {activeGroup && (
              <p className="route-group-context">
                출발·도착 조건 · {activeGroup.accessCondition}
                {' · 원천 버전 '}
                {activeGroup.topologyVersion}
              </p>
            )}
          </>
        )}
        <form className="route-condition-form" onSubmit={submit}>
          <label className="route-condition-field" htmlFor="route-departure">
            출발 시각 · 한국시간
            <input
              id="route-departure"
              type="datetime-local"
              value={departureDraft}
              onChange={(event) => setDepartureDraft(event.target.value)}
            />
          </label>
          <label className="route-condition-field" htmlFor="route-speed">
            보행속도 · km/h
            <input
              id="route-speed"
              type="number"
              min="0.01"
              step="any"
              inputMode="decimal"
              placeholder="직접 입력"
              value={speedDraft}
              onChange={(event) => setSpeedDraft(event.target.value)}
            />
          </label>
          <button className="button analysis-primary" type="submit">
            조건 적용
          </button>
          {inputError && (
            <p className="route-input-error" role="alert">
              {inputError}
            </p>
          )}
        </form>
        <p className="route-analysis-limit">
          이동시간은 입력한 속도를 적용한 추정치입니다. 잠재 일조는 시간 슬롯
          평균에 기반한 근사값이며 실제 그늘·통행 시간·안전을 뜻하지 않습니다.
        </p>
      </section>

      <RouteCandidateCards
        listing={analysis.listing}
        selectedRouteId={analysis.selectedRouteId}
        recoveryNotice={analysis.recoveryNotice}
        onReload={analysis.reload}
        onSelect={(id) => analysis.selectRoute(id)}
      />

      {listing.status === 'ready' && (
        <section className="analysis-card route-list-panel">
          <header>
            <div>
              <h2>검수 경로 목록</h2>
              <p>
                {listing.data.context.group?.label ?? '비교 그룹 미선택'} ·{' '}
                {listing.data.total}개 경로
                {listing.data.retiredCount > 0 &&
                  ` · 이전 버전 ${listing.data.retiredCount}개 제외`}
              </p>
            </div>
            <span
              className="badge"
              data-tone={
                listing.data.status === 'COMPARABLE' ? 'success' : 'warning'
              }
            >
              {listingStatus(listing.data.status)}
            </span>
          </header>
          {routes.length === 0 ? (
            <p role="status">
              {listingStatus(listing.data.status)}.{' '}
              {listing.data.status === 'NO_COMPARISON_GROUP'
                ? '비교 그룹을 선택해 주세요.'
                : '이 비교 그룹에서 현재 확인 가능한 경로가 없습니다.'}
            </p>
          ) : (
            <div className="route-list">
              {routes.map((route) => (
                <article className="route-list-item" key={route.routeId}>
                  <label>
                    <input
                      type="checkbox"
                      checked={compareRouteIds.includes(route.routeId)}
                      onChange={(event) =>
                        onCompareChange(
                          event.target.checked
                            ? [...compareRouteIds, route.routeId]
                            : compareRouteIds.filter(
                                (id) => id !== route.routeId,
                              ),
                        )
                      }
                    />
                    <span>비교</span>
                  </label>
                  <div className="route-list-summary">
                    <strong>
                      {route.name} · {route.routeVersion}차 버전
                    </strong>
                    <span className="route-ranks">
                      {(
                        [
                          'LOW_SOLAR_ROUTE',
                          'HIGH_SOLAR_ROUTE',
                          'VEGETATION_ROUTE',
                        ] as const
                      ).map((kind) => {
                        const rank = listing.data.cards[kind].rankings.find(
                          (item) => item.routeId === route.routeId,
                        )?.rank;
                        return (
                          <span key={kind}>
                            {kind === 'LOW_SOLAR_ROUTE'
                              ? '일조 낮음'
                              : kind === 'HIGH_SOLAR_ROUTE'
                                ? '일조 높음'
                                : 'NDVI'}{' '}
                            {rank == null ? '미산출' : `${rank}위`}
                          </span>
                        );
                      })}
                    </span>
                    <span>거리 {metric(route, 'distance')}</span>
                    <span>NDVI {metric(route, 'ndvi')}</span>
                    <span>이동 {metric(route, 'time')}</span>
                    <span>잠재 일조 {metric(route, 'sun')}</span>
                    <small>
                      유효 NDVI 자료 길이{' '}
                      {percent.format(route.ndvi.validLengthRatio)}
                    </small>
                  </div>
                  <button
                    type="button"
                    className="button"
                    aria-pressed={analysis.selectedRouteId === route.routeId}
                    onClick={() => analysis.selectRoute(route.routeId)}
                  >
                    상세 보기
                  </button>
                </article>
              ))}
            </div>
          )}
        </section>
      )}

      {comparisonRoutes.length > 0 && (
        <section className="analysis-card route-matrix-panel">
          <h2>선택 경로 지표 비교</h2>
          {comparisonRoutes.length < 2 && (
            <p role="status">
              비교 순위는 서로 다른 검수 경로가 두 개 이상일 때 산출됩니다.
            </p>
          )}
          <div
            className="route-matrix-scroll"
            role="region"
            aria-label="선택 경로 지표 표"
            tabIndex={0}
          >
            <table className="analysis-reference-table">
              <thead>
                <tr>
                  <th scope="col">지표</th>
                  {comparisonRoutes.map((route) => (
                    <th scope="col" key={route.routeId}>
                      {route.name}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {(
                  [
                    ['전체 거리', 'distance'],
                    ['길이 가중 NDVI', 'ndvi'],
                    ['유효 NDVI 자료 길이', 'valid'],
                    ['예상 이동시간', 'time'],
                    ['잠재 일조 노출', 'sun'],
                    ['평균 경사', 'slope'],
                  ] as const
                ).map(([label, key]) => (
                  <tr key={key}>
                    <th scope="row">{label}</th>
                    {comparisonRoutes.map((route) => (
                      <td key={route.routeId}>{metric(route, key)}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {analysis.selectedRouteId && (
        <section
          className="analysis-card route-detail-panel"
          aria-labelledby="route-detail-title"
        >
          <header>
            <div>
              <h2 id="route-detail-title">
                {detail?.route.name ?? '경로 상세'}
              </h2>
              <p>
                목록·지도에는 검수된 구성 구간과 API GeoJSON 순서를 사용합니다.
              </p>
            </div>
            <button
              type="button"
              className="button"
              onClick={() => {
                if (analysis.selectedRouteId)
                  onShowMap(analysis.selectedRouteId);
              }}
            >
              지도에서 보기
            </button>
          </header>
          {analysis.detail.status === 'loading' ? (
            <p role="status">동일 비교 조건의 경로 상세를 불러오는 중입니다.</p>
          ) : analysis.detail.status === 'error' ? (
            <p role="status">
              경로 상세를 불러오지 못했습니다. 목록을 새로 확인해 주세요.
            </p>
          ) : detail ? (
            <>
              <dl className="route-detail-metrics">
                <dt>거리</dt>
                <dd>{metric(detail.route, 'distance')}</dd>
                <dt>길이 가중 NDVI</dt>
                <dd>
                  {metric(detail.route, 'ndvi')} · {detail.route.ndvi.status} ·
                  유효 {number.format(detail.route.ndvi.validLengthM)} m · 품질
                  미확인{' '}
                  {number.format(detail.route.ndvi.unknownQualityLengthM)} m
                </dd>
                <dt>이동시간</dt>
                <dd>
                  {metric(detail.route, 'time')} · 보행속도{' '}
                  {detail.context.speedKmh == null
                    ? '미입력'
                    : `${number.format(detail.context.speedKmh)} km/h`}
                </dd>
                <dt>잠재 일조 노출</dt>
                <dd>
                  {metric(detail.route, 'sun')} · 확인{' '}
                  {detail.route.sunlight.knownMinutes == null
                    ? '자료 없음'
                    : `${number.format(detail.route.sunlight.knownMinutes)}분`}{' '}
                  / 미확인{' '}
                  {detail.route.sunlight.unknownMinutes == null
                    ? '자료 없음'
                    : `${number.format(detail.route.sunlight.unknownMinutes)}분`}
                </dd>
                <dt>평균 경사</dt>
                <dd>{metric(detail.route, 'slope')}</dd>
                <dt>분석 기준</dt>
                <dd>
                  스냅샷 {detail.context.snapshotId} · 집계{' '}
                  {detail.context.aggregationId} · 계산 버전{' '}
                  {detail.context.algorithmVersion}
                </dd>
                <dt>출발·모의 조건</dt>
                <dd>
                  {detail.context.departureAt ?? '출발 시각 미입력'} · 모의일{' '}
                  {detail.context.simulationDate ?? '미확정'}
                </dd>
                <dt>NDVI 품질</dt>
                <dd>
                  {String(
                    detail.context.sourceRefs.ndvi
                      ? '확정 집계 참조'
                      : '자료 없음',
                  )}
                </dd>
              </dl>
              <div
                className="route-members-scroll"
                role="region"
                aria-label="경로 구성 순서"
                tabIndex={0}
              >
                <table className="analysis-reference-table">
                  <thead>
                    <tr>
                      <th scope="col">순서</th>
                      <th scope="col">구간 ID</th>
                      <th scope="col">진행 방향</th>
                      <th scope="col">길이</th>
                    </tr>
                  </thead>
                  <tbody>
                    {detail.members.features.map(({ properties }) => (
                      <tr key={`${properties.seq}/${properties.segmentId}`}>
                        <td>{properties.seq}</td>
                        <td>{properties.segmentId}</td>
                        <td>
                          {properties.direction === 'FORWARD'
                            ? '원천 방향'
                            : '역방향'}
                        </td>
                        <td>{number.format(properties.lengthM)} m</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          ) : (
            <p role="status">목록에서 검수 경로를 선택하세요.</p>
          )}
        </section>
      )}
    </div>
  );
}
