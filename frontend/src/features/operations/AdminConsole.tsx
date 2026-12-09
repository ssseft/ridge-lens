import { useEffect, useState, type FormEvent } from 'react';
import { inspectionState, seoulTime } from '../inspection/Inspections';

type Session = { username: string; csrf: string };
type Api = <T>(path: string, init?: RequestInit) => Promise<T>;
type Draft = {
  observedAt: string;
  observedUntil: string | null;
  longitude: number | null;
  latitude: number | null;
  snowState: keyof typeof inspectionState;
  iceState: keyof typeof inspectionState;
  facilityNote: string;
  privateNote: string;
  actionAt: string | null;
  actionStatus: 'NONE' | 'OPEN' | 'DONE';
  actionSummary: string;
};
type Inspection = {
  id: string;
  revision: number;
  observation: Draft;
  author: string;
  reviewedAt: string | null;
};
const post = (value?: unknown): RequestInit =>
  value === undefined
    ? { method: 'POST' }
    : {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(value),
      };

export function AdminConsole({
  mountain,
  segment,
}: {
  mountain?: string;
  segment?: string;
}) {
  const [session, setSession] = useState<Session | null>();
  const [tab, setTab] = useState<'inspection' | 'operations'>('inspection');
  const [error, setError] = useState('');
  const api = async <T,>(path: string, init?: RequestInit): Promise<T> => {
    const headers = new Headers(init?.headers);
    if (session) headers.set('X-RidgeLens-CSRF', session.csrf);
    const response = await fetch(path, { ...init, headers });
    if (!response.ok) throw new Error(`요청 실패 (${response.status})`);
    const text = await response.text();
    return (text ? JSON.parse(text) : undefined) as T;
  };
  useEffect(() => {
    const controller = new AbortController();
    void fetch('/api/admin/session', { signal: controller.signal })
      .then(async (response) => {
        setSession(response.ok ? ((await response.json()) as Session) : null);
      })
      .catch(() => {
        if (!controller.signal.aborted) setSession(null);
      });
    return () => controller.abort();
  }, []);
  const login = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    setError('');
    try {
      setSession(
        await api<Session>('/api/admin/session', {
          ...post({
            username: data.get('username'),
            password: data.get('password'),
          }),
          headers: {
            'Content-Type': 'application/json',
            'X-RidgeLens-Login': '1',
          },
        }),
      );
    } catch {
      setError('관리자 계정을 확인해 주세요.');
    }
  };
  if (session === undefined)
    return <p role="status">관리자 세션 확인 중입니다.</p>;
  if (!session)
    return (
      <form className="trail-details" onSubmit={(event) => void login(event)}>
        <h2>관리자 로그인</h2>
        <label>
          계정 <input name="username" autoComplete="username" required />
        </label>
        <label>
          비밀번호{' '}
          <input
            name="password"
            type="password"
            autoComplete="current-password"
            required
          />
        </label>
        <button type="submit">로그인</button>
        {error && <p role="alert">{error}</p>}
      </form>
    );
  return (
    <section className="trail-details" aria-label="관리자">
      <h2>관리자 · {session.username}</h2>
      <button
        type="button"
        onClick={() => {
          void api('/api/admin/logout', post())
            .then(() => setSession(null))
            .catch(() => setError('로그아웃 실패'));
        }}
      >
        로그아웃
      </button>
      <button
        type="button"
        aria-pressed={tab === 'inspection'}
        onClick={() => setTab('inspection')}
      >
        현장 점검
      </button>
      <button
        type="button"
        aria-pressed={tab === 'operations'}
        onClick={() => setTab('operations')}
      >
        자료·분석 관리
      </button>
      {error && <p role="alert">{error}</p>}
      {tab === 'inspection' ? (
        mountain && segment ? (
          <InspectionEditor
            key={`${mountain}/${segment}`}
            path={`/api/admin/mountains/${encodeURIComponent(mountain)}/trails/${encodeURIComponent(segment)}/inspections`}
            api={api}
          />
        ) : (
          <p>지도에서 점검할 구간을 선택하세요.</p>
        )
      ) : (
        <Operations
          key={mountain ?? 'none'}
          mountain={mountain ?? ''}
          api={api}
        />
      )}
    </section>
  );
}

function localTime(value?: string | null) {
  return value
    ? new Date(new Date(value).getTime() + 9 * 3600000)
        .toISOString()
        .slice(0, 16)
    : '';
}

