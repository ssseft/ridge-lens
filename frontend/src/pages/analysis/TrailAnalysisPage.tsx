import {
  compareHikeContexts,
  HikeWeather,
  useHikeContexts,
} from '../../features/comparison/HikeComparison';
import {
  PublishedInspectionHistory,
  seoulTime,
  usePublishedInspections,
} from '../../features/inspection/Inspections';
import {
  SegmentNdviEvidence,
  useSegmentNdvi,
} from '../../features/ndvi/SegmentNdvi';
import type { RasterAsset, Season } from '../../features/raster/rasterAssets';
import type { SunlightWindow } from '../../features/sunlight/sunlight';
import type { Trail } from '../../features/trail/trails';
import { AnalysisPage } from './AnalysisPage';
import './trail-analysis.css';

const percentage = new Intl.NumberFormat('ko-KR', {
  style: 'percent',
  maximumFractionDigits: 1,
});

function Metric({
  label,
  value,
  caption,
}: {
  label: string;
  value: string;
  caption: string;
}) {
  return (
    <div className="trail-analysis-metric">
      <h3>{label}</h3>
      <strong>{value}</strong>
      <p>{caption}</p>
    </div>
  );
}

function SunlightBar({
  label,
  value,
  duration,
}: {
  label: string;
  value?: number | null;
  duration: number;
}) {
  return (
    <div className="trail-analysis-bar">
      <span>{label}</span>
      {value == null ? (
        <span className="trail-analysis-empty-bar" />
      ) : (
        <meter min={0} max={duration} value={value} aria-label={label} />
      )}
      <strong>{value == null ? '미산출' : `${value.toFixed(1)}분`}</strong>
    </div>
  );
}

