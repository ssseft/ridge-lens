import {
  rankingCardKinds,
  type RankingCardKind,
  type RankingResponse,
  type SnapshotAnalysisState,
} from './snapshotAnalysis';
import { seasonLabels } from '../raster/rasterAssets';
import './analysis-dashboard.css';

const cardLabels: Record<RankingCardKind, string> = {
  SNOW_INSPECTION: '강설 후 우선점검 후보',
  LOW_SOLAR_ROUTE: '잠재 일조 노출 저감 구간',
  HIGH_SOLAR_ROUTE: '일조가 풍부한 구간',
  VEGETATION_ROUTE: '식생지수(NDVI) 상위 구간',
};

const statusLabels: Record<string, string> = {
  READY: '공식 순위',
  REFERENCE_ONLY: '참고용 순위',
  BLOCKED: '산출 차단',
  NOT_COMPUTED: '미산출',
  UNAVAILABLE: '자료 없음',
};

const numberFormat = new Intl.NumberFormat('ko-KR', {
  maximumFractionDigits: 2,
});
const percent = (value: number | null | undefined) =>
  value == null ? '자료 없음' : `${(value * 100).toFixed(1)}%`;

function rankingLabel(value: number, unit: string) {
  return `${numberFormat.format(value)}${unit ? ` ${unit}` : ''}`;
}

function CandidateList({
  ranking,
  onSelect,
  onPage,
}: {
  ranking: RankingResponse;
  onSelect: (id: string) => void;
  onPage: (offset: number) => void;
}) {
  return (
    <div className="analysis-ranking-list">
      <p className="analysis-ranking-meta">
        기준 · {ranking.rankingBasis} · 적격 {ranking.eligibleCount}개 / 전체{' '}
        {ranking.totalCount}개
      </p>
      {ranking.status === 'BLOCKED' || ranking.status === 'NOT_COMPUTED' ? (
        <p role="status">{ranking.reason ?? statusLabels[ranking.status]}</p>
      ) : ranking.items.length ? (
        <ol start={ranking.offset + 1}>
          {ranking.items.map((item) => (
            <li key={`${item.rank}:${item.segmentId}`}>
              <button type="button" onClick={() => onSelect(item.segmentId)}>
                <span className="analysis-rank">{item.rank}위</span>
                <span>구간 {item.segmentId}</span>
                <strong>{rankingLabel(item.value, ranking.unit)}</strong>
              </button>
              {Object.keys(item.evidence).length > 0 && (
                <details>
                  <summary>선정 근거</summary>
                  <dl>
                    {Object.entries(item.evidence).map(([key, value]) => (
                      <div key={key}>
                        <dt>{key}</dt>
                        <dd>
                          {value == null || value === ''
                            ? '자료 없음'
                            : String(value)}
                        </dd>
                      </div>
                    ))}
                  </dl>
                </details>
              )}
            </li>
          ))}
        </ol>
      ) : (
        <p>현재 조건에서 표시할 후보가 없습니다.</p>
      )}
      {ranking.excludedSegments.length > 0 && (
        <details className="analysis-exclusions">
          <summary>
            순위 제외 구간 {ranking.excludedCount}개 · 사유별 집계 보기
          </summary>
          <dl>
            {Object.entries(ranking.exclusionReasons).map(([reason, count]) => (
              <div key={reason}>
                <dt>{reason}</dt>
                <dd>{count}개</dd>
              </div>
            ))}
          </dl>
          <ul>
            {ranking.excludedSegments.slice(0, 30).map((item) => (
              <li key={item.segmentId}>
                구간 {item.segmentId} · {item.reasonCode}
              </li>
            ))}
            {ranking.excludedSegments.length > 30 && <li>외 구간</li>}
          </ul>
        </details>
      )}
      <div className="analysis-pagination">
        <button
          type="button"
          disabled={ranking.offset === 0}
          onClick={() => onPage(Math.max(0, ranking.offset - ranking.limit))}
        >
          이전
        </button>
        <span>
          {ranking.eligibleCount === 0
            ? '0개 후보'
            : `${ranking.offset + 1}–${Math.min(ranking.offset + ranking.items.length, ranking.eligibleCount)} / ${ranking.eligibleCount}`}
        </span>
        <button
          type="button"
          disabled={ranking.offset + ranking.limit >= ranking.eligibleCount}
          onClick={() => onPage(ranking.offset + ranking.limit)}
        >
          다음
        </button>
      </div>
      {ranking.policyLimitations.length > 0 && (
        <details>
          <summary>비교 범위 및 제한</summary>
          <ul>
            {ranking.policyLimitations.map((limitation) => (
              <li key={limitation}>{limitation}</li>
            ))}
          </ul>
        </details>
      )}
      <p className="analysis-safety-note">
        구간 지표의 상대 순위이며 안전·위험 등급이 아닙니다.
      </p>
    </div>
  );
}

