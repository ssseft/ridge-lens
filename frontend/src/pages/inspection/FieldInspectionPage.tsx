import { useState } from 'react';
import type { Api } from '../../features/auth/adminApi';
import { InspectionEditor } from '../../features/inspection/InspectionEditor';
import './field-inspection.css';

type InspectionView = 'planning' | 'records';

export function FieldInspectionPage({
  mountainId,
  mountainName,
  segmentId,
  api,
  onBack,
  mountains,
  onMountainChange,
}: {
  mountainId: string;
  mountainName: string;
  segmentId?: string;
  api: Api;
  onBack: () => void;
  mountains: { id: string; name: string }[];
  onMountainChange: (id: string) => void;
}) {
  const [view, setView] = useState<InspectionView>(
    segmentId ? 'records' : 'planning',
  );

  return (
    <section
      className="field-inspection"
      aria-labelledby="field-inspection-title"
    >
      <header className="field-inspection-heading">
        <div>
          <p>
            현장점검 관리 /{' '}
            {view === 'planning'
              ? '점검 대상 및 계획'
              : '점검 기록 및 조치 이력'}
          </p>
          <h1 id="field-inspection-title">
            {view === 'planning'
              ? '점검 대상 선정 및 계획'
              : '현장점검 및 조치 이력'}
          </h1>
          <p>
            {view === 'planning'
              ? '분석 후보를 검토하고 실제 점검 대상을 확정합니다.'
              : '선택 구간의 관찰 결과, 조치 상태 및 검수 이력을 관리합니다.'}
          </p>
        </div>
        <div className="field-inspection-actions">
          <span>설계 예시</span>
          <label>
            대상 산
            <select
              value={mountainId}
              onChange={(event) => onMountainChange(event.target.value)}
            >
              <option value="">산 선택</option>
              {mountains.map(({ id, name }) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
            </select>
          </label>
          <button className="button" type="button" onClick={onBack}>
            환경 분석
          </button>
        </div>
      </header>

      <nav className="field-inspection-tabs" aria-label="현장점검 화면">
        <button
          type="button"
          aria-current={view === 'planning' ? 'page' : undefined}
          onClick={() => setView('planning')}
        >
          점검 대상 및 계획
        </button>
        <button
          type="button"
          aria-current={view === 'records' ? 'page' : undefined}
          onClick={() => setView('records')}
        >
          점검 기록 및 조치 이력
        </button>
      </nav>

      {view === 'planning' ? (
        <section
          className="inspection-unavailable"
          aria-labelledby="plan-title"
        >
          <div className="inspection-unavailable-heading">
            <div>
              <p className="inspection-eyebrow">계획 데이터</p>
              <h3 id="plan-title">
                점검 후보 및 계획 자료를 조회할 수 없습니다
              </h3>
            </div>
            <span className="inspection-status">API 미제공</span>
          </div>
          <p>
            현재 서버는 선택한 산·구간의 현장점검 기록과 조치 이력을 제공합니다.
            분석 후보 목록, 점검 계획 등록·일정·담당자 관리는 아직 연결할 API가
            없습니다.
          </p>
          <div className="inspection-plan-context">
            <span>현재 산</span>
            <strong>{mountainName || '산 선택 필요'}</strong>
            <span>현재 선택 구간</span>
            <strong>{segmentId ? `구간 ${segmentId}` : '선택되지 않음'}</strong>
          </div>
          {segmentId && (
            <button
              className="button button-primary"
              type="button"
              onClick={() => setView('records')}
            >
              선택 구간의 실제 점검 기록 보기
            </button>
          )}
          {!segmentId && (
            <button className="button" type="button" onClick={onBack}>
              지도에서 구간 선택
            </button>
          )}
          <div className="inspection-empty-plans">
            <h3>등록된 점검 계획</h3>
            <p>
              계획 목록 API가 연결되면 등록된 계획과 진행 상태를 표시합니다.
            </p>
          </div>
        </section>
      ) : (
        <>
          {segmentId ? (
            <>
              <div className="inspection-target-line">
                <span>대상 산</span>
                <strong>{mountainName}</strong>
                <span>선택 구간</span>
                <strong>구간 {segmentId}</strong>
              </div>
              <InspectionEditor
                key={`${mountainId}/${segmentId}`}
                path={`/api/admin/mountains/${encodeURIComponent(mountainId)}/trails/${encodeURIComponent(segmentId)}/inspections`}
                api={api}
              />
            </>
          ) : (
            <section className="inspection-empty-state">
              <h3>기록을 조회할 구간을 선택하세요</h3>
              <p>
                지도에서 구간을 선택하면 해당 구간의 점검·조치 이력이
                표시됩니다.
              </p>
              <button className="button" type="button" onClick={onBack}>
                지도로 돌아가기
              </button>
            </section>
          )}
          <p className="inspection-note">
            관찰과 조치 시각은 한국시간으로 별도 저장합니다. 비공개 기록은 검수
            전 공개되지 않습니다.
          </p>
        </>
      )}
    </section>
  );
}
