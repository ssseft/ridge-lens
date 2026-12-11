import { useRef, type ReactNode, type RefObject } from 'react';
import {
  compareHikeContexts,
  HikeWeather,
  useHikeContexts,
} from '../../features/comparison/HikeComparison';
import { useSegmentNdvi } from '../../features/ndvi/SegmentNdvi';
import {
  observationLabel,
  type RasterAsset,
  type Season,
} from '../../features/raster/rasterAssets';
import type { SunlightWindow } from '../../features/sunlight/sunlight';
import type { Trail } from '../../features/trail/trails';
import { AnalysisPage } from './AnalysisPage';
import './trail-comparison.css';

const number = new Intl.NumberFormat('ko-KR', { maximumFractionDigits: 1 });
const ndviNumber = new Intl.NumberFormat('ko-KR', { maximumFractionDigits: 4 });
const percent = new Intl.NumberFormat('ko-KR', {
  maximumFractionDigits: 1,
  style: 'percent',
});
const routeMetrics = [
  '종합 점수',
  '거리 / 예상 소요',
  '길이 가중 NDVI',
  '잠재 일조 노출 비율',
  '평균 경사',
  '분석 자료 품질',
];

type Conditions = {
  mountainName: string;
  hikeTime: string;
  hikeLabel: string;
  asset?: RasterAsset;
  view: 'segments' | 'routes';
  onModeChange: (mode: 'segments' | 'routes') => void;
  onBack: () => void;
};

type Selection = {
  reference?: Trail;
  selected?: Trail;
  season?: Season;
  sunlight?: SunlightWindow;
  chooser: ReactNode;
  onSetReference: () => void;
  onRemoveReference: () => void;
  onRemoveSelected: () => void;
  onShowTrail: (trail: Trail, view: 'map' | 'detail') => void;
};

export function TrailComparisonPage({
  view,
  mountainName,
  hikeTime,
  hikeLabel,
  asset,
  onModeChange,
  onBack,
  ...selection
}: Conditions & Selection) {
  const picker = useRef<HTMLDetailsElement>(null);
  const isSegment = view === 'segments';
  const openPicker = () => {
    if (!picker.current) return;
    picker.current.open = true;
    picker.current.querySelector('summary')?.focus();
  };

  return (
    <AnalysisPage
      title="등산로 구간 및 경로 비교"
      breadcrumb={`${mountainName} / 비교 분석`}
      subtitle={hikeLabel}
      onBack={onBack}
      className="trail-comparison"
    >
      <div className="comparison-toolbar">
        <div className="analysis-switch" role="group" aria-label="비교 대상">
          <button
            type="button"
            aria-pressed={isSegment}
            onClick={() => onModeChange('segments')}
          >
            구간 비교
          </button>
          <button
            type="button"
            aria-pressed={!isSegment}
            onClick={() => onModeChange('routes')}
          >
            경로 비교
          </button>
        </div>
        {isSegment && (
          <button className="button" type="button" onClick={openPicker}>
            비교 대상 선택
          </button>
        )}
      </div>

      {isSegment ? (
        <SegmentComparison
          {...selection}
          mountainName={mountainName}
          hikeTime={hikeTime}
          asset={asset}
          picker={picker}
          onBack={onBack}
        />
      ) : (
        <RouteComparison
          mountainName={mountainName}
          hikeTime={hikeTime}
          onBack={onBack}
          onSegments={() => onModeChange('segments')}
        />
      )}

      <div className="analysis-note comparison-note">
        <div>
          <span className="badge" data-tone="warning">
            해석 안내
          </span>
          <strong>현장 상태와 통제 정보를 확인하세요.</strong>
          <p>
            잠재 일조는 지형과 태양 위치에 따른 모의값입니다. NDVI는 식생 상태를
            나타냅니다.
          </p>
        </div>
        <button className="button" type="button" onClick={onBack}>
          지도 확인
        </button>
      </div>
    </AnalysisPage>
  );
}

