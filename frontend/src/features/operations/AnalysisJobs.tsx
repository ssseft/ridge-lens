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
  request?: { automaticPublication?: boolean };
  result?: {
    summary: Record<string, unknown>;
    analysisJobId?: string;
    assetId?: string;
  };
};
type JobPage = {
  items: Job[];
  total: number;
  page: number;
  pageSize: number;
  hasActiveJobs: boolean;
};
type Version = { revision: number };
type Publication = Version & { scope: string };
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
  QUEUED: '대기 중',
  RUNNING: '분석 중',
  SUCCEEDED: '분석 완료',
  FAILED: '분석 실패',
  CANCELLED: '취소',
} as const;
const jobTone: Record<string, string> = {
  SUCCEEDED: 'success',
  QUEUED: 'muted',
  FAILED: 'error',
  RUNNING: 'info',
  CANCELLED: 'muted',
};

function jobKindLabel(job: Pick<Job, 'kind' | 'appliedAt'>) {
  if (job.kind === 'NDVI_REFRESH')
    return job.appliedAt ? '후보 NDVI 생성·등록' : '후보 NDVI 생성';
  if (job.kind === 'NDVI') return '등산로 구간 NDVI 분석';
  return job.kind;
}

function paginationItems(pageCount: number, currentPage: number) {
  if (pageCount <= 7) return Array.from({ length: pageCount }, (_, i) => i);
  const visible = [
    ...new Set([
      0,
      currentPage - 1,
      currentPage,
      currentPage + 1,
      pageCount - 1,
    ]),
  ]
    .filter((item) => item >= 0 && item < pageCount)
    .sort((a, b) => a - b);
  const items: (number | 'ellipsis')[] = [];
  visible.forEach((item, index) => {
    if (index > 0 && item - visible[index - 1] > 1) items.push('ellipsis');
    items.push(item);
  });
  return items;
}

function IndeterminateIndicator({ label }: { label: string }) {
  return (
    <span className="admin-job-indicator" role="img" aria-label={label}>
      <span />
      <span />
      <span />
      <span />
    </span>
  );
}