function InspectionEditor({ path, api }: { path: string; api: Api }) {
  const [record, setRecord] = useState<Inspection>();
  const [rows, setRows] = useState<Inspection[]>([]);
  const [message, setMessage] = useState('');
  const [formVersion, setFormVersion] = useState(0);
  async function refresh() {
    setRows(await api<Inspection[]>(path));
  }
  const perform = (action: () => Promise<unknown>) => {
    setMessage('');
    void action()
      .then(refresh)
      .then(() => setMessage('저장했습니다.'))
      .catch((e: unknown) => setMessage(String(e)));
  };
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const time = (name: string) =>
      form.get(name) ? `${String(form.get(name))}:00+09:00` : null;
    const number = (name: string) =>
      form.get(name) ? Number(form.get(name)) : null;
    const input = {
      observedAt: time('observedAt'),
      observedUntil: time('observedUntil'),
      longitude: number('longitude'),
      latitude: number('latitude'),
      snowState: form.get('snowState'),
      iceState: form.get('iceState'),
      facilityNote: form.get('facilityNote'),
      privateNote: form.get('privateNote'),
      actionAt: time('actionAt'),
      actionStatus: form.get('actionStatus'),
      actionSummary: form.get('actionSummary'),
    };
    perform(async () => {
      await api(
        record
          ? `${path}/${record.id}/revisions?expectedRevision=${record.revision}`
          : path,
        post(input),
      );
      setRecord(undefined);
      setFormVersion((value) => value + 1);
    });
  };
  const current = record?.observation;
  return (
    <>
      <form key={formVersion} onSubmit={submit}>
        <h3>{record ? `점검 정정 · 개정 ${record.revision}` : '점검 등록'}</h3>
        <label>
          관찰 시각 (한국시간){' '}
          <input
            type="datetime-local"
            name="observedAt"
            required
            defaultValue={localTime(current?.observedAt)}
          />
        </label>
        <label>
          관찰 종료 (한국시간){' '}
          <input
            type="datetime-local"
            name="observedUntil"
            defaultValue={localTime(current?.observedUntil)}
          />
        </label>
        <label>
          경도{' '}
          <input
            type="number"
            step="any"
            name="longitude"
            defaultValue={current?.longitude ?? ''}
          />
        </label>
        <label>
          위도{' '}
          <input
            type="number"
            step="any"
            name="latitude"
            defaultValue={current?.latitude ?? ''}
          />
        </label>
        {(['snowState', 'iceState'] as const).map((name) => (
          <label key={name}>
            {name === 'snowState' ? '잔설' : '결빙'}
            <select name={name} defaultValue={current?.[name] ?? 'UNKNOWN'}>
              {Object.entries(inspectionState).map(([key, value]) => (
                <option key={key} value={key}>
                  {value}
                </option>
              ))}
            </select>
          </label>
        ))}
        <label>
          시설물 이상{' '}
          <textarea name="facilityNote" defaultValue={current?.facilityNote} />
        </label>
        <label>
          비공개 메모{' '}
          <textarea name="privateNote" defaultValue={current?.privateNote} />
        </label>
        <label>
          조치 시각 (한국시간){' '}
          <input
            type="datetime-local"
            name="actionAt"
            defaultValue={localTime(current?.actionAt)}
          />
        </label>
        <label>
          조치 상태{' '}
          <select
            name="actionStatus"
            defaultValue={current?.actionStatus ?? 'NONE'}
          >
            <option value="NONE">조치 없음</option>
            <option value="OPEN">처리 중</option>
            <option value="DONE">완료</option>
          </select>
        </label>
        <label>
          검수 후 공개할 조치 요약{' '}
          <textarea
            name="actionSummary"
            defaultValue={current?.actionSummary}
          />
        </label>
        <button type="submit">{record ? '정정 저장' : '기록 저장'}</button>
        {record && (
          <button
            type="button"
            onClick={() => {
              setRecord(undefined);
              setFormVersion((value) => value + 1);
            }}
          >
            정정 취소
          </button>
        )}
      </form>
      <button
        type="button"
        onClick={() =>
          void refresh().catch((e: unknown) => setMessage(String(e)))
        }
      >
        점검 이력 조회
      </button>
      {message && <p role="status">{message}</p>}
      <ul>
        {rows.map((row) => {
          const latest = !rows.some(
            (other) => other.id === row.id && other.revision > row.revision,
          );
          return (
            <li key={`${row.id}:${row.revision}`}>
              {seoulTime.format(new Date(row.observation.observedAt))} · 개정{' '}
              {row.revision} · {row.author}
              {' · '}
              {row.reviewedAt ? '검수됨' : '비공개'}
              <p>
                잔설 {inspectionState[row.observation.snowState]} · 결빙{' '}
                {inspectionState[row.observation.iceState]}
              </p>
              {latest && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      setRecord(row);
                      setFormVersion((value) => value + 1);
                    }}
                  >
                    정정
                  </button>
                  {!row.reviewedAt && (
                    <button
                      type="button"
                      onClick={() =>
                        perform(() =>
                          api(
                            `${path}/${row.id}/review?expectedRevision=${row.revision}`,
                            post(),
                          ),
                        )
                      }
                    >
                      검수·공개
                    </button>
                  )}
                </>
              )}
            </li>
          );
        })}
      </ul>
    </>
  );
}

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

