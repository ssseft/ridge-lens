import { useEffect, useState, type FormEvent } from 'react';
import { inspectionState, seoulTime } from './Inspections';
import { post, type Api } from '../auth/adminApi';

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
  async function refresh() {
    setRows(await api<Inspection[]>(path));
  }
  useEffect(() => {
    const controller = new AbortController();
    void api<Inspection[]>(path, { signal: controller.signal })
      .then((items) => {
        if (!controller.signal.aborted) setRows(items);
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
  return (
    <div className="admin-grid">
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
      <section aria-label="점검 및 조치 이력">
        <h3>점검 및 조치 이력</h3>
        <button
          type="button"
          onClick={() =>
            void refresh().catch((e: unknown) => setMessage(String(e)))
          }
        >
          점검 이력 조회
        </button>
        {message && <p role="status">{message}</p>}
        {!rows && !message && (
          <p role="status">점검 이력을 불러오는 중입니다.</p>
        )}
        {rows?.length === 0 && <p>등록된 점검 이력이 없습니다.</p>}
        <ul className="admin-records">
          {rows?.map((row) => {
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
                <p>
                  조치{' '}
                  {
                    { NONE: '없음', OPEN: '처리 중', DONE: '완료' }[
                      row.observation.actionStatus
                    ]
                  }
                  {row.observation.actionAt &&
                    ` · ${seoulTime.format(new Date(row.observation.actionAt))}`}
                </p>
                {row.observation.actionSummary && (
                  <p>{row.observation.actionSummary}</p>
                )}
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
      </section>
    </div>
  );
}