export function AnalysisDashboard({
  state,
  selectedCard,
  onCardChange,
  selectedSegmentId,
  onSelect,
  onRetry,
  onPage,
}: {
  state: SnapshotAnalysisState;
  selectedCard?: RankingCardKind;
  onCardChange: (kind: RankingCardKind) => void;
  selectedSegmentId?: string;
  onSelect: (id: string) => void;
  onRetry: () => void;
  onPage: (kind: RankingCardKind, offset: number) => void;
}) {
  if (state.status === 'auth-required')
    return (
      <div className="analysis-empty">
        <p>분석 결과를 보려면 관리자 로그인이 필요합니다.</p>
        <p>관리자 화면에서 로그인한 뒤 분석으로 돌아오세요.</p>
      </div>
    );
  if (state.status === 'error')
    return (
      <div className="analysis-empty" role="alert">
        <p>{state.error}</p>
        <button type="button" onClick={onRetry}>
          다시 불러오기
        </button>
      </div>
    );
  if (state.status !== 'ready')
    return (
      <p className="analysis-empty" role="status">
        산별 스냅샷과 확정 지표를 불러오는 중입니다.
      </p>
    );

  const { snapshot, summary, rankings, rankingErrors } = state;
  const activeCard =
    selectedCard ?? snapshot.defaultFocus ?? rankingCardKinds[0];
  const ranking = rankings[activeCard];
  const slots = snapshot.sourceRefs.sunlight?.slots ?? [];
  const observedOn = snapshot.sourceRefs.ndvi?.observedOn;
  const ndvi = summary.ndvi;
  const solar = summary.sunlight;

  return (
    <div
      className="analysis-dashboard"
      data-snapshot-id={snapshot.snapshotId}
      data-aggregation-id={summary.aggregationId}
    >
      <button className="button" type="button" onClick={onRetry}>
        최신 분석 불러오기
      </button>
      <section className="analysis-summary-grid" aria-label="산별 환경 요약">
        <article>
          <span>전체 구간</span>
          <strong>{summary.totalSegments}개</strong>
          <small>{numberFormat.format(summary.totalLengthM)}m</small>
        </article>
        <article>
          <span>분석 기준</span>
          <strong>
            {seasonLabels[snapshot.season]} · {snapshot.targetSeasonYear}
          </strong>
          <small>스냅샷 {snapshot.snapshotId.slice(0, 8)}</small>
        </article>
        <article>
          <span>대표 NDVI 관측</span>
          <strong>{observedOn ?? '자료 없음'}</strong>
          <small>
            {snapshot.sourceRefs.ndvi?.fallback
              ? '과거 동일 계절 자료 대체'
              : '대체 여부 없음'}{' '}
            · 실제 관측 계절연도{' '}
            {snapshot.sourceRefs.ndvi?.sourceSeasonYear ?? '자료 없음'}
          </small>
        </article>
        <article>
          <span>NDVI 참고 평균</span>
          <strong>
            {ndvi.lengthWeightedMean == null
              ? '자료 없음'
              : numberFormat.format(ndvi.lengthWeightedMean)}
          </strong>
          <small>
            수치 확보 {ndvi.numericSegments}/{summary.totalSegments}개 · 확보
            길이 {percent(ndvi.numericLengthRatio)}
          </small>
        </article>
        <article>
          <span>QA 검증 구간</span>
          <strong>{ndvi.verifiedSegments}개</strong>
          <small>
            QA UNKNOWN {ndvi.unknownQualitySegments}개 · 미달{' '}
            {ndvi.qualityFailedSegments}개 · 공식 순위 적격 수는 카드 기준
          </small>
        </article>
        <article>
          <span>잠재 일조</span>
          <strong>
            {solar.lengthWeightedMeanMinutes == null
              ? '자료 없음'
              : `${numberFormat.format(solar.lengthWeightedMeanMinutes)}분`}
          </strong>
          <small>
            {solar.availableSegments}개 확보 ·{' '}
            {slots.map((slot) => `${slot.from}–${slot.to}`).join(', ') ||
              '고정된 시간창 없음'}
          </small>
        </article>
        <article>
          <span>기상 자료</span>
          <strong>{summary.weatherStatus}</strong>
          <small>강설 근거 미확보 시 우선점검 순위 차단</small>
        </article>
        <article>
          <span>집계 상태</span>
          <strong>{summary.aggregationStatus}</strong>
          <small>
            {summary.aggregationVersion} · {summary.aggregationId}
          </small>
        </article>
      </section>
      <p className="analysis-population-note">
        NDVI 참고 평균은 수치가 확보된 구간의 길이 가중값입니다. 자료 확보
        비율은 안전도나 품질 점수가 아닙니다.
      </p>
      <div
        className="analysis-card-tabs"
        role="tablist"
        aria-label="목적별 구간 순위"
      >
        {rankingCardKinds.map((kind) => {
          const card = snapshot.cards.find((item) => item.kind === kind);
          const current = rankings[kind];
          const status = current?.status ?? card?.status ?? 'NOT_COMPUTED';
          return (
            <button
              key={kind}
              type="button"
              role="tab"
              aria-selected={activeCard === kind}
              onClick={() => onCardChange(kind)}
            >
              <strong>{cardLabels[kind]}</strong>
              <span>
                {statusLabels[status] ?? status} ·{' '}
                {current?.eligibleCount ?? card?.eligibleCount ?? 0}개
              </span>
            </button>
          );
        })}
      </div>
      <section className="analysis-ranking" aria-label={cardLabels[activeCard]}>
        <h3>{cardLabels[activeCard]}</h3>
        {ranking ? (
          <CandidateList
            ranking={ranking}
            onSelect={onSelect}
            onPage={(offset) => onPage(activeCard, offset)}
          />
        ) : (
          <p role="status">
            {rankingErrors[activeCard] ??
              snapshot.cards.find((item) => item.kind === activeCard)?.reason ??
              '순위 자료가 없습니다.'}
          </p>
        )}
      </section>
      {selectedSegmentId && (
        <p className="analysis-selected-hint">
          선택 구간 {selectedSegmentId} · 상세 지표는 지도 아래 구간 상세 패널에
          표시됩니다.
        </p>
      )}
    </div>
  );
}