export function TrailAnalysisPage({
  trail,
  mountainName,
  trailCount,
  hikeTime,
  hikeLabel,
  asset,
  season,
  sunlight,
  referenceId,
  onBack,
  onInspection,
  onCompare,
}: {
  trail: Trail;
  mountainName: string;
  trailCount: number;
  hikeTime: string;
  hikeLabel: string;
  asset?: RasterAsset;
  season?: Season;
  sunlight?: SunlightWindow;
  referenceId?: string;
  onBack: () => void;
  onInspection: () => void;
  onCompare: () => void;
}) {
  const {
    id,
    properties: {
      mountainId,
      lengthM,
      difficulty,
      surface,
      sourceReferenceDate,
    },
  } = trail;
  const stats = useSegmentNdvi(mountainId, id, asset?.assetId, asset?.revision);
  const contexts = useHikeContexts({
    mountainId,
    segmentId: id,
    referenceId,
    hikeTime,
    assetId: asset?.assetId,
    revision: asset?.revision,
    season,
  });
  const inspections = usePublishedInspections(mountainId, id);
  const latest = inspections?.[0];
  const inspectionStatus = latest
    ? '공개 기록 있음'
    : inspections === undefined
      ? '조회 중'
      : inspections === null
        ? '조회 실패'
        : '미확인';
  const weather = contexts?.at(-1)?.weather;
  const weatherStatus = !hikeTime
    ? '시각 선택 필요'
    : contexts === null
      ? '조회 실패'
      : contexts === undefined
        ? '조회 중'
        : weather?.status === 'ok'
          ? '수신됨'
          : '자료 부족';
  const weatherSource = weather
    ? weather.kind === 'observation'
      ? (weather.source.stationName ?? '대표 관측소 미등록')
      : (weather.sourceCode ?? '격자 예보')
    : weatherStatus;
  const temp = weather?.measures.find(
    ({ element }) => element === 'temperature',
  );
  const snow = weather?.measures.find(
    ({ element }) => element === 'fresh_snow',
  );
  const weatherValue = (measure: typeof temp) =>
    measure?.value != null
      ? `${measure.value.toFixed(1)} ${measure.unit ?? ''}`.trim()
      : measure?.samples
          .map(({ rangeLabel }) => rangeLabel)
          .filter(Boolean)
          .join(', ') || '자료 부족';
  const pickedSun = sunlight?.segments[id];
  const nextSun = referenceId
    ? sunlight?.segments[referenceId]?.meanSunMinutes
    : undefined;
  const sunValue = pickedSun?.meanSunMinutes;
  const sunLabel = sunValue == null ? '자료 부족' : `${sunValue.toFixed(1)}분`;
  const analysisWindow = sunlight ?? contexts?.at(-1)?.hikeWindow;
  const windowLabel = analysisWindow
    ? `${analysisWindow.from.slice(11, 16)}–${analysisWindow.to.slice(11, 16)} · 한국시간`
    : hikeLabel;
  const duration = analysisWindow
    ? (Date.parse(analysisWindow.to) - Date.parse(analysisWindow.from)) / 60000
    : 0;
  const durationMinutes =
    Number.isFinite(duration) && duration > 0 ? duration : 60;
  const comparison = contexts
    ? compareHikeContexts(contexts, id, referenceId, sunlight)
    : undefined;
  const ndviLabel = !asset
    ? '자료 없음'
    : stats === 'error'
      ? '조회 실패'
      : !stats
        ? '조회 중'
        : stats.mean == null
          ? '미산출'
          : stats.mean.toLocaleString('ko-KR', { maximumFractionDigits: 4 });
  const validRatio =
    stats && stats !== 'error' && stats.validRatio != null
      ? percentage.format(stats.validRatio)
      : '미확인';

  return (
    <AnalysisPage
      title="구간별 상세 분석"
      breadcrumb={`${mountainName} / 구간 ${id}`}
      subtitle={hikeLabel}
      onBack={onBack}
      className="trail-analysis"
      actions={
        <button
          type="button"
          className="button analysis-primary"
          onClick={onInspection}
        >
          현장점검 열기
        </button>
      }
    >
      <div className="trail-analysis-metrics" aria-label="구간 주요 지표">
        <Metric
          label="우선점검 순위"
          value="미산출"
          caption="종합 순위 자료 없음"
        />
        <Metric
          label="종합 점수"
          value="미산출"
          caption="검증된 점수 기준 필요"
        />
        <Metric label="잠재 일조" value={sunLabel} caption={windowLabel} />
        <Metric
          label="구간 NDVI"
          value={ndviLabel}
          caption={asset ? `${asset.observedOn} 관측` : '선택 관측 영상 없음'}
        />
        <Metric
          label="현장 상태"
          value={inspectionStatus}
          caption={
            latest
              ? seoulTime.format(new Date(latest.observedAt))
              : '공개 현장점검 기준'
          }
        />
      </div>

      <div className="trail-analysis-grid">
        <section className="analysis-card trail-analysis-panel">
          <h2>구간 판단 근거</h2>
          <p>같은 산과 시간대의 결과를 비교합니다.</p>
          <dl className="trail-analysis-score">
            <div>
              <dt>종합 순위</dt>
              <dd>
                미산출<small>{trailCount}개 등록 구간</small>
              </dd>
            </div>
            <div>
              <dt>상대 종합 점수</dt>
              <dd>
                미산출<small>종합 점수 데이터 없음</small>
              </dd>
            </div>
          </dl>
          <div className="trail-analysis-divide">
            <h3>잠재 일조 비교 (0–{durationMinutes}분)</h3>
            <div className="trail-analysis-bars">
              <SunlightBar
                label="선택 구간"
                value={sunValue}
                duration={durationMinutes}
              />
              <SunlightBar label="전체 평균" duration={durationMinutes} />
              <SunlightBar
                label={
                  referenceId ? `기준 A · 구간 ${referenceId}` : '비교 구간'
                }
                value={nextSun}
                duration={durationMinutes}
              />
            </div>
            <p>
              {comparison?.sunlight ??
                '전체 평균과 차순위 구간은 미산출입니다.'}
            </p>
          </div>
        </section>

        <section className="analysis-card trail-analysis-panel trail-analysis-candidates">
          <h2>비교 구간</h2>
          <p>순위와 유사 후보는 미산출입니다.</p>
          <div className="trail-analysis-candidate">
            <strong>구간 {id}</strong>
            <span className="badge" data-tone="success">
              선택
            </span>
            <small>잠재 일조 {sunLabel}</small>
            <small>NDVI {ndviLabel}</small>
          </div>
          {referenceId && (
            <div className="trail-analysis-candidate">
              <strong>구간 {referenceId}</strong>
              <span className="badge">기준 A</span>
              <small>
                {nextSun == null
                  ? '잠재 일조 자료 부족'
                  : `잠재 일조 ${nextSun.toFixed(1)}분`}
              </small>
            </div>
          )}
          {comparison && <p>{comparison.vegetation}</p>}
          {!referenceId && <p>구간 비교에서 기준 구간을 선택할 수 있습니다.</p>}
          <button type="button" className="button" onClick={onCompare}>
            구간 비교로 이동
          </button>
        </section>

        <section className="analysis-card trail-analysis-panel">
          <h2>환경 지표 상세</h2>
          <div className="trail-analysis-environment">
            {asset ? (
              <SegmentNdviEvidence asset={asset} stats={stats} />
            ) : (
              <section>
                <h3>구간 NDVI</h3>
                <p>선택한 관측 영상이 없습니다.</p>
              </section>
            )}
            <section>
              <h3>등산로 특성</h3>
              <dl>
                <dt>길이</dt>
                <dd>
                  {lengthM.toLocaleString('ko-KR', {
                    maximumFractionDigits: 1,
                  })}{' '}
                  m
                </dd>
                <dt>난이도</dt>
                <dd>{difficulty ?? '자료 없음'}</dd>
                <dt>노면</dt>
                <dd>{surface ?? '자료 없음'}</dd>
                <dt>자료 기준일</dt>
                <dd>{sourceReferenceDate ?? '자료 없음'}</dd>
              </dl>
            </section>
          </div>
          <div className="trail-analysis-divide">
            <h3>기준일 잠재 일조 및 기상 조건</h3>
            <div className="trail-analysis-conditions">
              <Metric
                label="잠재 일조"
                value={sunLabel}
                caption={
                  pickedSun?.coverage == null
                    ? windowLabel
                    : `유효 셀 ${percentage.format(pickedSun.coverage)}`
                }
              />
              <Metric
                label="기온"
                value={weather ? weatherValue(temp) : weatherStatus}
                caption={weatherSource}
              />
              <Metric
                label="신적설"
                value={weather ? weatherValue(snow) : weatherStatus}
                caption={
                  weather?.kind === 'forecast'
                    ? '예보'
                    : weather
                      ? '관측 기준'
                      : '기상청 자료'
                }
              />
            </div>
            {weather && (
              <details className="trail-analysis-weather">
                <summary>기상 관측·예보 상세</summary>
                <div className="trail-details">
                  <HikeWeather weather={weather} />
                </div>
              </details>
            )}
          </div>
        </section>

        <section
          className="analysis-card trail-analysis-panel trail-analysis-inspection"
          id="segment-inspections"
        >
          <h2>데이터 기준 및 점검 상태</h2>
          <dl>
            <dt>분석 기준일</dt>
            <dd>{hikeTime ? hikeTime.slice(0, 10) : '선택 필요'}</dd>
            <dt>시간대</dt>
            <dd>{windowLabel}</dd>
            <dt>NDVI 유효 픽셀</dt>
            <dd>{validRatio}</dd>
            <dt>기상자료</dt>
            <dd>{weatherStatus}</dd>
            <dt>최근 현장점검</dt>
            <dd>
              {latest
                ? seoulTime.format(new Date(latest.observedAt))
                : inspectionStatus}
            </dd>
          </dl>
          <div className="trail-analysis-divide">
            <span className="badge" data-tone={latest ? 'success' : 'warning'}>
              {latest ? '공개 점검 기록' : '현장 상태 미확인'}
            </span>
            <PublishedInspectionHistory rows={inspections} />
          </div>
          <button
            type="button"
            className="button analysis-primary"
            onClick={onInspection}
          >
            현장점검 열기
          </button>
        </section>
      </div>

      <div className="analysis-note trail-analysis-note">
        <div>
          <span className="badge" data-tone="warning">
            해석 안내
          </span>
          <strong>현장 상태는 점검 기록을 확인하세요.</strong>
          <p>
            잠재 일조는 지형과 태양 위치를 바탕으로 한 모의값입니다. 관측 기상과
            결빙 상태는 별도로 확인하세요.
          </p>
        </div>
        <button type="button" className="button" onClick={onInspection}>
          현장점검 관리
        </button>
      </div>
    </AnalysisPage>
  );
}
