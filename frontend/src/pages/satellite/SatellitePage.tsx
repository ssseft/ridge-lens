import { useCallback, useState, useEffect, useRef } from 'react';
import { post, type Api } from '../../features/auth/adminApi';
import {
  canMap,
  seasonName,
  type Season,
  type NdviSource,
  type OpenImage,
  type MonitoringSources,
} from '../../features/monitoring/sources';
import { SceneSearch, observed, matches, type Scene } from './SceneSearch';
import { Preview } from './Preview';
import './satellite.css';

const states: Record<string, string> = {
  PUBLISHED: '공개',
  REFERENCE_ONLY: '참고용 공개',
  LEGACY: '기존 참고본',
  VERSION_MISMATCH: '버전 불일치',
  UNREVIEWED: '검수 대기',
  REVIEWED_NOT_PUBLISHED: '검수 완료 · 미공개',
  PROCESSING: '처리 중',
  FAILED: '실패',
  REGISTERED: '등록 · 미공개',
  RUNNING: '분석 중',
  QUEUED: '분석 대기',
  CANCELLED: '취소',
  SUCCEEDED: '완료',
};
const seasons = Object.keys(seasonName) as Season[];
type Job = {
  id: string;
  kind: string;
  mountainId: string;
  state: string;
  error: string | null;
  reviewedAt: string | null;
  appliedAt: string | null;
  request: {
    automaticPublication?: boolean;
    asset?: { id: string };
    scene?: { provider: string; collection: string; itemId: string };
  };
  result?: {
    assetId?: string;
    analysisJobId?: string;
    summary?: {
      segmentCount?: number;
      segmentsWithMean?: number;
      qualityStatus?: string;
      quality?: {
        quality_ratio?: number;
        ndvi_ratio?: number;
        scl_mask_status?: string;
        quality_threshold_status?: string;
      };
    };
  };
};
type Props = {
  api: Api;
  mountain: string;
  mountains: { id: string; name: string }[];
  onMountainChange: (id: string) => void;
  onOpenImage: OpenImage;
  onOpenJobs: () => void;
  onOpenPublication: () => void;
};
function quality(s: NdviSource) {
  return s.qualityStatus === 'APPLIED'
    ? '마스크 적용'
    : s.qualityStatus === 'NOT_APPLIED'
      ? '마스크 미적용'
      : '품질 미확인';
}
function publication(s: NdviSource) {
  return states[s.publicationStatus] ?? s.publicationStatus;
}
function rasterPreviewUrl(mountain: string, source: NdviSource) {
  return canMap(source)
    ? source.rasterUrl
    : `/api/admin/mountains/${encodeURIComponent(mountain)}/raster-assets/${encodeURIComponent(source.assetId)}/content`;
}
function SceneDetail({
  item,
  registered,
  refreshJob,
  analysisJob,
  processing,
  finishing,
  finalizeError,
  automaticApplyError,
  onRetryAutomaticApply,
  message,
  onProcess,
  onOpenJobs,
}: {
  item: Scene;
  registered?: NdviSource;
  refreshJob?: Job;
  analysisJob?: Job;
  processing: boolean;
  finishing: boolean;
  finalizeError?: string;
  automaticApplyError?: string;
  onRetryAutomaticApply: () => void;
  message: string;
  onProcess: (item: Scene) => void;
  onOpenJobs: () => void;
}) {
  const bands = ['red', 'nir', 'scl'].filter((key) => item.assets[key]?.href);
  const processable = ['red', 'nir', 'scl'].every((key) =>
    Boolean(item.assets[key]?.href),
  );
  const legacyUnapplied = Boolean(
    registered &&
    !canMap(registered) &&
    refreshJob?.appliedAt &&
    analysisJob?.state === 'SUCCEEDED' &&
    !analysisJob.appliedAt &&
    !analysisJob.request.automaticPublication,
  );
  const cloud = item.properties['eo:cloud_cover'];
  const automaticApplyPending = Boolean(
    analysisJob?.state === 'SUCCEEDED' &&
    analysisJob.request.automaticPublication &&
    !analysisJob.appliedAt &&
    !automaticApplyError,
  );
  const analysisPending =
    analysisJob?.state === 'QUEUED' || analysisJob?.state === 'RUNNING';
  const showProgress =
    processing || finishing || analysisPending || automaticApplyPending;
  const progressMessage = finishing
    ? 'NDVI 등록 및 구간 분석 작업 연결 중'
    : analysisJob?.state === 'QUEUED'
      ? '구간 분석 작업 대기 중'
      : analysisJob?.state === 'RUNNING'
        ? '등산로 구간 분석 중'
        : automaticApplyPending
          ? '완료된 분석을 환경 지도에 반영 중'
          : refreshJob?.state === 'QUEUED'
            ? 'NDVI 생성 작업 대기 중'
            : refreshJob?.state === 'RUNNING'
              ? '위성영상 수집 및 NDVI 생성 중'
              : 'NDVI 생성 요청 중';
  return (
    <>
      <h3>
        {item.properties.platform ?? item.collection} ·{' '}
        {registered ? 'NDVI 등록' : '저장 후보'}
      </h3>
      <Preview
        key={item.id}
        thumbnail={
          item.assets.thumbnail?.href ?? item.assets.rendered_preview?.href
        }
      />
      <dl>
        <dt>관측일 (KST)</dt>
        <dd>{observed(item)}</dd>
        <dt>장면 구름량</dt>
        <dd>{cloud == null ? '미확인' : cloud + '%'}</dd>
        <dt>영역 유효 비율</dt>
        <dd>품질 검사 필요</dd>
        <dt>제공 밴드</dt>
        <dd>{bands.join(' · ') || '미확인'}</dd>
        <dt>범위 (WGS84)</dt>
        <dd>
          {item.bbox?.length === 4 && item.bbox.every(Number.isFinite)
            ? item.bbox.map((x) => x.toFixed(4)).join(', ')
            : '정보 없음'}
        </dd>
        <dt>출처</dt>
        <dd>Earth Search / {item.collection}</dd>
        <dt>영상 식별자</dt>
        <dd>{item.id}</dd>
      </dl>
      {showProgress && (
        <div className="sat-progress-status" role="status" aria-live="polite">
          <progress
            aria-label="NDVI 처리 진행 상태"
            aria-valuetext={progressMessage}
          />
          <span>{progressMessage}</span>
        </div>
      )}
      {!registered && <p>연결된 NDVI가 없습니다.</p>}
      {!refreshJob && message && <p role="alert">{message}</p>}
      {refreshJob ? (
        <div className="sat-refresh-status" aria-live="polite">
          <strong>
            {refreshJob.state === 'QUEUED'
              ? 'NDVI 생성 대기'
              : refreshJob.state === 'RUNNING'
                ? '원본 수집 및 NDVI 생성 중'
                : refreshJob.state === 'FAILED'
                  ? 'NDVI 생성 실패'
                  : refreshJob.state === 'CANCELLED'
                    ? 'NDVI 생성 취소'
                    : refreshJob.appliedAt
                      ? 'NDVI 등록 완료 · 구간 분석 작업 자동 연결 완료'
                      : finishing
                        ? 'NDVI 생성 완료 · 등록 및 구간 분석 자동 연결 중'
                        : 'NDVI 생성 완료 · 다음 단계 자동 연결 중'}
          </strong>
          {refreshJob.state === 'QUEUED' && (
            <p>NDVI 생성 작업이 처리 순서를 기다리고 있습니다.</p>
          )}
          {refreshJob.state === 'FAILED' && refreshJob.error && (
            <p role="alert">{refreshJob.error}</p>
          )}
          {refreshJob.result?.summary?.quality && (
            <p>
              품질 기준 미확정 · SCL 마스크 적용 · AOI 유효 비율{' '}
              {typeof refreshJob.result.summary.quality.ndvi_ratio === 'number'
                ? `${(refreshJob.result.summary.quality.ndvi_ratio * 100).toFixed(1)}%`
                : '계산 불가'}
            </p>
          )}
          {analysisJob && (
            <p role={analysisJob.error ? 'alert' : 'status'}>
              구간 분석 · {states[analysisJob.state] ?? analysisJob.state}
              {analysisJob.state === 'SUCCEEDED'
                ? analysisJob.appliedAt
                  ? ' · 환경 지도 자동 반영 완료'
                  : analysisJob.request.automaticPublication
                    ? ' · 결과 확인 후 환경 지도 자동 반영 중'
                    : ' · 운영 관리에서 결과 확인 가능'
                : ''}
              {analysisJob.error ? ` · ${analysisJob.error}` : ''}
            </p>
          )}
          {automaticApplyError && (
            <>
              <p role="alert">
                환경 지도 자동 반영 실패 · {automaticApplyError}
              </p>
              <button type="button" onClick={onRetryAutomaticApply}>
                자동 반영 재시도
              </button>
            </>
          )}
          {legacyUnapplied && (
            <>
              <p>
                이전 작업은 구간 분석까지 완료됐지만 지도 적용 단계가 연결되기
                전에 끝났습니다. 새 자동 처리 흐름으로 이어서 반영할 수
                있습니다.
              </p>
              <button
                type="button"
                className="sat-primary"
                disabled={processing || !processable}
                onClick={() => onProcess(item)}
              >
                이 후보 다시 처리해 환경 지도에 반영
              </button>
            </>
          )}
          {finalizeError && (
            <p role="alert">등록·구간 분석 자동 연결 실패 · {finalizeError}</p>
          )}
          {(refreshJob.state === 'FAILED' ||
            refreshJob.state === 'CANCELLED' ||
            finalizeError ||
            automaticApplyError ||
            analysisJob?.state === 'FAILED' ||
            analysisJob?.state === 'CANCELLED') && (
            <button type="button" onClick={onOpenJobs}>
              운영 관리에서 작업 확인
            </button>
          )}
        </div>
      ) : registered ? (
        <div className="sat-refresh-status">
          <p>
            이 후보의 NDVI가 등록되어 있습니다. 생성 작업은 반복 요청하지
            않습니다.
          </p>
        </div>
      ) : (
        <div className="sat-refresh-status">
          <p>
            품질 기준은 미확정입니다. 생성이 끝나면 AOI 유효 비율과 실패 사유를
            작업 결과에 기록합니다.
          </p>
          {!processable && (
            <p role="alert">
              적색·근적외선·품질 밴드 링크가 있는 후보만 처리할 수 있습니다.
            </p>
          )}
          <button
            type="button"
            className="sat-primary"
            disabled={processing || !processable}
            onClick={() => onProcess(item)}
          >
            {processing ? '요청 중…' : '이 후보로 NDVI 생성·등록·구간 분석'}
          </button>
        </div>
      )}
    </>
  );
}

