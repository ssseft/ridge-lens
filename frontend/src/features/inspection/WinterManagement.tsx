import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type FormEvent,
} from 'react';
import { post, type Api } from '../auth/adminApi';
import './winter-management.css';

type Focus = 'ROUTINE' | 'SNOW' | 'ICE';
type PlanStatus = 'PLANNED' | 'CANCELLED';
type ActionType =
  'SNOW_CLEARANCE' | 'ICE_TREATMENT' | 'TEMPORARY_CONTROL' | 'OTHER';
type ActionStatus = 'PLANNED' | 'IN_PROGRESS' | 'COMPLETED' | 'CANCELLED';

type TrailCollection = {
  features: { id: string; properties: { name: string | null } }[];
};

type MaintenanceAction = {
  id: string;
  revision: number;
  actionType: ActionType;
  plannedOn: string;
  status: ActionStatus;
  completedAt: string | null;
  note: string | null;
  author: string;
  recordedAt: string;
};

type InspectionPlan = {
  id: string;
  mountainId: string;
  segmentId: string;
  sourceVersion: string;
  revision: number;
  scheduledOn: string;
  focus: Focus;
  assignee: string | null;
  note: string | null;
  status: PlanStatus;
  author: string;
  recordedAt: string;
  actions: MaintenanceAction[];
};

const focusLabels: Record<Focus, string> = {
  ROUTINE: '정기 점검',
  SNOW: '적설·제설 확인',
  ICE: '결빙·노면 확인',
};
const planStatusLabels: Record<PlanStatus, string> = {
  PLANNED: '예정',
  CANCELLED: '취소',
};
const actionTypeLabels: Record<ActionType, string> = {
  SNOW_CLEARANCE: '제설',
  ICE_TREATMENT: '결빙 완화·처리',
  TEMPORARY_CONTROL: '임시 통제·안내',
  OTHER: '기타 조치',
};
const actionStatusLabels: Record<ActionStatus, string> = {
  PLANNED: '예정',
  IN_PROGRESS: '진행 중',
  COMPLETED: '완료',
  CANCELLED: '취소',
};

function dateTimeInput(value: string | null) {
  if (!value) return '';
  const date = new Date(value);
  return new Date(date.getTime() + 9 * 60 * 60 * 1000)
    .toISOString()
    .slice(0, 16);
}

function dateTimeText(value: string | null) {
  if (!value) return '';
  return new Intl.DateTimeFormat('ko-KR', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'Asia/Seoul',
  }).format(new Date(value));
}

function segmentName(
  segments: TrailCollection['features'] | undefined,
  segmentId: string,
) {
  const segment = segments?.find((feature) => feature.id === segmentId);
  return segment?.properties.name
    ? `${segment.properties.name} · 구간 ${segmentId}`
    : `구간 ${segmentId}`;
}