function Operations({ mountain, api }: { mountain: string; api: Api }) {
  const [jobs, setJobs] = useState<Job[]>([]);
  const [message, setMessage] = useState('');
  const [input, setInput] = useState(
    JSON.stringify(
      {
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
  const [inputs, setInputs] = useState<unknown>();
  const [details, setDetails] = useState<{
    id: string;
    attempts: unknown;
    version?: Version;
    history?: { revisions: Version[] };
  }>();
  const [uploaded, setUploaded] = useState<{ name: string; id: string }[]>([]);
  const refresh = async () => setJobs(await api<Job[]>('/api/admin/jobs'));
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
  const upload = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const file = new FormData(event.currentTarget).get('file');
    if (!(file instanceof File) || !file.size) return;
    perform(async () => {
      const result = await api<{ name: string; id: string }>(
        '/api/admin/files',
        {
          method: 'POST',
          body: file,
          headers: {
            'Content-Type': 'application/octet-stream',
            'X-File-Name': encodeURIComponent(file.name),
          },
        },
      );
      setUploaded((previous) => [...previous, result]);
    });
  };
  return (
    <>
      <form onSubmit={upload}>
        <label>
          등산로 ZIP 또는 DSM 파일 <input name="file" type="file" required />
        </label>
        <button type="submit">원천 파일 올리기</button>
      </form>
      {uploaded.length > 0 && (
        <ul>
          {uploaded.map((file) => (
            <li key={file.id}>
              {file.name} · <code>{file.id}</code>
            </li>
          ))}
        </ul>
      )}
      <form
        onSubmit={(event) => {
          event.preventDefault();
          const form = new FormData(event.currentTarget);
          perform(async () => {
            const result = await api<{ assetId: string }>(
              '/api/raster-assets',
              { method: 'POST', body: form },
            );
            setMessage(`NDVI 자료 ID · ${result.assetId}`);
          });
        }}
      >
        <label>
          NDVI 검수 manifest <textarea name="manifest" required />
        </label>
        <label>
          NDVI GeoTIFF <input name="file" type="file" required />
        </label>
        <button type="submit">NDVI 원천 등록</button>
      </form>
      <form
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
          자료 등록은 INTAKE, NDVI는 NDVI와 assetId, 일조는 SUNLIGHT와 from·to를
          사용합니다.
        </p>
        <button type="submit">미리보기·분석 요청</button>
      </form>
      <button type="button" onClick={() => perform(refresh)}>
        작업 상태 새로고침
      </button>
      {mountain && (
        <button
          type="button"
          onClick={() =>
            perform(async () =>
              setInputs(
                await api(
                  `/api/admin/mountains/${encodeURIComponent(mountain)}/inputs`,
                ),
              ),
            )
          }
        >
          현재 산의 입력 자료
        </button>
      )}
      {inputs != null && <pre>{JSON.stringify(inputs, null, 2)}</pre>}
      {message && <p role="status">{message}</p>}
      <ul>
        {jobs.map((job) => {
          const path = `/api/admin/jobs/${job.id}`;
          const version = details?.id === job.id ? details.version : undefined;
          return (
            <li key={job.id}>
              <p>
                {job.mountainId} · {job.kind} · {job.state} · 시도 {job.attempt}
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
                (job.kind === 'INTAKE' ? (
                  !job.appliedAt && (
                    <button
                      type="button"
                      onClick={() =>
                        perform(() => api(`${path}/register`, post()))
                      }
                    >
                      미리보기 승인·등록
                    </button>
                  )
                ) : !job.reviewedAt ? (
                  <button
                    type="button"
                    onClick={() => perform(() => api(`${path}/review`, post()))}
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
    </>
  );
}
