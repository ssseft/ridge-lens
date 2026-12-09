import { useEffect, useState } from 'react';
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

export function AnalysisJobs({
  mountain,
  api,
  panel,
  onRegistered,
  onPublicationChanged,
}: {
  mountain: string;
  api: Api;
  panel: 'overview' | 'sources' | 'jobs' | 'publication';
  onRegistered?: () => void;
  onPublicationChanged?: () => void;
}) {
  const [jobs, setJobs] = useState<Job[]>();
  const [message, setMessage] = useState('');
  const [input, setInput] = useState(
    JSON.stringify(
      panel === 'jobs'
        ? { kind: 'NDVI', mountainId: mountain, assetId: '' }
        : {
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
          },
      null,
      2,
    ),
  );
  const [details, setDetails] = useState<{
    id: string;
    attempts: unknown;
    version?: Version;
    history?: { revisions: Version[] };
  }>();
  const refresh = async () => setJobs(await api<Job[]>('/api/admin/jobs'));
  useEffect(() => {
    const controller = new AbortController();
    void api<Job[]>('/api/admin/jobs', { signal: controller.signal })
      .then((rows) => {
        if (!controller.signal.aborted) setJobs(rows);
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) setMessage(String(error));
      });
    return () => controller.abort();
  }, [api]);
  const perform = (action: () => Promise<unknown>) => {
    setMessage('');
    void action()
      .then(refresh)
      .catch((e: unknown) => setMessage(String(e)));
  };
  const view = async (job: Job) => {
    const prefix = `/api/admin/jobs/${job.id}`;
    const attempts = await api<unknown>(`${prefix}/attempts`);
    if (job.kind === 'INTAKE') setDetails({ id: job.id, attempts });
    else
      setDetails({
        id: job.id,
        attempts,
        version: await api<Version>(`${prefix}/publication`),
        history: await api<{ revisions: Version[] }>(`${prefix}/history`),
      });
  };
  const rows = jobs?.filter(
    (job) =>
      (panel !== 'overview' || !mountain || job.mountainId === mountain) &&
      (panel === 'sources'
        ? job.kind === 'INTAKE'
        : panel === 'publication'
          ? job.kind !== 'INTAKE' && job.state === 'SUCCEEDED'
          : true),
  );
  return (
    <>
      {(panel === 'sources' || panel === 'jobs') && (
        <form
          className="admin-card"
          onSubmit={(event) => {
            event.preventDefault();
            perform(async () => {
              const job = await api<{ id: string }>(
                '/api/admin/jobs',
                post(JSON.parse(input)),
              );
              setMessage(`요청 ID · ${job.id}`);
            });
          }}
        >
          <label>
            미리보기 또는 분석 요청 JSON
            <textarea
              rows={14}
              value={input}
              onChange={(event) => setInput(event.target.value)}
              required
            />
          </label>
          <p>
            자료 등록은 INTAKE, NDVI는 NDVI와 assetId, 일조는 SUNLIGHT와
            from·to를 사용합니다.
          </p>
          <button type="submit">미리보기·분석 요청</button>
        </form>
      )}
      <section className="admin-card" aria-label="작업 목록">
        <h2>
          {panel === 'publication'
            ? '검수 가능한 산출물'
            : panel === 'sources'
              ? '원천자료 등록 작업'
              : '분석 작업 목록'}
        </h2>
        <button
          type="button"
          onClick={() =>
            void refresh().catch((error: unknown) => setMessage(String(error)))
          }
        >
          작업 상태 새로고침
        </button>
        {message && <p role="status">{message}</p>}
        {!rows && !message && <p role="status">작업을 불러오는 중입니다.</p>}
        {rows?.length === 0 && <p>표시할 작업이 없습니다.</p>}
        <ul className="admin-records">
          {rows?.map((job) => {
            const path = `/api/admin/jobs/${job.id}`;
            const version =
              details?.id === job.id ? details.version : undefined;
            return (
              <li key={job.id}>
                <p>
                  {job.mountainId} · {job.kind} · {job.state} · 시도{' '}
                  {job.attempt}
                  {job.error && ` · ${job.error}`}
                </p>
                {job.result && (
                  <pre>{JSON.stringify(job.result.summary, null, 2)}</pre>
                )}
                <button type="button" onClick={() => perform(() => view(job))}>
                  시도·버전 이력
                </button>
                {['RUNNING', 'QUEUED'].includes(job.state) && (
                  <button
                    type="button"
                    onClick={() => perform(() => api(`${path}/cancel`, post()))}
                  >
                    취소
                  </button>
                )}
                {['FAILED', 'CANCELLED'].includes(job.state) && (
                  <button
                    type="button"
                    onClick={() => perform(() => api(`${path}/retry`, post()))}
                  >
                    재시도
                  </button>
                )}
                {job.state === 'SUCCEEDED' &&
                  (panel === 'publication' || panel === 'sources') &&
                  (job.kind === 'INTAKE' ? (
                    !job.appliedAt && (
                      <button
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
                    )
                  ) : !job.reviewedAt ? (
                    <button
                      type="button"
                      onClick={() =>
                        perform(() => api(`${path}/review`, post()))
                      }
                    >
                      산출물 검수
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={!version}
                      onClick={() =>
                        perform(async () => {
                          await api(
                            `${path}/publish?expectedRevision=${version?.revision}`,
                            post(),
                          );
                          onPublicationChanged?.();
                          await view(job);
                        })
                      }
                    >
                      승인본 공개
                    </button>
                  ))}
                {details?.id === job.id && (
                  <>
                    <pre>{JSON.stringify(details.attempts, null, 2)}</pre>
                    {version && <p>현재 공개 개정 · {version.revision}</p>}
                    {details.history?.revisions
                      .filter(
                        (item) => version && item.revision < version.revision,
                      )
                      .map((item) => (
                        <button
                          type="button"
                          key={item.revision}
                          onClick={() =>
                            perform(async () => {
                              await api(
                                `${path}/restore?expectedRevision=${version?.revision}&revision=${item.revision}`,
                                post(),
                              );
                              onPublicationChanged?.();
                              await view(job);
                            })
                          }
                        >
                          개정 {item.revision} 복원
                        </button>
                      ))}
                  </>
                )}
              </li>
            );
          })}
        </ul>
      </section>
    </>
  );
}