export function WinterManagement({
  mountainId,
  mountainName,
  segmentId,
  api,
}: {
  mountainId: string;
  mountainName: string;
  segmentId?: string;
  api: Api;
}) {
  const [segments, setSegments] = useState<TrailCollection['features']>();
  const [plans, setPlans] = useState<InspectionPlan[]>();
  const [selectedSegment, setSelectedSegment] = useState(segmentId ?? '');
  const [message, setMessage] = useState('');
  const [pending, setPending] = useState(false);

  const planPath = `/api/admin/mountains/${encodeURIComponent(mountainId)}/winter-plans`;
  const trailPath = `/api/mountains/${encodeURIComponent(mountainId)}/trails`;

  const refresh = useCallback(async () => {
    if (!mountainId) {
      setPlans([]);
      setSegments([]);
      return;
    }
    const controller = new AbortController();
    try {
      const [trailCollection, inspectionPlans] = await Promise.all([
        api<TrailCollection>(trailPath, { signal: controller.signal }),
        api<InspectionPlan[]>(planPath, { signal: controller.signal }),
      ]);
      setSegments(trailCollection.features);
      setPlans(inspectionPlans);
    } finally {
      controller.abort();
    }
  }, [api, mountainId, planPath, trailPath]);

  useEffect(() => {
    const controller = new AbortController();
    if (!mountainId) {
      return () => controller.abort();
    }
    void Promise.all([
      api<TrailCollection>(trailPath, { signal: controller.signal }),
      api<InspectionPlan[]>(planPath, { signal: controller.signal }),
    ])
      .then(([trailCollection, inspectionPlans]) => {
        if (controller.signal.aborted) return;
        setSegments(trailCollection.features);
        setPlans(inspectionPlans);
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) setMessage(String(error));
      });
    return () => controller.abort();
  }, [api, mountainId, planPath, trailPath]);

  const activePlans = useMemo(
    () => plans?.filter((plan) => plan.status === 'PLANNED') ?? [],
    [plans],
  );
  const actions = useMemo(
    () => plans?.flatMap((plan) => plan.actions) ?? [],
    [plans],
  );
  const counts = {
    activePlans: activePlans.length,
    planned: actions.filter((action) => action.status === 'PLANNED').length,
    inProgress: actions.filter((action) => action.status === 'IN_PROGRESS')
      .length,
    completed: actions.filter((action) => action.status === 'COMPLETED').length,
  };

  async function submit(
    event: FormEvent<HTMLFormElement>,
    action: () => Promise<unknown>,
    successMessage: string,
  ) {
    event.preventDefault();
    setPending(true);
    setMessage('');
    try {
      await action();
      await refresh();
      setMessage(successMessage);
    } catch (error) {
      setMessage(String(error));
    } finally {
      setPending(false);
    }
  }

  function createPlan(event: FormEvent<HTMLFormElement>) {
    const form = new FormData(event.currentTarget);
    return submit(
      event,
      () =>
        api(
          planPath,
          post({
            segmentId: selectedSegment,
            scheduledOn: form.get('scheduledOn'),
            focus: form.get('focus'),
            assignee: form.get('assignee'),
            note: form.get('note'),
          }),
        ),
      '점검 계획을 저장했습니다.',
    );
  }

  function revisePlan(event: FormEvent<HTMLFormElement>, plan: InspectionPlan) {
    const form = new FormData(event.currentTarget);
    const status = (form.get('status') ?? plan.status) as PlanStatus;
    return submit(
      event,
      () =>
        api(
          `${planPath}/${plan.id}/revisions?expectedRevision=${plan.revision}`,
          post({
            scheduledOn: form.get('scheduledOn') ?? plan.scheduledOn,
            focus: form.get('focus') ?? plan.focus,
            assignee: form.get('assignee'),
            note: form.get('note'),
            status,
          }),
        ),
      status === 'CANCELLED' ? '계획을 취소했습니다.' : '계획을 수정했습니다.',
    );
  }

  function createAction(
    event: FormEvent<HTMLFormElement>,
    plan: InspectionPlan,
  ) {
    const form = new FormData(event.currentTarget);
    const formElement = event.currentTarget;
    return submit(
      event,
      () =>
        api(
          `${planPath}/${plan.id}/actions`,
          post({
            actionType: form.get('actionType'),
            plannedOn: form.get('plannedOn'),
            note: form.get('note'),
          }),
        ).then(() => formElement.reset()),
      '조치 항목을 예정 상태로 등록했습니다.',
    );
  }

  function reviseAction(
    event: FormEvent<HTMLFormElement>,
    plan: InspectionPlan,
    action: MaintenanceAction,
  ) {
    const form = new FormData(event.currentTarget);
    const status = form.get('status') as ActionStatus;
    const completedAt = form.get('completedAt');
    if (status === 'COMPLETED' && !completedAt) {
      event.preventDefault();
      setMessage('완료 상태로 저장하려면 실제 완료 시각을 입력해 주세요.');
      return Promise.resolve();
    }
    const completedAtValue = completedAt
      ? `${String(completedAt)}:00+09:00`
      : null;
    return submit(
      event,
      () =>
        api(
          `${planPath}/${plan.id}/actions/${action.id}/revisions?expectedRevision=${action.revision}`,
          post({
            actionType: form.get('actionType'),
            plannedOn: form.get('plannedOn'),
            status,
            completedAt: status === 'COMPLETED' ? completedAtValue : null,
            note: form.get('note'),
          }),
        ),
      '조치 현황을 저장했습니다.',
    );
  }

  if (!mountainId) {
    return (
      <section className="winter-empty" aria-live="polite">
        <h2>대상 산을 선택해 주세요</h2>
        <p>산을 선택하면 겨울철 점검 계획과 조치 현황을 조회할 수 있습니다.</p>
      </section>
    );
  }

  return (
    <div className="winter-management">
      <section className="winter-intro">
        <div>
          <p className="winter-eyebrow">{mountainName} · 겨울철 관리</p>
          <h2>점검 계획과 제설·결빙 조치</h2>
          <p>
            일정과 작업 현황을 관리합니다. 실제 적설·결빙 관측과 작업 완료는
            담당자가 입력한 경우에만 기록됩니다.
          </p>
        </div>
        <button
          className="button"
          type="button"
          disabled={pending}
          onClick={() => {
            setMessage('');
            void refresh().catch((error: unknown) => setMessage(String(error)));
          }}
        >
          새로고침
        </button>
      </section>

      <div className="winter-metrics" aria-label="겨울철 관리 현황">
        {[
          ['예정 점검', plans ? String(counts.activePlans) : '—'],
          ['예정 조치', plans ? String(counts.planned) : '—'],
          ['진행 중 조치', plans ? String(counts.inProgress) : '—'],
          ['완료 입력 조치', plans ? String(counts.completed) : '—'],
        ].map(([label, value]) => (
          <article key={label}>
            <span>{label}</span>
            <strong>{value}</strong>
            <small>등록된 계획·조치 기준</small>
          </article>
        ))}
      </div>

      {message && (
        <p className="winter-message" role="status">
          {message}
        </p>
      )}
      {!plans && !message && (
        <p role="status">겨울철 관리 자료를 불러오는 중입니다.</p>
      )}
      {plans && (
        <>
          <section className="winter-card">
            <header>
              <div>
                <p className="winter-eyebrow">새 계획</p>
                <h3>등산로 구간 점검 일정 등록</h3>
              </div>
            </header>
            {segments?.length === 0 ? (
              <p className="winter-empty-copy">
                이 산에 등록된 등산로 구간이 없어 계획을 만들 수 없습니다.
              </p>
            ) : (
              <form className="winter-form" onSubmit={createPlan}>
                <label>
                  대상 구간
                  <select
                    value={selectedSegment}
                    onChange={(event) => setSelectedSegment(event.target.value)}
                    required
                    disabled={!segments?.length || pending}
                  >
                    <option value="">구간 선택</option>
                    {segments?.map((segment) => (
                      <option key={segment.id} value={segment.id}>
                        {segmentName(segments, segment.id)}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  점검 예정일
                  <input
                    name="scheduledOn"
                    type="date"
                    required
                    disabled={pending}
                  />
                </label>
                <label>
                  점검 초점
                  <select
                    name="focus"
                    defaultValue="ROUTINE"
                    disabled={pending}
                  >
                    <option value="ROUTINE">정기 점검</option>
                    <option value="SNOW">적설·제설 확인</option>
                    <option value="ICE">결빙·노면 확인</option>
                  </select>
                </label>
                <label>
                  담당자
                  <input
                    name="assignee"
                    maxLength={120}
                    placeholder="담당자 이름 또는 팀"
                    disabled={pending}
                  />
                </label>
                <label className="winter-form-wide">
                  계획 메모
                  <textarea
                    name="note"
                    rows={2}
                    maxLength={2000}
                    disabled={pending}
                  />
                </label>
                <div className="winter-form-actions winter-form-wide">
                  <button
                    className="button button-primary"
                    type="submit"
                    disabled={pending || !segments?.length}
                  >
                    점검 계획 등록
                  </button>
                </div>
              </form>
            )}
          </section>

          <section
            className="winter-plan-list"
            aria-labelledby="winter-plan-list-title"
          >
            <header>
              <div>
                <p className="winter-eyebrow">계획 및 작업 목록</p>
                <h3 id="winter-plan-list-title">{mountainName} 점검 계획</h3>
              </div>
              <span>{plans.length}건</span>
            </header>
            {plans.length === 0 ? (
              <div className="winter-empty">
                <h4>등록된 점검 계획이 없습니다</h4>
                <p>
                  위에서 실제 시연에 사용할 점검 일정과 담당자를 입력하면 목록에
                  표시됩니다. 현재 자료를 임의로 채우지 않았습니다.
                </p>
              </div>
            ) : (
              <div className="winter-plan-cards">
                {plans.map((plan) => (
                  <article className="winter-plan" key={plan.id}>
                    <header className="winter-plan-heading">
                      <div>
                        <p className="winter-eyebrow">
                          {new Intl.DateTimeFormat('ko-KR', {
                            dateStyle: 'medium',
                            timeZone: 'Asia/Seoul',
                          }).format(
                            new Date(`${plan.scheduledOn}T00:00:00+09:00`),
                          )}
                          {' · '}
                          {focusLabels[plan.focus]}
                        </p>
                        <h4>{segmentName(segments, plan.segmentId)}</h4>
                      </div>
                      <span
                        className={`winter-status winter-status--${plan.status.toLowerCase()}`}
                      >
                        {planStatusLabels[plan.status]}
                      </span>
                    </header>
                    <dl className="winter-plan-meta">
                      <div>
                        <dt>담당자</dt>
                        <dd>{plan.assignee || '미지정'}</dd>
                      </div>
                      <div>
                        <dt>등록/수정</dt>
                        <dd>
                          {plan.author} · {dateTimeText(plan.recordedAt)}
                        </dd>
                      </div>
                      <div>
                        <dt>구간 자료 버전</dt>
                        <dd>{plan.sourceVersion}</dd>
                      </div>
                      {plan.note && (
                        <div className="winter-plan-note">
                          <dt>메모</dt>
                          <dd>{plan.note}</dd>
                        </div>
                      )}
                    </dl>

                    <details className="winter-details">
                      <summary>계획 수정</summary>
                      <form
                        className="winter-form"
                        onSubmit={(event) => revisePlan(event, plan)}
                      >
                        <label>
                          예정일
                          <input
                            name="scheduledOn"
                            type="date"
                            defaultValue={plan.scheduledOn}
                            required
                            disabled={pending}
                          />
                        </label>
                        <label>
                          점검 초점
                          <select
                            name="focus"
                            defaultValue={plan.focus}
                            disabled={pending}
                          >
                            <option value="ROUTINE">정기 점검</option>
                            <option value="SNOW">적설·제설 확인</option>
                            <option value="ICE">결빙·노면 확인</option>
                          </select>
                        </label>
                        <label>
                          담당자
                          <input
                            name="assignee"
                            defaultValue={plan.assignee ?? ''}
                            maxLength={120}
                            disabled={pending}
                          />
                        </label>
                        <label>
                          메모
                          <textarea
                            name="note"
                            defaultValue={plan.note ?? ''}
                            rows={2}
                            maxLength={2000}
                            disabled={pending}
                          />
                        </label>
                        <label>
                          계획 상태
                          <select
                            name="status"
                            defaultValue={plan.status}
                            disabled={pending}
                          >
                            <option value="PLANNED">예정</option>
                            <option value="CANCELLED">취소</option>
                          </select>
                        </label>
                        <div className="winter-form-actions">
                          <button
                            className="button"
                            type="submit"
                            disabled={pending}
                          >
                            계획 저장
                          </button>
                        </div>
                      </form>
                    </details>

                    <section
                      className="winter-actions"
                      aria-label="제설·결빙 조치 항목"
                    >
                      <header>
                        <div>
                          <p className="winter-eyebrow">제설·결빙 작업</p>
                          <h5>조치 현황 ({plan.actions.length})</h5>
                        </div>
                      </header>
                      {plan.actions.length > 0 && (
                        <ul className="winter-action-list">
                          {plan.actions.map((action) => (
                            <li key={action.id}>
                              <div className="winter-action-summary">
                                <div>
                                  <strong>
                                    {actionTypeLabels[action.actionType]}
                                  </strong>
                                  <span>{action.plannedOn} 예정</span>
                                  {action.status === 'COMPLETED' &&
                                    action.completedAt && (
                                      <span>
                                        완료 입력{' '}
                                        {dateTimeText(action.completedAt)}
                                      </span>
                                    )}
                                  {action.note && <p>{action.note}</p>}
                                  <small>
                                    {action.author} ·{' '}
                                    {dateTimeText(action.recordedAt)} · 수정{' '}
                                    {action.revision}
                                  </small>
                                </div>
                                <span
                                  className={`winter-status winter-status--${action.status.toLowerCase()}`}
                                >
                                  {actionStatusLabels[action.status]}
                                </span>
                              </div>
                              <details className="winter-details">
                                <summary>현황 수정</summary>
                                <form
                                  className="winter-form"
                                  onSubmit={(event) =>
                                    reviseAction(event, plan, action)
                                  }
                                >
                                  <label>
                                    조치 종류
                                    <select
                                      name="actionType"
                                      defaultValue={action.actionType}
                                      disabled={pending}
                                    >
                                      <option value="SNOW_CLEARANCE">
                                        제설
                                      </option>
                                      <option value="ICE_TREATMENT">
                                        결빙 완화·처리
                                      </option>
                                      <option value="TEMPORARY_CONTROL">
                                        임시 통제·안내
                                      </option>
                                      <option value="OTHER">기타 조치</option>
                                    </select>
                                  </label>
                                  <label>
                                    예정일
                                    <input
                                      name="plannedOn"
                                      type="date"
                                      defaultValue={action.plannedOn}
                                      required
                                      disabled={pending}
                                    />
                                  </label>
                                  <label>
                                    작업 상태
                                    <select
                                      name="status"
                                      defaultValue={action.status}
                                      disabled={pending}
                                    >
                                      <option value="PLANNED">예정</option>
                                      <option value="IN_PROGRESS">
                                        진행 중
                                      </option>
                                      <option value="COMPLETED">완료</option>
                                      <option value="CANCELLED">취소</option>
                                    </select>
                                  </label>
                                  <label>
                                    실제 완료 시각
                                    <input
                                      name="completedAt"
                                      type="datetime-local"
                                      defaultValue={dateTimeInput(
                                        action.completedAt,
                                      )}
                                      disabled={pending}
                                    />
                                  </label>
                                  <label className="winter-form-wide">
                                    조치 메모
                                    <textarea
                                      name="note"
                                      defaultValue={action.note ?? ''}
                                      rows={2}
                                      maxLength={2000}
                                      disabled={pending}
                                    />
                                  </label>
                                  <div className="winter-form-actions winter-form-wide">
                                    <button
                                      className="button"
                                      type="submit"
                                      disabled={pending}
                                    >
                                      현황 저장
                                    </button>
                                  </div>
                                </form>
                              </details>
                            </li>
                          ))}
                        </ul>
                      )}
                      {plan.status === 'PLANNED' ? (
                        <details className="winter-details winter-add-action">
                          <summary>조치 항목 추가</summary>
                          <form
                            className="winter-form"
                            onSubmit={(event) => createAction(event, plan)}
                          >
                            <label>
                              조치 종류
                              <select
                                name="actionType"
                                defaultValue="SNOW_CLEARANCE"
                                disabled={pending}
                              >
                                <option value="SNOW_CLEARANCE">제설</option>
                                <option value="ICE_TREATMENT">
                                  결빙 완화·처리
                                </option>
                                <option value="TEMPORARY_CONTROL">
                                  임시 통제·안내
                                </option>
                                <option value="OTHER">기타 조치</option>
                              </select>
                            </label>
                            <label>
                              조치 예정일
                              <input
                                name="plannedOn"
                                type="date"
                                required
                                disabled={pending}
                              />
                            </label>
                            <label className="winter-form-wide">
                              메모
                              <textarea
                                name="note"
                                rows={2}
                                maxLength={2000}
                                disabled={pending}
                              />
                            </label>
                            <div className="winter-form-actions winter-form-wide">
                              <button
                                className="button"
                                type="submit"
                                disabled={pending}
                              >
                                예정 조치 등록
                              </button>
                            </div>
                          </form>
                        </details>
                      ) : (
                        <p className="winter-muted">
                          취소된 계획에는 새 조치를 추가할 수 없습니다.
                        </p>
                      )}
                    </section>
                  </article>
                ))}
              </div>
            )}
          </section>
        </>
      )}

      <p className="winter-integrity-note">
        이 화면의 계획·조치 상태는 현장 관측과 구분됩니다. 완료 상태는 담당자가
        완료 시각을 입력해 저장한 경우에만 표시되며, 자동으로 결빙·안전 상태를
        판정하지 않습니다.
      </p>
    </div>
  );
}