function SegmentComparison({
  reference,
  selected,
  mountainName,
  hikeTime,
  asset,
  season,
  sunlight,
  chooser,
  picker,
  onSetReference,
  onRemoveReference,
  onRemoveSelected,
  onShowTrail,
  onBack,
}: Selection &
  Pick<Conditions, 'mountainName' | 'hikeTime' | 'asset' | 'onBack'> & {
    picker: RefObject<HTMLDetailsElement | null>;
  }) {
  const segmentB = selected?.id === reference?.id ? undefined : selected;
  const contextTrail = segmentB ?? reference;
  const contexts = useHikeContexts({
    mountainId: contextTrail?.properties.mountainId ?? '',
    segmentId: contextTrail?.id ?? '',
    referenceId: reference && segmentB ? reference.id : undefined,
    hikeTime: contextTrail ? hikeTime : '',
    assetId: asset?.assetId,
    revision: asset?.revision,
    season,
  });
  const evidence =
    contexts && segmentB
      ? compareHikeContexts(contexts, segmentB.id, reference?.id, sunlight)
      : undefined;
  const weather = contexts?.at(-1)?.weather;
  const statsA = useSegmentNdvi(
    reference?.properties.mountainId ?? '',
    reference?.id ?? '',
    reference ? asset?.assetId : undefined,
    asset?.revision,
  );
  const statsB = useSegmentNdvi(
    segmentB?.properties.mountainId ?? '',
    segmentB?.id ?? '',
    segmentB ? asset?.assetId : undefined,
    asset?.revision,
  );
  const sunlightA = reference ? sunlight?.segments[reference.id] : undefined;
  const sunlightB = segmentB ? sunlight?.segments[segmentB.id] : undefined;
  const analysisWindow = sunlight ?? contexts?.at(-1)?.hikeWindow;
  const minutes = analysisWindow
    ? (Date.parse(analysisWindow.to) - Date.parse(analysisWindow.from)) / 60000
    : 0;
  const duration = Number.isFinite(minutes) && minutes > 0 ? minutes : 60;
  const slots = [
    {
      key: 'A',
      trail: reference,
      stats: statsA,
      sun: sunlightA,
      onRemove: onRemoveReference,
    },
    {
      key: 'B',
      trail: segmentB,
      stats: statsB,
      sun: sunlightB,
      onRemove: onRemoveSelected,
    },
  ] as const;
  const ndvi = (slot: (typeof slots)[number]) =>
    !slot.trail || !asset
      ? '—'
      : slot.stats === undefined
        ? '조회 중'
        : slot.stats === 'error'
          ? '조회 실패'
          : slot.stats.mean == null
            ? '미산출'
            : ndviNumber.format(slot.stats.mean);
  const sunLabel = (value?: number | null) =>
    value == null ? '—' : `${value.toFixed(2)}분`;
  const available = (value?: number | null) =>
    value == null ? '—' : percent.format(value);
  const rows: {
    label: string;
    value: (slot: (typeof slots)[number]) => string;
  }[] = [
    { label: '종합 점수', value: (slot) => (slot.trail ? '미산출' : '—') },
    {
      label: '구간 길이',
      value: ({ trail }) =>
        trail ? `${number.format(trail.properties.lengthM)} m` : '—',
    },
    { label: '구간 NDVI', value: ndvi },
    { label: '잠재 일조', value: ({ sun }) => sunLabel(sun?.meanSunMinutes) },
    { label: '일조 유효 셀', value: ({ sun }) => available(sun?.coverage) },
    {
      label: 'NDVI 품질 검사 통과 픽셀',
      value: ({ stats }) =>
        stats && stats !== 'error' ? available(stats.validRatio) : '—',
    },
  ];

  return (
    <>
      <div className="comparison-slots" aria-label="선택한 비교 구간">
        {slots.map(({ key, trail, onRemove }) => (
          <section className="analysis-card comparison-slot" key={key}>
            <header>
              <span>
                구간 {key}
                {key === 'A' ? ' · 기준' : ''}
              </span>
              {trail && (
                <button
                  type="button"
                  className="comparison-remove"
                  onClick={onRemove}
                  aria-label={`구간 ${key} 제거`}
                >
                  제거 ×
                </button>
              )}
            </header>
            {trail ? (
              <>
                <h2>
                  {mountainName} · 구간 {trail.id}
                </h2>
                <p>{asset ? observationLabel(asset) : 'NDVI 관측 영상 없음'}</p>
                <div className="comparison-slot-actions">
                  <button
                    type="button"
                    className="button"
                    onClick={() => onShowTrail(trail, 'detail')}
                  >
                    상세 보기
                  </button>
                  <button
                    type="button"
                    className="button"
                    onClick={() => onShowTrail(trail, 'map')}
                  >
                    지도 보기
                  </button>
                  {key === 'B' && (
                    <button
                      type="button"
                      className="button"
                      onClick={onSetReference}
                    >
                      선택 구간을 A로 지정
                    </button>
                  )}
                </div>
              </>
            ) : (
              <>
                <h2>선택 필요</h2>
                <p>
                  {key === 'A'
                    ? '선택한 구간을 기준 A로 지정하세요.'
                    : '목록에서 비교할 구간을 선택하세요.'}
                </p>
              </>
            )}
          </section>
        ))}
      </div>
      <div className="comparison-grid">
        <section className="analysis-card comparison-panel">
          <h2>구간별 환경 지표 비교</h2>
          <p>같은 산의 선택 구간을 비교합니다.</p>
          <div className="comparison-table">
            <table className="analysis-reference-table">
              <thead>
                <tr>
                  <th scope="col">비교 항목</th>
                  {slots.map(({ key, trail }) => (
                    <th scope="col" key={key}>
                      {key}
                      {trail ? ` · 구간 ${trail.id}` : ''}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map(({ label, value }) => (
                  <tr key={label}>
                    <th scope="row">{label}</th>
                    {slots.map((slot) => (
                      <td key={slot.key}>{value(slot)}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
        <section className="analysis-card comparison-panel">
          <h2>잠재 일조 비교</h2>
          <p>동일한 분석 시간대에서 구간별 평균 일조를 비교합니다.</p>
          <div className="comparison-bars">
            {slots.map(({ key, sun }) => (
              <div className="comparison-bar" key={key} data-slot={key}>
                <span>구간 {key}</span>
                {sun?.meanSunMinutes == null ? (
                  <span className="comparison-track" />
                ) : (
                  <meter
                    min={0}
                    max={duration}
                    value={sun.meanSunMinutes}
                    aria-label={`구간 ${key} 잠재 일조`}
                  />
                )}
                <strong>{sunLabel(sun?.meanSunMinutes)}</strong>
              </div>
            ))}
          </div>
          <div className="comparison-divider">
            {evidence && (
              <>
                <p>{evidence.sunlight}</p>
                <p>{evidence.vegetation}</p>
              </>
            )}
            {!evidence && (
              <p role="status">
                {!reference || !segmentB
                  ? 'A와 B를 선택하세요.'
                  : !hikeTime
                    ? '지도에서 산행 날짜와 시간을 선택하세요.'
                    : contexts === null
                      ? '비교 근거를 불러오지 못했습니다.'
                      : '비교 근거를 불러오는 중입니다.'}
              </p>
            )}
          </div>
        </section>
        <section className="analysis-card comparison-panel">
          <h2>구간 비교 기준</h2>
          <ComparisonConditions
            mountainName={mountainName}
            hikeTime={hikeTime}
          />
          <p>
            NDVI 관측 · {asset ? observationLabel(asset) : '선택 영상 없음'}
          </p>
          <details className="comparison-picker" ref={picker}>
            <summary>비교 대상 선택 및 정렬</summary>
            {chooser}
          </details>
        </section>
        <section className="analysis-card comparison-panel">
          {weather ? (
            <div className="trail-details comparison-weather">
              <HikeWeather weather={weather} />
            </div>
          ) : (
            <>
              <h2>산 대표 기상</h2>
              <p role="status">
                {!hikeTime
                  ? '지도에서 산행 날짜와 시간을 선택하세요.'
                  : !contextTrail
                    ? '구간을 선택하세요.'
                    : contexts === null
                      ? '기상을 불러오지 못했습니다.'
                      : '기상을 불러오는 중입니다.'}
              </p>
            </>
          )}
          <button type="button" className="button" onClick={onBack}>
            지도에서 구간 확인
          </button>
        </section>
      </div>
    </>
  );
}

function ComparisonConditions({
  mountainName,
  hikeTime,
  route = false,
}: {
  mountainName: string;
  hikeTime: string;
  route?: boolean;
}) {
  return (
    <dl className="comparison-conditions">
      {route ? (
        <>
          <div>
            <dt>출발 지점</dt>
            <dd>자료 없음</dd>
          </div>
          <div>
            <dt>도착 지점</dt>
            <dd>자료 없음</dd>
          </div>
        </>
      ) : (
        <div>
          <dt>대상 산</dt>
          <dd>{mountainName}</dd>
        </div>
      )}
      <div>
        <dt>출발 시각 (한국시간)</dt>
        <dd>{hikeTime ? hikeTime.slice(11, 16) : '선택 필요'}</dd>
      </div>
      <div>
        <dt>기준일</dt>
        <dd>{hikeTime ? hikeTime.slice(0, 10) : '선택 필요'}</dd>
      </div>
    </dl>
  );
}

function RouteComparison({
  mountainName,
  hikeTime,
  onBack,
  onSegments,
}: Pick<Conditions, 'mountainName' | 'hikeTime' | 'onBack'> & {
  onSegments: () => void;
}) {
  return (
    <>
      <section
        className="analysis-card comparison-route-empty"
        aria-label="경로 비교 데이터 상태"
      >
        <span className="badge">미산출</span>
        <h2>연결 경로 자료가 제공되지 않습니다.</h2>
        <p>{mountainName}의 출발·도착 지점과 경로별 분석 결과가 필요합니다.</p>
        <button type="button" className="button" onClick={onSegments}>
          구간 비교로 이동
        </button>
      </section>
      <div className="comparison-grid comparison-route-grid">
        <section className="analysis-card comparison-panel">
          <h2>경로별 환경 지표 비교</h2>
          <p>같은 출발·도착 지점과 산행 시간대의 경로를 비교합니다.</p>
          <div className="comparison-table">
            <table className="analysis-reference-table">
              <thead>
                <tr>
                  <th scope="col">비교 항목</th>
                  <th scope="col">분석 상태</th>
                </tr>
              </thead>
              <tbody>
                {routeMetrics.map((metric) => (
                  <tr key={metric}>
                    <th scope="row">{metric}</th>
                    <td>미산출</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
        <section className="analysis-card comparison-panel">
          <h2>잠재 일조 노출 비교</h2>
          <p>경로별 이동 시간과 구간 일조 집계가 필요합니다.</p>
          <div className="comparison-empty-state">일조 노출 비교 미산출</div>
        </section>
        <section className="analysis-card comparison-panel">
          <h2>경로 비교 기준</h2>
          <ComparisonConditions
            mountainName={mountainName}
            hikeTime={hikeTime}
            route
          />
          <button type="button" className="button" onClick={onBack}>
            지도에서 자료 확인
          </button>
        </section>
        <section className="analysis-card comparison-panel">
          <h2>연결 경로의 구성</h2>
          <div className="comparison-empty-state">
            표시할 경로 형상이 없습니다.
          </div>
        </section>
      </div>
    </>
  );
}
