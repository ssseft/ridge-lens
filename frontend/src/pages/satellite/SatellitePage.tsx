import { useCallback, useState, useEffect, useRef } from 'react';
import { post, type Api } from '../../features/auth/adminApi';
import { NdviRegistration } from '../../features/raster/NdviRegistration';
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
  SUCCEEDED: '분석 완료',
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
function SceneDetail({
  item,
  registered,
  api,
  open,
  refreshJob,
  analysisJob,
  processing,
  finishing,
  finalizeError,
  onProcess,
  onRetryRefresh,
  onRetryFinalize,
  onRetryAnalysis,
  onChanged,
}: {
  item: Scene;
  registered?: NdviSource;
  api: Api;
  open: (asset: NdviSource) => void;
  refreshJob?: Job;
  analysisJob?: Job;
  processing: boolean;
  finishing: boolean;
  finalizeError?: string;
  onProcess: (item: Scene) => void;
  onRetryRefresh: (job: Job) => void;
  onRetryFinalize: (job: Job) => void;
  onRetryAnalysis: (job: Job) => void;
  onChanged: () => void;
}) {
  const bands = ['red', 'nir', 'scl'].filter((key) => item.assets[key]?.href);
  const processable = ['red', 'nir', 'scl'].every((key) =>
    Boolean(item.assets[key]?.href),
  );
  const cloud = item.properties['eo:cloud_cover'];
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
      {registered ? (
        <button className="sat-primary" onClick={() => open(registered)}>
          등록된 NDVI 확인
        </button>
      ) : (
        <p>연결된 NDVI가 없습니다.</p>
      )}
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
                      ? 'NDVI 등록 및 구간 분석 요청 완료'
                      : finishing
                        ? 'NDVI 생성 완료 · 등록 및 분석 요청 중'
                        : 'NDVI 생성 완료 · 등록 연결 중'}
          </strong>
          {refreshJob.state === 'QUEUED' && (
            <p>대기 상태가 계속되면 분석 작업 Worker 실행 여부를 확인하세요.</p>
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
            <p>
              구간 분석 · {states[analysisJob.state] ?? analysisJob.state}
              {analysisJob.state === 'SUCCEEDED' ? ' · 검수 대기' : ''}
              {analysisJob.error ? ` · ${analysisJob.error}` : ''}
            </p>
          )}
          {finalizeError && (
            <p role="alert">등록·분석 연결 실패 · {finalizeError}</p>
          )}
          {refreshJob.state === 'FAILED' || refreshJob.state === 'CANCELLED' ? (
            <button type="button" onClick={() => onRetryRefresh(refreshJob)}>
              생성 재시도
            </button>
          ) : null}
          {refreshJob.state === 'SUCCEEDED' &&
            !refreshJob.appliedAt &&
            finalizeError && (
              <button type="button" onClick={() => onRetryFinalize(refreshJob)}>
                등록·분석 연결 재시도
              </button>
            )}
          {analysisJob &&
            ['FAILED', 'CANCELLED'].includes(analysisJob.state) && (
              <button
                type="button"
                onClick={() => onRetryAnalysis(analysisJob)}
              >
                구간 분석 재시도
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
            품질 기준은 미확정입니다. 생성 결과에는 AOI 유효 비율과 실패 사유를
            표시하며 자동 공개하지 않습니다.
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
      {refreshJob?.state === 'SUCCEEDED' &&
        refreshJob.appliedAt &&
        refreshJob.result?.assetId && (
          <section
            className="sat-refresh-status"
            aria-label="생성된 NDVI 산출물"
          >
            <h4>생성된 NDVI 결과</h4>
            <Preview
              key={refreshJob.id}
              url={`/api/admin/jobs/${refreshJob.id}/ndvi-refresh/raster-content`}
            />
            {refreshJob.result.summary?.quality && (
              <p>
                AOI 유효 비율 ·{' '}
                {typeof refreshJob.result.summary.quality.ndvi_ratio ===
                'number'
                  ? `${(refreshJob.result.summary.quality.ndvi_ratio * 100).toFixed(1)}%`
                  : '계산 불가'}
                {' · '}구름·그림자 마스크 적용 · 품질 기준 미확정
              </p>
            )}
            {analysisJob?.state === 'SUCCEEDED' &&
              analysisJob.result?.summary &&
              typeof analysisJob.result.summary.segmentsWithMean === 'number' &&
              typeof analysisJob.result.summary.segmentCount === 'number' && (
                <p>
                  구간 분석 · {analysisJob.result.summary.segmentsWithMean}/
                  {analysisJob.result.summary.segmentCount}개 구간에서 NDVI 산출
                </p>
              )}
            {analysisJob?.state === 'SUCCEEDED' && (
              <CandidatePublication
                api={api}
                job={analysisJob}
                source={registered}
                onChanged={onChanged}
              />
            )}
          </section>
        )}
    </>
  );
}

