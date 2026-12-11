import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { inspectionState, seoulTime } from './Inspections';
import { post, type Api } from '../auth/adminApi';
import './inspection.css';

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
function localTime(value?: string | null) {
  return value
    ? new Date(new Date(value).getTime() + 9 * 3600000)
        .toISOString()
        .slice(0, 16)
    : '';
}

export function InspectionEditor({ path, api }: { path: string; api: Api }) {
  const [record, setRecord] = useState<Inspection>();
  const [rows, setRows] = useState<Inspection[]>();
  const [message, setMessage] = useState('');
  const [formVersion, setFormVersion] = useState(0);
  const createRecord = () => {
    setRecord(undefined);
    setMessage('');
    setFormVersion((value) => value + 1);
  };
  async function refresh() {
    const items = await api<Inspection[]>(path);
    setRows(items);
    setRecord((current) =>
      current
        ? (items
            .filter((row) => row.id === current.id)
            .sort((a, b) => b.revision - a.revision)[0] ?? current)
        : undefined,
    );
  }
  useEffect(() => {
    const controller = new AbortController();
    void api<Inspection[]>(path, { signal: controller.signal })
      .then((items) => {
        if (!controller.signal.aborted) {
          setRows(items);
          const latest = [...items].sort(
            (a, b) =>
              new Date(b.observation.observedAt).getTime() -
                new Date(a.observation.observedAt).getTime() ||
              b.revision - a.revision,
          )[0];
          if (latest) setRecord((current) => current ?? latest);
        }
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) setMessage(String(error));
      });
    return () => controller.abort();
  }, [api, path]);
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
  const latestRows = useMemo(
    () =>
      rows?.filter(
        (row) =>
          !rows.some(
            (other) => other.id === row.id && other.revision > row.revision,
          ),
      ) ?? [],
    [rows],
  );
  const pendingCount = latestRows.filter((row) => !row.reviewedAt).length;
  const openActions = latestRows.filter(
    (row) => row.observation.actionStatus === 'OPEN',
  ).length;
  const doneActions = latestRows.filter(
    (row) => row.observation.actionStatus === 'DONE',
  ).length;
  const revisions = record
    ? (rows
        ?.filter((row) => row.id === record.id)
        .sort((a, b) => b.revision - a.revision) ?? [])
    : [];
  return (
    <div className="inspection-editor">
      <section className="inspection-metrics" aria-label="선택 구간 점검 현황">
        {[
          ['등록 기록', rows ? String(latestRows.length) : '—'],
          ['검수 대기', rows ? String(pendingCount) : '—'],
          ['조치 진행', rows ? String(openActions) : '—'],
          ['조치 완료', rows ? String(doneActions) : '—'],
        ].map(([label, value]) => (
          <article className="inspection-metric" key={label}>
            <span>{label}</span>
            <strong>{value}</strong>
            <small>선택 구간 기준</small>
          </article>
        ))}
      </section>
      <div className="inspection-columns">
        <aside className="inspection-record-list" aria-label="점검 기록 목록">
          <header>
            <h3>대상 및 기록 목록</h3>
            <div>
              <button className="button" type="button" onClick={createRecord}>
                새 점검 기록
              </button>
              <button
                className="button"
                type="button"
                onClick={() =>
                  void refresh().catch((e: unknown) => setMessage(String(e)))
                }
              >
                새로고침
              </button>
            </div>
          </header>
          {message && <p role="status">{message}</p>}
          {!rows && !message && (
            <p role="status">점검 이력을 불러오는 중입니다.</p>
          )}
          {rows?.length === 0 && <p>등록된 점검 이력이 없습니다.</p>}
          <ul>
            {latestRows.map((row) => (
              <li key={row.id}>
                <button
                  className="inspection-record-card"
                  type="button"
                  aria-pressed={record?.id === row.id}
                  onClick={() => {
                    setRecord(row);
                    setMessage('');
                    setFormVersion((value) => value + 1);
                  }}
                >
                  <strong>
                    {seoulTime.format(new Date(row.observation.observedAt))}
                  </strong>
                  <span>{row.reviewedAt ? '검수 완료' : '검수 대기'}</span>
                  <small>
                    잔설 {inspectionState[row.observation.snowState]} · 결빙{' '}
                    {inspectionState[row.observation.iceState]}
                  </small>
                  <small>
                    조치{' '}
                    {
                      { NONE: '없음', OPEN: '진행 중', DONE: '완료' }[
                        row.observation.actionStatus
                      ]
                    }
                  </small>
                </button>
                {!row.reviewedAt && (
                  <button
                    className="inspection-review-button"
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
              </li>
            ))}
          </ul>
          <p className="inspection-list-note">
            이전 개정은 보존되며 최신 개정만 현재 상태로 표시합니다.
          </p>
        </aside>

        <form
          className="inspection-record-form"
          key={formVersion}
          onSubmit={submit}
        >
          <header>
            <div>
              <p className="inspection-eyebrow">실제 관찰 기록</p>
              <h3>
                {record
                  ? `점검 기록 · 개정 ${record.revision}`
                  : '새 점검 기록'}
              </h3>
            </div>
          </header>
          <div className="inspection-form-grid">
            <label>
              관찰 시각 (한국시간)
              <input
                type="datetime-local"
                name="observedAt"
                required
                defaultValue={localTime(current?.observedAt)}
              />
            </label>
            <label>
              기록 담당
              <input value={record?.author ?? '로그인한 관리자'} readOnly />
            </label>
            <label>
              관찰 종료 (한국시간)
              <input
                type="datetime-local"
                name="observedUntil"
                defaultValue={localTime(current?.observedUntil)}
              />
            </label>
            <label>
              시설물 이상
              <textarea
                name="facilityNote"
                defaultValue={current?.facilityNote}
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
              조치 상태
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
              조치 시각 (한국시간)
              <input
                type="datetime-local"
                name="actionAt"
                defaultValue={localTime(current?.actionAt)}
              />
            </label>
            <label className="inspection-form-wide">
              비공개 메모 / 후속 확인
              <textarea
                name="privateNote"
                defaultValue={current?.privateNote}
              />
            </label>
            <label className="inspection-form-wide">
              검수 후 공개할 조치 요약
              <textarea
                name="actionSummary"
                defaultValue={current?.actionSummary}
              />
            </label>
            <label>
              경도
              <input
                type="number"
                step="any"
                name="longitude"
                defaultValue={current?.longitude ?? ''}
              />
            </label>
            <label>
              위도
              <input
                type="number"
                step="any"
                name="latitude"
                defaultValue={current?.latitude ?? ''}
              />
            </label>
          </div>
          <footer>
            <span>관찰과 조치 시각은 별도로 저장됩니다.</span>
            <button className="button button-primary" type="submit">
              {record ? '정정 기록 저장' : '기록 저장'}
            </button>
          </footer>
        </form>

        <aside
          className="inspection-record-detail"
          aria-label="기록 및 조치 상세"
        >
          <h3>기록 및 조치 이력</h3>
          {record ? (
            <>
              <dl>
                <dt>관찰 시각</dt>
                <dd>
                  {seoulTime.format(new Date(record.observation.observedAt))}
                </dd>
                <dt>작성자</dt>
                <dd>{record.author}</dd>
                <dt>기록 상태</dt>
                <dd>
                  {record.reviewedAt ? '검수 완료' : '비공개 · 검수 대기'}
                </dd>
                <dt>잔설 / 결빙</dt>
                <dd>
                  {inspectionState[current?.snowState ?? 'UNKNOWN']} /{' '}
                  {inspectionState[current?.iceState ?? 'UNKNOWN']}
                </dd>
                <dt>조치 상태</dt>
                <dd>
                  {current?.actionStatus === 'DONE'
                    ? '완료'
                    : current?.actionStatus === 'OPEN'
                      ? '처리 중'
                      : '조치 없음'}
                </dd>
              </dl>
              {current?.actionAt && (
                <p>
                  조치 시각 · {seoulTime.format(new Date(current.actionAt))}
                </p>
              )}
              {current?.actionSummary && <p>{current.actionSummary}</p>}
              {current?.facilityNote && <p>{current.facilityNote}</p>}
              <h4>기록 개정 이력</h4>
              <ul className="inspection-revisions">
                {revisions.map((revision) => (
                  <li key={revision.revision}>
                    <strong>개정 {revision.revision}</strong>
                    <span>{revision.author}</span>
                    <small>
                      {revision.reviewedAt
                        ? `검수 ${seoulTime.format(new Date(revision.reviewedAt))}`
                        : '검수 대기'}
                    </small>
                  </li>
                ))}
              </ul>
              <div className="inspection-revision-note">
                개정 {record.revision} ·{' '}
                {record.reviewedAt
                  ? '검수 시각이 기록되어 있습니다.'
                  : '검수 후 공개됩니다.'}
              </div>
            </>
          ) : (
            <p>
              목록에서 기록을 선택하면 관찰 상태와 조치 내용을 확인할 수
              있습니다.
            </p>
          )}
        </aside>
      </div>
    </div>
  );
}