export function SatellitePage({
  api,
  mountain,
  mountains,
  onMountainChange,
  onOpenImage,
  onOpenJobs,
  onOpenPublication,
}: Props) {
  const [revision, setRevision] = useState(0);
  const [inventory, setInventory] = useState<{
    mountainId: string;
    data?: MonitoringSources;
    jobs?: Job[];
  }>();
  const [year, setYear] = useState<number>();
  const [season, setSeason] = useState<Season>();
  const [asset, setAsset] = useState<string>();
  const [scene, setScene] = useState<Scene>();
  const [pending, setPending] = useState(false);
  const submitting = useRef(false);
  const [message, setMessage] = useState('');
  const [finalizingJobId, setFinalizingJobId] = useState<string>();
  const [finalizeError, setFinalizeError] = useState<{
    jobId: string;
    message: string;
  }>();
  const finalizing = useRef(new Set<string>());
  const finalizeAttempted = useRef(new Set<string>());
  const [autoApplyError, setAutoApplyError] = useState<{
    jobId: string;
    message: string;
  }>();
  const autoApplying = useRef(new Set<string>());
  const autoApplyAttempted = useRef(new Set<string>());
  const detail = useRef<HTMLElement>(null);
  const refresh = useCallback(() => setRevision((r) => r + 1), []);
  const refreshJobs = useCallback(async () => {
    const jobs = await api<Job[]>('/api/admin/jobs');
    const mountainJobs = jobs.filter(
      (j) =>
        ['NDVI', 'NDVI_REFRESH'].includes(j.kind) && j.mountainId === mountain,
    );
    setInventory((current) =>
      current?.mountainId === mountain
        ? { ...current, jobs: mountainJobs }
        : current,
    );
  }, [api, mountain]);
  useEffect(() => {
    if (!mountain) return;
    const controller = new AbortController();
    const init = { signal: controller.signal };
    void Promise.allSettled([
      api<MonitoringSources>(
        '/api/admin/mountains/' +
          encodeURIComponent(mountain) +
          '/monitoring-sources',
        init,
      ),
      api<Job[]>('/api/admin/jobs', init),
    ]).then(([list, jobs]) => {
      if (!controller.signal.aborted)
        setInventory({
          mountainId: mountain,
          data:
            list.status === 'fulfilled' && list.value.mountainId === mountain
              ? list.value
              : undefined,
          jobs:
            jobs.status === 'fulfilled'
              ? jobs.value.filter(
                  (j) =>
                    ['NDVI', 'NDVI_REFRESH'].includes(j.kind) &&
                    j.mountainId === mountain,
                )
              : undefined,
        });
    });
    return () => controller.abort();
  }, [api, mountain, revision]);
  const name = mountains.find((m) => m.id === mountain)?.name ?? '선택 산';
  const current = inventory?.mountainId === mountain ? inventory : undefined;
  const data = current?.data;
  const sources = data?.ndviSources ?? [];
  const finalizeRefresh = useCallback(
    async (jobId: string) => {
      if (finalizing.current.has(jobId) || finalizeAttempted.current.has(jobId))
        return;
      finalizing.current.add(jobId);
      setFinalizingJobId(jobId);
      finalizeAttempted.current.add(jobId);
      try {
        for (let attempt = 0; attempt < 3; attempt += 1) {
          try {
            await api(`/api/admin/jobs/${jobId}/ndvi-refresh/register`, post());
            setFinalizeError((currentError) =>
              currentError?.jobId === jobId ? undefined : currentError,
            );
            refresh();
            return;
          } catch (error) {
            const status = Number(String(error).match(/\((\d{3})\)/)?.[1]);
            const retryable =
              !Number.isFinite(status) ||
              status === 408 ||
              status === 429 ||
              status >= 500;
            if (!retryable || attempt === 2) {
              setFinalizeError({ jobId, message: String(error) });
              return;
            }
            await new Promise((resolve) =>
              window.setTimeout(resolve, 500 * 2 ** attempt),
            );
          }
        }
      } finally {
        finalizing.current.delete(jobId);
        setFinalizingJobId((currentJobId) =>
          currentJobId === jobId ? undefined : currentJobId,
        );
      }
    },
    [api, refresh],
  );
  const finalizeAnalysis = useCallback(
    async (jobId: string) => {
      if (
        autoApplying.current.has(jobId) ||
        autoApplyAttempted.current.has(jobId)
      )
        return;
      autoApplying.current.add(jobId);
      autoApplyAttempted.current.add(jobId);
      try {
        for (let attempt = 0; attempt < 3; attempt += 1) {
          try {
            await api(`/api/admin/jobs/${jobId}/ndvi-auto-publish`, post());
            setAutoApplyError((currentError) =>
              currentError?.jobId === jobId ? undefined : currentError,
            );
            refresh();
            return;
          } catch (error) {
            const status = Number(String(error).match(/\((\d{3})\)/)?.[1]);
            const retryable =
              !Number.isFinite(status) ||
              status === 408 ||
              status === 429 ||
              status >= 500;
            if (!retryable || attempt === 2) {
              setAutoApplyError({ jobId, message: String(error) });
              return;
            }
            await new Promise((resolve) =>
              window.setTimeout(resolve, 500 * 2 ** attempt),
            );
          }
        }
      } finally {
        autoApplying.current.delete(jobId);
      }
    },
    [api, refresh],
  );
  // A completed generation is registered automatically; that API enqueues segment analysis.
  useEffect(() => {
    for (const job of current?.jobs ?? [])
      if (
        job.kind === 'NDVI_REFRESH' &&
        job.state === 'SUCCEEDED' &&
        !job.appliedAt
      )
        void finalizeRefresh(job.id);
  }, [current?.jobs, finalizeRefresh]);
  useEffect(() => {
    for (const job of current?.jobs ?? [])
      if (
        job.kind === 'NDVI' &&
        job.request.automaticPublication &&
        job.state === 'SUCCEEDED' &&
        !job.appliedAt
      )
        void finalizeAnalysis(job.id);
  }, [current?.jobs, finalizeAnalysis]);
  const activeJobs = current?.jobs?.some((j) =>
    ['QUEUED', 'RUNNING'].includes(j.state),
  );
  useEffect(() => {
    if (!activeJobs) return;
    let polling = false;
    const poll = async () => {
      if (polling) return;
      polling = true;
      try {
        await refreshJobs();
      } catch {
        // Keep the last known status when a poll temporarily fails.
      } finally {
        polling = false;
      }
    };
    const timer = window.setInterval(() => void poll(), 4000);
    return () => window.clearInterval(timer);
  }, [activeJobs, refreshJobs]);
  const years = [...new Set(sources.map((s) => s.seasonYear))];
  if (data)
    years.push(
      ...[data.defaultSeason.seasonYear, year].filter(
        (v): v is number => v !== undefined && !years.includes(v),
      ),
    );
  const selectedYear = year ?? years[0];
  const selectedSeason =
    season ??
    sources.find((s) => s.seasonYear === selectedYear && canMap(s))?.season ??
    sources.find((s) => s.seasonYear === selectedYear)?.season ??
    data?.defaultSeason.season;
  const group = (key: Season) =>
    sources.filter((s) => s.season === key && s.seasonYear === selectedYear);
  const primary = (items: NdviSource[]) => items.find(canMap) ?? items[0];
  const items = selectedSeason ? group(selectedSeason) : [];
  const image = asset ? items.find((s) => s.assetId === asset) : primary(items);
  const refreshJob = scene
    ? current?.jobs?.find(
        (j) =>
          j.kind === 'NDVI_REFRESH' &&
          j.request.scene?.provider === 'earth-search' &&
          j.request.scene?.collection === scene.collection &&
          j.request.scene?.itemId === scene.id,
      )
    : undefined;
  const refreshAnalysisJob = current?.jobs?.find(
    (j) => j.id === refreshJob?.result?.analysisJobId,
  );
  const processPending =
    pending ||
    refreshJob?.state === 'QUEUED' ||
    refreshJob?.state === 'RUNNING';
  const refreshFinalizeError =
    finalizeError && finalizeError.jobId === refreshJob?.id
      ? finalizeError.message
      : undefined;
  async function startRefresh(item: Scene) {
    if (submitting.current || !mountain) return;
    submitting.current = true;
    setPending(true);
    setMessage('');
    try {
      const { id } = await api<{ id: string }>(
        `/api/admin/mountains/${encodeURIComponent(mountain)}/ndvi-refresh`,
        post({
          provider: 'earth-search',
          collection: item.collection,
          itemId: item.id,
        }),
      );
      setInventory((current) => {
        if (current?.mountainId !== mountain) return current;
        const job: Job = {
          id,
          kind: 'NDVI_REFRESH',
          mountainId: mountain,
          state: 'QUEUED',
          error: null,
          reviewedAt: null,
          appliedAt: null,
          request: {
            automaticPublication: true,
            scene: {
              provider: 'earth-search',
              collection: item.collection,
              itemId: item.id,
            },
          },
        };
        return {
          ...current,
          jobs: [
            ...(current.jobs ?? []).filter((existing) => existing.id !== id),
            job,
          ],
        };
      });
      void refreshJobs().catch(() => undefined);
    } catch (error) {
      setMessage(`NDVI 생성 요청 실패 · ${String(error)}`);
    } finally {
      submitting.current = false;
      setPending(false);
    }
  }
  return (
    <main className="admin-page satellite-page">
      <h1>위성영상 관리</h1>
      <p>산별 대표 관측영상을 확인하고 필요한 자료를 검색합니다.</p>
      <div className="sat-columns">
        <div className="sat-stack">
          <section className="sat-panel">
            <h2>계절별 보유 영상</h2>
            <div className="sat-fields">
              <label>
                대상 산
                <select
                  disabled={pending || !mountains.length}
                  value={mountain}
                  onChange={(e) => {
                    setInventory(undefined);
                    setYear(undefined);
                    setSeason(undefined);
                    setAsset(undefined);
                    setScene(undefined);
                    setMessage('');
                    onMountainChange(e.target.value);
                  }}
                >
                  {!mountain && <option value="">산 선택</option>}
                  {mountains.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                선택 연도
                <select
                  value={selectedYear ?? ''}
                  disabled={!data}
                  onChange={(e) => {
                    setYear(Number(e.target.value));
                    setAsset(undefined);
                    setScene(undefined);
                    setMessage('');
                  }}
                >
                  {[...new Set(years)]
                    .sort((a, b) => b - a)
                    .map((y) => (
                      <option key={y}>{y}</option>
                    ))}
                </select>
              </label>
              <button
                disabled={!mountain || !current || pending}
                onClick={refresh}
              >
                새로고침
              </button>
            </div>
            {!mountain ? (
              <p>대상 산을 선택하세요.</p>
            ) : !current ? (
              <p role="status">영상을 불러오는 중…</p>
            ) : !data ? (
              <p role="alert">보유 영상 조회 실패 · 새로고침하세요.</p>
            ) : (
              <div className="sat-cards">
                {seasons.map((key) => {
                  const list = group(key),
                    s = primary(list);
                  return (
                    <button
                      key={key}
                      aria-pressed={!scene && selectedSeason === key}
                      onClick={() => {
                        setSeason(key);
                        setAsset(undefined);
                        setScene(undefined);
                        setMessage('');
                      }}
                    >
                      <Preview
                        key={s ? (rasterPreviewUrl(mountain, s) ?? key) : key}
                        url={s ? rasterPreviewUrl(mountain, s) : null}
                        empty={s ? '미리보기 미제공' : '자료 없음'}
                      />
                      <strong>
                        {seasonName[key]}{' '}
                        {list.length > 1 && <small> · {list.length}건</small>}
                      </strong>
                      <span>
                        {s
                          ? (s.observedOn ?? '관측일 미확인')
                          : '보유 영상 없음'}
                      </span>
                      <b>
                        {s ? publication(s) + ' · ' + quality(s) : '미확보'}
                      </b>
                    </button>
                  );
                })}
              </div>
            )}
          </section>
          <SceneSearch
            api={api}
            mountain={mountain}
            name={name}
            sources={sources}
            selected={scene}
            onSelect={(item) => {
              setScene(item);
              setMessage('');
              if (item) detail.current?.scrollIntoView({ block: 'start' });
            }}
          />
        </div>
        <aside className="sat-stack">
          <section className="sat-panel sat-detail" ref={detail}>
            <h2>영상 상세</h2>
            {scene ? (
              <SceneDetail
                item={scene}
                registered={sources.find((s) => matches(s, scene))}
                refreshJob={refreshJob}
                analysisJob={refreshAnalysisJob}
                processing={processPending}
                finishing={Boolean(
                  refreshJob && finalizingJobId === refreshJob.id,
                )}
                finalizeError={refreshFinalizeError}
                automaticApplyError={
                  autoApplyError?.jobId === refreshAnalysisJob?.id
                    ? autoApplyError?.message
                    : undefined
                }
                onRetryAutomaticApply={() => {
                  if (!refreshAnalysisJob) return;
                  autoApplyAttempted.current.delete(refreshAnalysisJob.id);
                  setAutoApplyError(undefined);
                  void finalizeAnalysis(refreshAnalysisJob.id);
                }}
                message={message}
                onProcess={startRefresh}
                onOpenJobs={onOpenJobs}
              />
            ) : !data ? (
              <p>보유 현황을 확인하세요.</p>
            ) : (
              <>
                <h3>
                  {name} · {selectedYear}년{' '}
                  {selectedSeason && seasonName[selectedSeason]}
                </h3>
                {items.length > 1 && (
                  <select
                    aria-label="보유 영상"
                    value={image?.assetId ?? ''}
                    onChange={(e) => {
                      setAsset(e.target.value);
                      setMessage('');
                    }}
                  >
                    {items.map((s, i) => (
                      <option key={s.assetId} value={s.assetId}>
                        {i + 1}. {s.observedOn} · {publication(s)}
                      </option>
                    ))}
                  </select>
                )}
                {!image ? (
                  <p>선택한 조건에 등록된 영상이 없습니다.</p>
                ) : (
                  <>
                    <Preview
                      key={rasterPreviewUrl(mountain, image) ?? image.assetId}
                      url={rasterPreviewUrl(mountain, image)}
                    />
                    <dl>
                      <dt>영상 출처</dt>
                      <dd>
                        {image.sourceLabel ?? image.collection ?? '미확인'}
                      </dd>
                      <dt>실제 관측일</dt>
                      <dd>{image.observedOn ?? '미확인'}</dd>
                      <dt>자료 유형</dt>
                      <dd>NDVI · {quality(image)}</dd>
                      <dt>공개 상태</dt>
                      <dd>
                        {publication(image)}{' '}
                        {image.publicationRevision > 0 &&
                          '· R' + image.publicationRevision}
                      </dd>
                    </dl>
                    <button
                      className="sat-primary"
                      disabled={!canMap(image)}
                      onClick={() => onOpenImage(mountain, image)}
                    >
                      환경 지도에서 확인
                    </button>
                    <details>
                      <summary>분석 버전 및 원천 정보</summary>
                      <dl>
                        <dt>제공 기관</dt>
                        <dd>{image.provider ?? '미확인'}</dd>
                        <dt>컬렉션</dt>
                        <dd>{image.collection ?? '미확인'}</dd>
                        <dt>영상</dt>
                        <dd>{image.itemId ?? '연결 정보 없음'}</dd>
                        <dt>검증 구간</dt>
                        <dd>
                          {image.verifiedStatsCount} / {image.statsCount}
                        </dd>
                        <dt>알고리즘</dt>
                        <dd>{image.algorithmVersion ?? '미확인'}</dd>
                        <dt>원천 버전</dt>
                        <dd>{image.sourceVersion}</dd>
                        <dt>자료 ID</dt>
                        <dd>{image.assetId}</dd>
                        <dt>공개 분석 ID</dt>
                        <dd>{image.analysisId ?? '없음'}</dd>
                        <dt>설정 해시</dt>
                        <dd>{image.configHash ?? '없음'}</dd>
                      </dl>
                    </details>
                  </>
                )}
              </>
            )}
          </section>
          <section className="sat-panel">
            <h2>분석 작업과 결과</h2>
            <p>
              후보의 NDVI 생성·등록·구간 분석은 자동으로 이어집니다. 처리 상태와
              결과는 운영 관리에서 확인하세요.
            </p>
            <div className="sat-actions">
              <button type="button" onClick={onOpenJobs}>
                분석 작업 보기
              </button>
              <button type="button" onClick={onOpenPublication}>
                분석 결과 보기
              </button>
            </div>
          </section>
        </aside>
      </div>
    </main>
  );
}