function CandidatePublication({
  api,
  job,
  source,
  onChanged,
}: {
  api: Api;
  job: Job;
  source?: NdviSource;
  onChanged: () => void;
}) {
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState('');
  const published =
    source &&
    ['PUBLISHED', 'REFERENCE_ONLY'].includes(source.publicationStatus);

  async function review() {
    setPending(true);
    setMessage('');
    try {
      await api(`/api/admin/jobs/${job.id}/review`, post());
      setMessage('검수가 완료됐습니다. 확인 후 공개할 수 있습니다.');
      onChanged();
    } catch (error) {
      setMessage(`검수 실패 · ${String(error)}`);
    } finally {
      setPending(false);
    }
  }

  async function publish() {
    setPending(true);
    setMessage('');
    try {
      const current = await api<{ revision: number }>(
        `/api/admin/jobs/${job.id}/publication`,
        { cache: 'no-store' },
      );
      await api(
        `/api/admin/jobs/${job.id}/publish?expectedRevision=${current.revision}`,
        post(),
      );
      setMessage(`공개 개정 R${current.revision + 1}이 적용됐습니다.`);
      onChanged();
    } catch (error) {
      setMessage(
        String(error).includes('(409)')
          ? '공개 버전이 변경됐습니다. 새로고침 후 다시 확인하세요.'
          : `공개 실패 · ${String(error)}`,
      );
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="sat-review-actions">
      <h4>검수 및 공개</h4>
      {published ? (
        <p role="status">
          {source?.publicationStatus === 'REFERENCE_ONLY'
            ? '참고용 공개'
            : '공개'}{' '}
          · R{source?.publicationRevision}
        </p>
      ) : job.reviewedAt ? (
        <>
          <p>검수 완료 · 아직 공개되지 않았습니다.</p>
          <button
            type="button"
            className="sat-primary"
            disabled={pending}
            onClick={() => void publish()}
          >
            {pending ? '공개 처리 중…' : '검수 결과 공개'}
          </button>
        </>
      ) : (
        <>
          <p>NDVI 미리보기와 구간 분석 결과를 확인한 뒤 검수를 완료하세요.</p>
          <button
            type="button"
            disabled={pending}
            onClick={() => void review()}
          >
            {pending ? '검수 처리 중…' : '산출물 검수 완료'}
          </button>
        </>
      )}
      {message && <p role="status">{message}</p>}
    </div>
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
    revision: number;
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
  const [requestedAsset, setRequestedAsset] = useState<string>();
  const [finalizeError, setFinalizeError] = useState<{
    jobId: string;
    message: string;
  }>();
  const finalizing = useRef(new Set<string>());
  const finalizeAttempted = useRef(new Set<string>());
  const detail = useRef<HTMLElement>(null);
  const refresh = useCallback(() => setRevision((r) => r + 1), []);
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
          revision,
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
  const current = inventory?.revision === revision ? inventory : undefined;
  const data = current?.data;
  const sources = data?.ndviSources ?? [];
  const finalizeRefresh = useCallback(
    async (jobId: string, retry = false) => {
      if (retry) finalizeAttempted.current.delete(jobId);
      if (finalizing.current.has(jobId) || finalizeAttempted.current.has(jobId))
        return;
      finalizing.current.add(jobId);
      finalizeAttempted.current.add(jobId);
      try {
        await api(`/api/admin/jobs/${jobId}/ndvi-refresh/register`, post());
        setFinalizeError((currentError) =>
          currentError?.jobId === jobId ? undefined : currentError,
        );
        refresh();
      } catch (error) {
        setFinalizeError({ jobId, message: String(error) });
      } finally {
        finalizing.current.delete(jobId);
      }
    },
    [api, refresh],
  );
  useEffect(() => {
    for (const job of current?.jobs ?? [])
      if (
        job.kind === 'NDVI_REFRESH' &&
        job.state === 'SUCCEEDED' &&
        !job.appliedAt
      )
        void finalizeRefresh(job.id);
  }, [current?.jobs, finalizeRefresh]);
  const activeJobs = current?.jobs?.some((j) =>
    ['QUEUED', 'RUNNING'].includes(j.state),
  );
  useEffect(() => {
    if (!activeJobs) return;
    const timer = window.setTimeout(refresh, 4000);
    return () => window.clearTimeout(timer);
  }, [activeJobs, refresh, revision]);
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
  const job = image
    ? current?.jobs?.find(
        (j) => j.kind === 'NDVI' && j.request.asset?.id === image.assetId,
      )
    : undefined;
  const active = job?.state === 'RUNNING' || job?.state === 'QUEUED';
  const retry = job?.state === 'FAILED' || job?.state === 'CANCELLED';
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
  const open = (s: NdviSource) => {
    setScene(undefined);
    setYear(s.seasonYear);
    setSeason(s.season);
    setAsset(s.assetId);
    setMessage('');
  };
  async function enqueue() {
    if (!image || submitting.current || active) return;
    submitting.current = true;
    setRequestedAsset(image.assetId);
    setMessage('');
    setPending(true);
    try {
      if (retry && job)
        await api('/api/admin/jobs/' + job.id + '/retry', post());
      else
        await api(
          '/api/admin/jobs',
          post({ kind: 'NDVI', mountainId: mountain, assetId: image.assetId }),
        );
      setMessage('분석을 요청했습니다. 새로고침으로 진행 상태를 확인하세요.');
      refresh();
    } catch (error) {
      setMessage(
        String(error).includes('(409)')
          ? '동일 작업이 있거나 상태가 변경되었습니다. 새로고침하세요.'
          : '요청 실패 · 작업 목록과 입력 자료를 확인한 후 다시 시도하세요.',
      );
    } finally {
      submitting.current = false;
      setPending(false);
    }
  }
  async function startRefresh(item: Scene) {
    if (submitting.current || !mountain) return;
    submitting.current = true;
    setPending(true);
    setMessage('');
    try {
      await api(
        `/api/admin/mountains/${encodeURIComponent(mountain)}/ndvi-refresh`,
        post({
          provider: 'earth-search',
          collection: item.collection,
          itemId: item.id,
        }),
      );
      setMessage(
        '후보 처리 작업을 등록했습니다. 진행 상태를 자동으로 확인합니다.',
      );
      refresh();
    } catch (error) {
      setMessage(`NDVI 생성 요청 실패 · ${String(error)}`);
    } finally {
      submitting.current = false;
      setPending(false);
    }
  }
  const retryJob = async (jobToRetry: Job) => {
    try {
      await api(`/api/admin/jobs/${jobToRetry.id}/retry`, post());
      setMessage('작업을 다시 요청했습니다.');
      refresh();
    } catch (error) {
      setMessage(`재시도 실패 · ${String(error)}`);
    }
  };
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
                  onChange={(e) => onMountainChange(e.target.value)}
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
                        key={s?.rasterUrl ?? key}
                        url={s && canMap(s) ? s.rasterUrl : null}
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
                api={api}
                open={open}
                refreshJob={refreshJob}
                analysisJob={refreshAnalysisJob}
                processing={processPending}
                finishing={Boolean(
                  refreshJob && finalizing.current.has(refreshJob.id),
                )}
                finalizeError={refreshFinalizeError}
                onProcess={startRefresh}
                onRetryRefresh={(jobToRetry) => void retryJob(jobToRetry)}
                onRetryFinalize={(jobToRetry) =>
                  void finalizeRefresh(jobToRetry.id, true)
                }
                onRetryAnalysis={(jobToRetry) => void retryJob(jobToRetry)}
                onChanged={refresh}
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
                      key={image.rasterUrl ?? image.assetId}
                      url={canMap(image) ? image.rasterUrl : null}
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
            <h2>분석 적용 과정</h2>
            <dl>
              <dt>01 영상 확보</dt>
              <dd>
                {scene ? '후보 정보 저장' : image ? 'NDVI 등록 완료' : '미선택'}
              </dd>
              <dt>02 품질 확인</dt>
              <dd>{!scene && image ? quality(image) : '유효 픽셀 · 구름'}</dd>
              <dt>03 식생지수 산출</dt>
              <dd>NDVI</dd>
              <dt>04 분석 적용</dt>
              <dd>
                {!scene && image?.publicationStatus === 'REFERENCE_ONLY'
                  ? '구름·그림자 마스크 미확인 · 정식 집계 제외'
                  : '검수 후 공개'}
              </dd>
            </dl>
            {!scene && image && (
              <>
                {!current?.jobs ? (
                  <p role="alert">작업 목록 조회 실패</p>
                ) : job ? (
                  <p>
                    최근 구간 분석 · {states[job.state] ?? job.state}{' '}
                    {job.state === 'SUCCEEDED' &&
                      (job.reviewedAt ? '· 검수 완료' : '· 검수 대기')}
                  </p>
                ) : (
                  <p>최근 100건에 해당 분석 작업 없음</p>
                )}
                {job?.error && <p role="alert">{job.error}</p>}
                {current?.jobs &&
                  (retry ||
                    (!job &&
                      ['REGISTERED', 'LEGACY', 'VERSION_MISMATCH'].includes(
                        image.publicationStatus,
                      ))) && (
                    <button disabled={pending} onClick={() => void enqueue()}>
                      {pending
                        ? '요청 중…'
                        : retry
                          ? '구간 분석 재시도'
                          : 'NDVI 구간 분석 요청'}
                    </button>
                  )}
                {message && requestedAsset === image.assetId && (
                  <p role="status">{message}</p>
                )}
              </>
            )}
            <details>
              <summary>원본 수집 및 NDVI 등록</summary>
              <p>
                검색으로 저장한 후보 중 같은 산과 계절의 적색·근적외선·품질
                밴드를 기존 수동 도구(analysis.refresh_season)로 수집하고 NDVI를
                생성합니다. 승인된 영역 품질 기준을 적용하세요. 이미 처리한
                자료는 아래에서 등록할 수 있습니다.
              </p>
              <NdviRegistration
                api={api}
                mountain={mountain}
                onRegistered={refresh}
              />
            </details>
            <div className="sat-actions">
              <button onClick={onOpenJobs}>전체 작업 이력</button>
              <button onClick={onOpenPublication}>전체 검수·개정 관리</button>
            </div>
          </section>
        </aside>
      </div>
    </main>
  );
}
