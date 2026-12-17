import { useCallback, useEffect, useRef, useState } from 'react';
import { post, type Api } from '../auth/adminApi';

type Job = {
  id: string;
  mountainId: string;
  kind: string;
  state: string;
  attempt: number;
  reviewedAt: string | null;
  appliedAt: string | null;
  error: string | null;
  result?: { summary: Record<string, unknown> };
};
type Version = { revision: number };
type Publication = Version & { scope: string };
type PublicationSummary = {
  pendingReview: number;
  active: number;
  previousRevisions: number;
};
type JobDetails = {
  id: string;
  attempts: unknown[];
  version?: Publication;
  history?: { revisions: Version[] };
};
type Asset = {
  asset_id: string;
  observed_on: string;
  source_label: string | null;
};

const states = {
  QUEUED: '대기',
  RUNNING: '실행 중',
  SUCCEEDED: '성공',
  FAILED: '실패',
  CANCELLED: '취소',
} as const;
const jobTone: Record<string, string> = {
  SUCCEEDED: 'success',
  QUEUED: 'warning',
  FAILED: 'error',
  RUNNING: 'info',
  CANCELLED: 'muted',
};

export function AnalysisJobs({
  mountain,
  mountains = [],
  onMountainChange,
  api,
  panel,
  onRegistered,
  onPublicationChanged,
}: {
  mountain: string;
  mountains?: { id: string; name: string }[];
  onMountainChange?: (id: string) => void;
  api: Api;
  panel: 'sources' | 'jobs' | 'publication';
  onRegistered?: () => void;
  onPublicationChanged?: () => void;
}) {
  const [jobs, setJobs] = useState<Job[]>();
  const [message, setMessage] = useState('');
  const [draft, setDraft] = useState<{ key: string; value: string }>();
  const [requestKind, setRequestKind] = useState<
    'INTAKE' | 'NDVI' | 'SUNLIGHT'
  >(panel === 'sources' ? 'INTAKE' : 'NDVI');
  const [assetId, setAssetId] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [assetResult, setAssetResult] = useState<{
    mountain: string;
    assets?: Asset[];
    error?: boolean;
  }>();
  const [kindFilter, setKindFilter] = useState('ALL');
  const [stateFilter, setStateFilter] = useState('ALL');
  const [details, setDetails] = useState<JobDetails>();
  const [publicationSummary, setPublicationSummary] = useState<{
    mountain: string;
    counts: PublicationSummary;
  }>();
  const [publishing, setPublishing] = useState(false);
  const publicationRequest = useRef<AbortController>(undefined);
  const listRequest = useRef<AbortController>(undefined);
  const detailRequest = useRef<AbortController>(undefined);

  const draftKey = `${panel}/${mountain}`;
  const request =
    panel === 'sources'
      ? {
          kind: 'INTAKE',
          mountainId: mountain,
          draft: {
            name: '',
            longitude: 127,
            latitude: 37.5,
            trailVersion: '',
            encoding: 'CP949',
            bounds: [],
            trails: [],
            dsm: [],
          },
        }
      : { kind: 'NDVI', mountainId: mountain, assetId: '' };
  const input =
    draft?.key === draftKey ? draft.value : JSON.stringify(request, null, 2);

  const refresh = useCallback(async () => {
    listRequest.current?.abort();
    const controller = new AbortController();
    listRequest.current = controller;
    const { signal } = controller;
    const loadJobs = api<Job[]>('/api/admin/jobs', { signal }).then((rows) => {
      if (!signal.aborted) setJobs(rows);
    });
    if (panel !== 'publication') return loadJobs;

    await Promise.all([
      loadJobs,
      api<PublicationSummary>(
        `/api/admin/jobs/publication-summary?mountain=${encodeURIComponent(mountain)}`,
        { signal },
      )
        .then((counts) => {
          if (!signal.aborted) setPublicationSummary({ mountain, counts });
        })
        .catch((error: unknown) => {
          if (!signal.aborted) setPublicationSummary(undefined);
          throw error;
        }),
    ]);
  }, [api, mountain, panel]);

  useEffect(() => {
    void refresh().catch((error: unknown) => {
      if (!(error instanceof Error && error.name === 'AbortError'))
        setMessage(String(error));
    });
    return () => listRequest.current?.abort();
  }, [refresh]);

  useEffect(
    () => () => {
      detailRequest.current?.abort();
      publicationRequest.current?.abort();
    },
    [api, mountain],
  );

  useEffect(() => {
    if (!mountain || panel === 'sources') return;
    const controller = new AbortController();
    void api<{ assets: Asset[] }>(
      `/api/admin/mountains/${encodeURIComponent(mountain)}/inputs`,
      { signal: controller.signal },
    )
      .then((data) => {
        if (!controller.signal.aborted)
          setAssetResult({ mountain, assets: data.assets });
      })
      .catch(() => {
        if (!controller.signal.aborted)
          setAssetResult({ mountain, error: true });
      });
    return () => controller.abort();
  }, [api, mountain, panel]);

  const perform = (
    action: () => Promise<unknown>,
    successMessage: (result: unknown) => string = () =>
      '작업 상태를 갱신했습니다.',
  ) => {
    setMessage('');
    void action()
      .then(async (result) => {
        await refresh();
        setDetails(undefined);
        setMessage(successMessage(result));
      })
      .catch((error: unknown) => setMessage(String(error)));
  };

  const view = async (job: Job) => {
    detailRequest.current?.abort();
    const controller = new AbortController();
    detailRequest.current = controller;
    const { signal } = controller;
    setDetails(undefined);
    const path = `/api/admin/jobs/${job.id}`;
    if (job.kind === 'INTAKE' || job.kind === 'NDVI_REFRESH') {
      const attempts = await api<unknown[]>(`${path}/attempts`, { signal });
      if (!signal.aborted) setDetails({ id: job.id, attempts });
      return;
    }
    const [attempts, version, history] = await Promise.all([
      api<unknown[]>(`${path}/attempts`, { signal }),
      api<Publication>(`${path}/publication`, { signal }),
      api<{ revisions: Version[] }>(`${path}/history`, { signal }),
    ]);
    if (!signal.aborted) setDetails({ id: job.id, attempts, version, history });
  };

  const changePublication = async (job: Job, restoreRevision?: number) => {
    if (
      publicationRequest.current ||
      details?.id !== job.id ||
      !details.version
    )
      return;
    const reviewedVersion = details.version;
    const path = `/api/admin/jobs/${job.id}`;
    const operation = restoreRevision === undefined ? 'publish' : 'restore';
    const revision =
      restoreRevision === undefined ? '' : `&revision=${restoreRevision}`;
    const changedMessage =
      '공개 상태가 변경되었습니다. 최신 목록과 상세를 다시 불러왔습니다. 개정을 확인한 뒤 다시 선택하세요.';
    const reload = async (message: string) => {
      await Promise.all([refresh(), view(job)]);
      setMessage(message);
    };

    const controller = new AbortController();
    publicationRequest.current = controller;
    const { signal } = controller;
    setPublishing(true);
    setMessage('');
    try {
      const latest = await api<Publication>(`${path}/publication`, {
        cache: 'no-store',
        signal,
      });
      if (signal.aborted) return;
      if (
        latest.scope !== reviewedVersion.scope ||
        latest.revision !== reviewedVersion.revision
      ) {
        await reload(changedMessage);
        return;
      }

      try {
        await api(
          `${path}/${operation}?expectedRevision=${latest.revision}${revision}`,
          {
            ...post(),
            signal,
          },
        );
      } catch (error) {
        if (!(error instanceof Error && error.message.includes('(409)')))
          throw error;
        await reload(changedMessage);
        return;
      }
      if (signal.aborted) return;
      onPublicationChanged?.();
      await reload('작업 상태를 갱신했습니다.');
    } catch (error) {
      if (signal.aborted) return;
      detailRequest.current?.abort();
      setDetails(undefined);
      setMessage(
        `공개 상태를 확인하지 못했습니다. 목록과 작업 상세를 다시 확인하세요. ${String(error)}`,
      );
    } finally {
      publicationRequest.current = undefined;
      setPublishing(false);
    }
  };

  const mountainJobs = jobs?.filter(
    (job) => !mountain || job.mountainId === mountain,
  );
  const rows = mountainJobs?.filter(
    (job) =>
      (panel !== 'sources' || job.kind === 'INTAKE') &&
      (panel !== 'publication' ||
        (['NDVI', 'SUNLIGHT'].includes(job.kind) &&
          job.state === 'SUCCEEDED')) &&
      (kindFilter === 'ALL' || job.kind === kindFilter) &&
      (stateFilter === 'ALL' || job.state === stateFilter),
  );
  const counts =
    publicationSummary?.mountain === mountain
      ? publicationSummary.counts
      : undefined;
  const currentJob = rows?.find((job) => job.id === details?.id);
  const currentVersion =
    details?.id === currentJob?.id ? details?.version : undefined;
  const currentAssets =
    assetResult?.mountain === mountain ? assetResult : undefined;

  return (
    <div className={`admin-jobs admin-jobs--${panel}`}>
      {panel !== 'sources' && (
        <section className="admin-metrics" aria-label="작업 상태 요약">
          {(panel === 'jobs'
            ? [
                ['대기', 'QUEUED'],
                ['실행 중', 'RUNNING'],
                ['성공', 'SUCCEEDED'],
                ['실패', 'FAILED'],
                ['취소', 'CANCELLED'],
              ]
            : [
                ['검수 대기', 'PENDING'],
                ['현재 활성', 'PUBLISHED'],
                ['이전 개정', 'HISTORY'],
              ]
          ).map(([label, state]) => {
            const count =
              state === 'PENDING'
                ? counts?.pendingReview
                : state === 'PUBLISHED'
                  ? counts?.active
                  : state === 'HISTORY'
                    ? counts?.previousRevisions
                    : mountainJobs?.filter((job) => job.state === state).length;
            return (
              <article className="admin-metric" key={label}>
                <span>{label}</span>
                <strong>{count ?? '—'}</strong>
                <small>
                  {state === 'HISTORY'
                    ? '산출물별 개정 이력'
                    : mountain || '전체 산'}
                </small>
              </article>
            );
          })}
        </section>
      )}

      <section
        className="admin-panel admin-job-filters"
        aria-label="작업 조회 조건"
      >
        <label>
          대상 산
          <select
            value={mountain}
            onChange={(event) => onMountainChange?.(event.target.value)}
            disabled={!onMountainChange}
          >
            <option value="">전체</option>
            {mountains.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          분석 유형
          <select
            value={kindFilter}
            onChange={(event) => setKindFilter(event.target.value)}
          >
            <option value="ALL">전체</option>
            <option value="INTAKE">원천자료 등록</option>
            <option value="NDVI_REFRESH">위성 후보 NDVI 생성</option>
            <option value="NDVI">NDVI</option>
            <option value="SUNLIGHT">잠재 일조</option>
          </select>
        </label>
        <label>
          작업 상태
          <select
            value={stateFilter}
            onChange={(event) => setStateFilter(event.target.value)}
          >
            <option value="ALL">전체</option>
            {Object.entries(states).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <button
          className="button"
          type="button"
          disabled={publishing}
          onClick={() =>
            void refresh().catch((error: unknown) => setMessage(String(error)))
          }
        >
          조회
        </button>
      </section>

      <section className="admin-panel admin-job-list" aria-label="작업 목록">
        <header>
          <div>
            <h2>
              {panel === 'publication'
                ? '분석 결과 목록'
                : panel === 'sources'
                  ? '원천자료 등록 작업'
                  : '분석 작업 목록'}
            </h2>
            <p>
              {rows
                ? `${rows.length}건 · 최신 요청 순`
                : '작업 상태와 실패 사유'}
            </p>
          </div>
          {message && <p role="status">{message}</p>}
        </header>
        {!rows ? (
          <p role="status">작업을 불러오는 중입니다.</p>
        ) : rows.length === 0 ? (
          <p>조건에 맞는 작업이 없습니다.</p>
        ) : (
          <div className="admin-table">
            <table>
              <thead>
                <tr>
                  <th scope="col">작업 ID</th>
                  <th scope="col">유형</th>
                  <th scope="col">대상 산</th>
                  <th scope="col">상태</th>
                  <th scope="col">시도</th>
                  <th scope="col">실패 사유</th>
                  <th scope="col">작업</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((job) => {
                  const path = `/api/admin/jobs/${job.id}`;
                  return (
                    <tr key={job.id}>
                      <td>
                        <code>{job.id.slice(0, 8)}</code>
                      </td>
                      <td>
                        {job.kind === 'NDVI_REFRESH'
                          ? '위성 후보 NDVI 생성'
                          : job.kind}
                      </td>
                      <td>{job.mountainId}</td>
                      <td>
                        <span className="badge" data-tone={jobTone[job.state]}>
                          {states[job.state as keyof typeof states] ??
                            job.state}
                        </span>
                      </td>
                      <td>{job.attempt}</td>
                      <td className="admin-job-error">{job.error ?? '—'}</td>
                      <td className="admin-job-actions">
                        <button
                          className="button"
                          type="button"
                          disabled={publishing}
                          onClick={() =>
                            void view(job).catch((error: unknown) => {
                              if (!(
                                error instanceof Error &&
                                error.name === 'AbortError'
                              ))
                                setMessage(String(error));
                            })
                          }
                        >
                          상세 보기
                        </button>
                        {['RUNNING', 'QUEUED'].includes(job.state) && (
                          <button
                            className="button"
                            type="button"
                            onClick={() =>
                              perform(() => api(`${path}/cancel`, post()))
                            }
                          >
                            취소
                          </button>
                        )}
                        {['FAILED', 'CANCELLED'].includes(job.state) && (
                          <button
                            className="button"
                            type="button"
                            onClick={() =>
                              perform(() => api(`${path}/retry`, post()))
                            }
                          >
                            재시도
                          </button>
                        )}
                        {panel === 'sources' &&
                          job.kind === 'INTAKE' &&
                          job.state === 'SUCCEEDED' &&
                          !job.appliedAt && (
                            <button
                              className="button"
                              type="button"
                              onClick={() =>
                                perform(async () => {
                                  await api(`${path}/register`, post());
                                  onRegistered?.();
                                })
                              }
                            >
                              미리보기 승인·등록
                            </button>
                          )}
                        {panel === 'publication' &&
                          job.state === 'SUCCEEDED' &&
                          (job.reviewedAt ? (
                            <button
                              className="button button-primary"
                              type="button"
                              disabled={
                                publishing ||
                                !currentVersion ||
                                currentJob?.id !== job.id
                              }
                              onClick={() => void changePublication(job)}
                            >
                              승인본 공개
                            </button>
                          ) : (
                            <button
                              className="button"
                              type="button"
                              onClick={() =>
                                perform(() => api(`${path}/review`, post()))
                              }
                            >
                              산출물 검수
                            </button>
                          ))}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <div className="admin-job-workbench">
        {(panel === 'jobs' || panel === 'sources') && (
          <form
            className="admin-panel admin-request-form"
            onSubmit={(event) => {
              event.preventDefault();
              perform(
                async () => {
                  const request =
                    requestKind === 'INTAKE'
                      ? JSON.parse(input)
                      : requestKind === 'NDVI'
                        ? { kind: requestKind, mountainId: mountain, assetId }
                        : {
                            kind: requestKind,
                            mountainId: mountain,
                            from: `${from}:00+09:00`,
                            to: `${to}:00+09:00`,
                          };
                  const job = await api<{ id: string }>(
                    '/api/admin/jobs',
                    post(request),
                  );
                  return job.id;
                },
                (id) => `요청 ID · ${String(id)}`,
              );
            }}
          >
            <header>
              <div>
                <h2>
                  {panel === 'sources' ? '원천자료 등록 요청' : '새 분석 요청'}
                </h2>
                <p>대상 산과 API에서 지원하는 분석 조건을 지정합니다.</p>
              </div>
            </header>
            {panel === 'sources' ? (
              <>
                <label>
                  원천자료 요청 내용 (JSON)
                  <textarea
                    rows={10}
                    value={input}
                    onChange={(event) =>
                      setDraft({ key: draftKey, value: event.target.value })
                    }
                    required
                    spellCheck={false}
                  />
                </label>
                <p>등록된 파일 ID와 산별 실제 경계·자료 정보를 입력하세요.</p>
              </>
            ) : (
              <>
                <label>
                  분석 유형
                  <select
                    value={requestKind}
                    onChange={(event) =>
                      setRequestKind(event.target.value as 'NDVI' | 'SUNLIGHT')
                    }
                  >
                    <option value="NDVI">NDVI 구간 통계</option>
                    <option value="SUNLIGHT">잠재 일조</option>
                  </select>
                </label>
                {requestKind === 'NDVI' ? (
                  <label>
                    NDVI 입력 자료
                    <select
                      value={assetId}
                      onChange={(event) => setAssetId(event.target.value)}
                      required
                      disabled={!currentAssets?.assets?.length}
                    >
                      <option value="">
                        {currentAssets?.error
                          ? '자료 목록 조회 실패'
                          : !mountain
                            ? '대상 산 선택 필요'
                            : !currentAssets
                              ? '자료 목록 불러오는 중'
                              : '등록된 자료 선택'}
                      </option>
                      {currentAssets?.assets?.map((asset) => (
                        <option key={asset.asset_id} value={asset.asset_id}>
                          {asset.observed_on.slice(0, 10)} ·{' '}
                          {asset.source_label ?? '출처 미제공'} ·{' '}
                          {asset.asset_id.slice(0, 8)}
                        </option>
                      ))}
                    </select>
                  </label>
                ) : (
                  <div className="admin-datetime-fields">
                    <label>
                      모의 시작 (한국시간)
                      <input
                        type="datetime-local"
                        value={from}
                        onChange={(event) => setFrom(event.target.value)}
                        required
                      />
                    </label>
                    <label>
                      모의 종료 (한국시간)
                      <input
                        type="datetime-local"
                        value={to}
                        onChange={(event) => setTo(event.target.value)}
                        required
                      />
                    </label>
                  </div>
                )}
              </>
            )}
            <button className="button button-primary" type="submit">
              {panel === 'sources' ? '등록 작업 요청' : '분석 요청 등록'}
            </button>
          </form>
        )}

        <section
          className="admin-panel admin-job-detail"
          aria-label="작업 상세"
        >
          {currentJob && details?.id === currentJob.id ? (
            <>
              <header>
                <div>
                  <p>작업 상세 · {currentJob.id}</p>
                  <h2>
                    {currentJob.mountainId} · {currentJob.kind}
                  </h2>
                </div>
                <span className="badge" data-tone={jobTone[currentJob.state]}>
                  {states[currentJob.state as keyof typeof states] ??
                    currentJob.state}
                </span>
              </header>
              <dl>
                <dt>실행 시도</dt>
                <dd>{currentJob.attempt}회</dd>
                <dt>요청 상태</dt>
                <dd>{currentJob.state}</dd>
                {currentVersion && (
                  <>
                    <dt>현재 공개 개정</dt>
                    <dd>{currentVersion.revision}</dd>
                  </>
                )}
              </dl>
              {currentJob.error && (
                <p className="admin-job-error-message" role="alert">
                  {currentJob.error}
                </p>
              )}
              {currentJob.result && (
                <>
                  <h3>산출물 요약</h3>
                  <pre>
                    {JSON.stringify(currentJob.result.summary, null, 2)}
                  </pre>
                </>
              )}
              <h3>실행 이력</h3>
              {details?.attempts.length ? (
                <ol className="admin-attempts">
                  {details?.attempts.map((attempt, index) => (
                    <li key={index}>{JSON.stringify(attempt)}</li>
                  ))}
                </ol>
              ) : (
                <p>실행 시도 이력이 없습니다.</p>
              )}
              {details.history && (
                <>
                  <h3>이전 공개 버전</h3>
                  {details.history.revisions.filter(
                    (item) =>
                      currentVersion && item.revision < currentVersion.revision,
                  ).length ? (
                    details.history.revisions
                      .filter(
                        (item) =>
                          currentVersion &&
                          item.revision < currentVersion.revision,
                      )
                      .map((item) => (
                        <button
                          className="button"
                          type="button"
                          key={item.revision}
                          disabled={publishing}
                          onClick={() =>
                            void changePublication(currentJob, item.revision)
                          }
                        >
                          개정 {item.revision} 복원
                        </button>
                      ))
                  ) : (
                    <p>복원할 이전 개정이 없습니다.</p>
                  )}
                </>
              )}
            </>
          ) : (
            <>
              <h2>
                {panel === 'publication' ? '검수 및 공개 상세' : '작업 상세'}
              </h2>
              <p>
                목록에서 작업을 선택하면 실행 결과와 이력을 확인할 수 있습니다.
              </p>
            </>
          )}
        </section>
      </div>
    </div>
  );
}