export function AnalysisJobs({
  mountain,
  mountains,
  api,
  panel,
  refreshRevision = 0,
  requestOpen = false,
  onRequestOpenChange,
  onRegistered,
  onPublicationChanged,
}: {
  mountain: string;
  mountains: { id: string; name: string }[];
  api: Api;
  panel: 'sources' | 'jobs' | 'publication';
  refreshRevision?: number;
  requestOpen?: boolean;
  onRequestOpenChange?: (open: boolean) => void;
  onRegistered?: (mountainId: string) => void;
  onPublicationChanged?: () => void;
}) {
  const [jobPage, setJobPage] = useState<JobPage>();
  const [page, setPage] = useState(0);
  const [loading, setLoading] = useState(true);
  const [listError, setListError] = useState('');
  const [message, setMessage] = useState('');
  const [requestKind, setRequestKind] = useState<'NDVI' | 'SUNLIGHT'>('NDVI');
  const [assetId, setAssetId] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const requestDialogOpen = requestOpen;
  const [assetResult, setAssetResult] = useState<{
    mountain: string;
    assets?: Asset[];
    error?: boolean;
  }>();
  const [details, setDetails] = useState<JobDetails>();
  const requestDialog = useRef<HTMLDialogElement>(null);
  const [publishing, setPublishing] = useState(false);
  const publicationRequest = useRef<AbortController>(undefined);
  const listRequest = useRef<AbortController>(undefined);
  const detailRequest = useRef<AbortController>(undefined);

  const refresh = useCallback(async () => {
    listRequest.current?.abort();
    const controller = new AbortController();
    listRequest.current = controller;
    const { signal } = controller;
    const query = new URLSearchParams({
      mountain,
      panel,
      page: String(page),
    });
    return api<JobPage>(`/api/admin/jobs/page?${query}`, { signal })
      .then((data) => {
        if (!signal.aborted) {
          setJobPage(data);
          setPage(data.page);
          setListError('');
        }
      })
      .catch((error: unknown) => {
        if (!signal.aborted) setListError(String(error));
        throw error;
      });
  }, [api, mountain, page, panel]);

  useEffect(() => {
    const request = refresh();
    const controller = listRequest.current;
    void request
      .catch(() => undefined)
      .finally(() => {
        if (!controller?.signal.aborted) setLoading(false);
      });
    return () => controller?.abort();
  }, [refresh, refreshRevision]);

  useEffect(() => {
    if (
      requestDialogOpen &&
      requestDialog.current &&
      !requestDialog.current.open
    )
      requestDialog.current.showModal();
    if (!requestDialogOpen && requestDialog.current?.open)
      requestDialog.current.close();
  }, [requestDialogOpen]);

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

  const currentPage = jobPage?.page === page ? jobPage : undefined;
  const rows = currentPage?.items;
  const hasActiveJobs = Boolean(currentPage?.hasActiveJobs);
  const currentJob = rows?.find((job) => job.id === details?.id);
  const currentVersion =
    details?.id === currentJob?.id ? details?.version : undefined;
  const currentAssets =
    assetResult?.mountain === mountain ? assetResult : undefined;
  const mountainName = (mountainId: string) =>
    mountains.find((item) => item.id === mountainId)?.name ?? mountainId;
  const currentJobIndex = currentJob
    ? (rows?.findIndex((job) => job.id === currentJob.id) ?? -1)
    : -1;
  const currentJobNumber =
    currentPage && currentJobIndex >= 0
      ? page * currentPage.pageSize + currentJobIndex + 1
      : undefined;

  useEffect(() => {
    if (!hasActiveJobs) return;
    let polling = false;
    const poll = async () => {
      if (polling) return;
      polling = true;
      try {
        await refresh();
      } catch (error) {
        if (!(error instanceof Error && error.name === 'AbortError'))
          setMessage(String(error));
      } finally {
        polling = false;
      }
    };
    const timer = window.setInterval(() => void poll(), 4000);
    return () => window.clearInterval(timer);
  }, [hasActiveJobs, refresh]);

  const closeRequestDialog = () => {
    onRequestOpenChange?.(false);
  };

  return (
    <div className={`admin-jobs admin-jobs--${panel}`}>
      <section className="admin-job-list" aria-label="작업 목록">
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
              {currentPage ? `전체 ${currentPage.total}건` : '작업 목록 조회'}
            </p>
          </div>
          {message && <p role="status">{message}</p>}
          <button
            className="button"
            type="button"
            disabled={publishing}
            onClick={() =>
              void refresh().catch((error: unknown) =>
                setMessage(String(error)),
              )
            }
          >
            새로고침
          </button>
        </header>
        {listError && <p role="alert">목록 조회에 실패했습니다. {listError}</p>}
        {!rows ? (
          loading ? (
            <p role="status">작업을 불러오는 중입니다.</p>
          ) : (
            <div className="admin-job-empty" role="status">
              <p>작업 목록을 표시할 수 없습니다.</p>
              <button
                className="button"
                type="button"
                onClick={() => {
                  setLoading(true);
                  void refresh()
                    .catch(() => undefined)
                    .finally(() => setLoading(false));
                }}
              >
                다시 시도
              </button>
            </div>
          )
        ) : rows.length === 0 ? (
          <p role="status">조건에 맞는 작업이 없습니다.</p>
        ) : (
          <div className="admin-table">
            <table className="analysis-table">
              <thead>
                <tr>
                  <th scope="col">
                    {panel === 'sources' ? '작업 ID' : '분석 ID'}
                  </th>
                  <th scope="col">유형</th>
                  <th scope="col">대상 산</th>
                  <th scope="col">상태</th>
                  <th scope="col">실패 사유</th>
                  <th scope="col">작업</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((job, rowIndex) => {
                  const path = `/api/admin/jobs/${job.id}`;
                  const linkedAnalysisIndex = job.result?.analysisJobId
                    ? rows.findIndex(
                        (item) => item.id === job.result?.analysisJobId,
                      )
                    : -1;
                  const linkedAnalysis =
                    linkedAnalysisIndex >= 0
                      ? rows[linkedAnalysisIndex]
                      : undefined;
                  const analysisNumber =
                    page * (currentPage?.pageSize ?? 10) + rowIndex + 1;
                  const linkedAnalysisNumber =
                    linkedAnalysisIndex >= 0
                      ? page * (currentPage?.pageSize ?? 10) +
                        linkedAnalysisIndex +
                        1
                      : undefined;
                  return (
                    <tr key={job.id}>
                      <td>
                        {panel === 'sources' ? (
                          <code>{job.id.slice(0, 8)}</code>
                        ) : (
                          analysisNumber
                        )}
                      </td>
                      <td>
                        {jobKindLabel(job)}
                        {job.kind === 'NDVI_REFRESH' &&
                          job.result?.analysisJobId && (
                            <small className="admin-job-linked-analysis">
                              {linkedAnalysisNumber === undefined
                                ? '연결 분석 작업'
                                : `연결 분석 ID · ${linkedAnalysisNumber}`}
                              {linkedAnalysis &&
                                ` · ${states[linkedAnalysis.state as keyof typeof states] ?? linkedAnalysis.state}`}
                            </small>
                          )}
                      </td>
                      <td>{mountainName(job.mountainId)}</td>
                      <td>
                        <div className="admin-job-state">
                          <span
                            className="badge"
                            data-tone={jobTone[job.state]}
                          >
                            {states[job.state as keyof typeof states] ??
                              job.state}
                          </span>
                          {job.state === 'RUNNING' && (
                            <div className="admin-job-progress">
                              <IndeterminateIndicator
                                label={`${mountainName(job.mountainId)} ${jobKindLabel(job)} 진행 중`}
                              />
                            </div>
                          )}
                          {job.state === 'QUEUED' && (
                            <small>처리 순서를 기다리는 중</small>
                          )}
                        </div>
                        {job.request?.automaticPublication && (
                          <small>
                            {job.appliedAt
                              ? '환경 지도 자동 반영 완료'
                              : '환경 지도 자동 반영 대기'}
                          </small>
                        )}
                      </td>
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
                        {job.kind === 'INTAKE' &&
                          job.state === 'SUCCEEDED' &&
                          !job.appliedAt && (
                            <button
                              className="button"
                              type="button"
                              onClick={() =>
                                perform(async () => {
                                  await api(`${path}/register`, post());
                                  onRegistered?.(job.mountainId);
                                })
                              }
                            >
                              미리보기 승인·등록
                            </button>
                          )}
                        {panel === 'publication' &&
                          job.state === 'SUCCEEDED' &&
                          (job.request?.automaticPublication ? (
                            <span
                              className="badge"
                              data-tone={job.appliedAt ? 'success' : 'info'}
                            >
                              {job.appliedAt
                                ? '자동 지도 반영 완료'
                                : '자동 지도 반영 대기'}
                            </span>
                          ) : job.appliedAt ? (
                            <span className="badge" data-tone="success">
                              공개 적용 완료
                            </span>
                          ) : job.reviewedAt ? (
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
        {rows && currentPage && (
          <footer className="admin-pagination">
            <p>
              전체 {currentPage.total}건 ·{' '}
              {currentPage.total === 0
                ? '0–0건 표시'
                : `${page * currentPage.pageSize + 1}–${Math.min(
                    (page + 1) * currentPage.pageSize,
                    currentPage.total,
                  )}건 표시`}
            </p>
            <nav aria-label="작업 목록 페이지">
              <button
                className="button"
                type="button"
                aria-label="이전 페이지"
                disabled={page === 0}
                onClick={() => {
                  setDetails(undefined);
                  setListError('');
                  setLoading(true);
                  setPage((value) => Math.max(0, value - 1));
                }}
              >
                이전
              </button>
              {paginationItems(
                Math.max(
                  1,
                  Math.ceil(currentPage.total / currentPage.pageSize),
                ),
                page,
              ).map((item, index) =>
                item === 'ellipsis' ? (
                  <span key={`ellipsis-${index}`} aria-hidden="true">
                    …
                  </span>
                ) : (
                  <button
                    className="button"
                    type="button"
                    key={item}
                    aria-current={page === item ? 'page' : undefined}
                    onClick={() => {
                      setDetails(undefined);
                      setListError('');
                      setLoading(true);
                      setPage(item);
                    }}
                  >
                    {item + 1}
                  </button>
                ),
              )}
              <button
                className="button"
                type="button"
                aria-label="다음 페이지"
                disabled={
                  page + 1 >=
                  Math.ceil(currentPage.total / currentPage.pageSize)
                }
                onClick={() => {
                  setDetails(undefined);
                  setListError('');
                  setLoading(true);
                  setPage((value) => value + 1);
                }}
              >
                다음
              </button>
            </nav>
          </footer>
        )}
      </section>

      <div className="admin-job-workbench">
        <section
          className="admin-panel admin-job-detail"
          aria-label="작업 상세"
        >
          {currentJob && details?.id === currentJob.id ? (
            <>
              <header>
                <div>
                  <p>
                    {panel === 'sources'
                      ? `작업 상세 · ${currentJob.id}`
                      : `분석 상세 · 분석 ID ${currentJobNumber ?? '—'}`}
                  </p>
                  <h2>
                    {mountainName(currentJob.mountainId)} ·{' '}
                    {jobKindLabel(currentJob)}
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
              {currentJob.state === 'RUNNING' && (
                <div className="admin-job-detail-progress" role="status">
                  <IndeterminateIndicator label="분석 작업 진행 중" />
                  <span>분석이 진행 중입니다.</span>
                </div>
              )}
              {currentJob.state === 'QUEUED' && (
                <p className="admin-job-detail-waiting" role="status">
                  작업 처리 순서를 기다리고 있습니다.
                </p>
              )}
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
      <dialog
        className="admin-request-dialog"
        ref={requestDialog}
        onCancel={(event) => {
          event.preventDefault();
          closeRequestDialog();
        }}
        onClose={closeRequestDialog}
      >
        <form
          onSubmit={(event) => {
            event.preventDefault();
            if (!mountain) {
              setMessage('먼저 대상 산을 선택하세요.');
              return;
            }
            perform(
              async () => {
                const request =
                  requestKind === 'NDVI'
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
              (id) => {
                closeRequestDialog();
                return `요청 ID · ${String(id)}`;
              },
            );
          }}
        >
          <header>
            <div>
              <p>운영 관리 / 분석 작업</p>
              <h2>새 분석 요청</h2>
              <p>대상 산 · {mountain || '산을 선택하세요'}</p>
            </div>
            <button
              className="button"
              type="button"
              aria-label="분석 요청 창 닫기"
              onClick={closeRequestDialog}
            >
              닫기
            </button>
          </header>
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
          <footer>
            <button
              className="button"
              type="button"
              onClick={closeRequestDialog}
            >
              취소
            </button>
            <button
              className="button button-primary"
              type="submit"
              disabled={!mountain || publishing}
            >
              분석 요청 등록
            </button>
          </footer>
        </form>
      </dialog>
    </div>
  );
}
