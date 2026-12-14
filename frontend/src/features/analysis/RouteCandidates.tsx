import type {
  RouteAnalysisLoadState,
  RouteCardKind,
  RouteListing,
} from './routeAnalysis';

const labels: Record<RouteCardKind, string> = {
  VEGETATION_ROUTE: '식생 풍부 경로',
  LOW_SOLAR_ROUTE: '잠재 일조 노출 낮은 경로',
  HIGH_SOLAR_ROUTE: '잠재 일조 노출 높은 경로',
};

function reasonLabel(reason: string | null) {
  if (!reason) return '비교 가능';
  const reasons: Record<string, string> = {
    NO_VERIFIED_ROUTES: '검수 완료 경로가 없습니다.',
    NO_COMPARISON_GROUP: '비교 그룹을 선택하거나 등록해 주세요.',
    INSUFFICIENT_ROUTES: '서로 다른 검수 경로가 두 개 이상 필요합니다.',
    INSUFFICIENT_ELIGIBLE_ROUTES: '지표를 비교할 경로가 부족합니다.',
    STALE_TOPOLOGY: '등산로 원천이 바뀌어 경로를 다시 검수해야 합니다.',
    SNAPSHOT_TRAIL_MISMATCH:
      '확정 분석과 현재 등산로 버전이 일치하지 않습니다.',
    METRICS_NOT_COMPUTED: '확정 집계가 아직 준비되지 않았습니다.',
    NO_GROUP: '비교 그룹을 선택해 주세요.',
    NO_VERIFIED_NDVI: '검증된 NDVI 자료가 없습니다.',
    REFERENCE_ONLY: '참고용 비교 결과입니다.',
    UNAVAILABLE: '필요한 자료가 없어 미산출 상태입니다.',
  };
  return reasons[reason] ?? reason;
}

export function RouteCandidateCards({
  listing,
  onSelect,
  selectedRouteId,
  recoveryNotice,
  onReload,
}: {
  listing: RouteAnalysisLoadState<RouteListing>;
  onSelect: (routeId: string) => void;
  selectedRouteId?: string;
  recoveryNotice?: string;
  onReload?: () => void;
}) {
  return (
    <section
      className="route-candidates"
      aria-labelledby="route-candidates-title"
    >
      <header>
        <div>
          <h3 id="route-candidates-title">검수 경로 환경 비교</h3>
          <p>
            동일 그룹·분석 조건의 개별 지표입니다. 종합 점수는 산출하지
            않습니다.
          </p>
        </div>
      </header>
      {recoveryNotice && (
        <>
          <p role="status">{recoveryNotice}</p>
          <button type="button" className="button" onClick={onReload}>
            경로 새로고침
          </button>
        </>
      )}
      {listing.status === 'loading' ? (
        <p role="status">검수 경로와 비교 결과를 불러오는 중입니다.</p>
      ) : listing.status === 'error' ? (
        <p role="status">경로 분석을 불러오지 못했습니다. {listing.error}</p>
      ) : listing.status !== 'ready' ? (
        <p role="status">관리자 로그인 후 검수 경로를 조회할 수 있습니다.</p>
      ) : listing.data.context.group === null ? (
        <p role="status">
          등록된 비교 그룹이 없거나 기본 그룹이 지정되지 않았습니다. 경로 비교
          화면에서 그룹을 선택할 수 있습니다.
        </p>
      ) : listing.data.routes.length === 0 ? (
        <p role="status">
          이 비교 그룹에는 현재 비교 가능한 검수 경로가 없습니다.
        </p>
      ) : (
        <div className="route-candidate-grid">
          {(
            ['LOW_SOLAR_ROUTE', 'HIGH_SOLAR_ROUTE', 'VEGETATION_ROUTE'] as const
          ).map((cardKind) => {
            const result = listing.data.cards[cardKind];
            const candidate = result.topCandidate;
            const route = listing.data.routes.find(
              (item) => item.routeId === candidate?.routeId,
            );
            const value =
              candidate == null
                ? undefined
                : cardKind === 'VEGETATION_ROUTE'
                  ? `NDVI ${candidate.value.toFixed(3)}`
                  : `${(candidate.value * 100).toFixed(1)}%`;
            return (
              <article className="analysis-card route-candidate" key={cardKind}>
                <h4>{labels[cardKind]}</h4>
                {candidate && route ? (
                  <>
                    <p className="route-candidate-value">{value}</p>
                    <p>
                      {route.name} · {route.routeVersion}차 버전 ·{' '}
                      {candidate.rank}위
                    </p>
                    <p className="route-candidate-meta">
                      적격 {result.eligibleCount} / 전체 {result.totalCount}
                      {result.status === 'REFERENCE_ONLY' && ' · 참고 비교'}
                    </p>
                    <button
                      type="button"
                      className="button"
                      aria-pressed={selectedRouteId === route.routeId}
                      onClick={() => onSelect(route.routeId)}
                    >
                      경로 상세·지도 선택
                    </button>
                  </>
                ) : (
                  <p role="status">
                    {reasonLabel(result.reason ?? result.status)}
                    {result.eligibleCount > 0 &&
                      ` 적격 ${result.eligibleCount} / 전체 ${result.totalCount}`}
                  </p>
                )}
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
