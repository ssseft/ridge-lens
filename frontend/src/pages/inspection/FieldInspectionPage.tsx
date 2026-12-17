import { useState } from 'react';
import type { Api } from '../../features/auth/adminApi';
import { InspectionEditor } from '../../features/inspection/InspectionEditor';
import { WinterManagement } from '../../features/inspection/WinterManagement';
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
            현장 관리 /{' '}
            {view === 'planning' ? '겨울철 계획·조치' : '실제 점검 기록'}
          </p>
          <h1 id="field-inspection-title">
            {view === 'planning'
              ? '겨울철 점검 계획 및 조치 현황'
              : '실제 현장 점검 기록'}
          </h1>
          <p>
            {view === 'planning'
              ? '구간별 점검 일정을 세우고 제설·결빙 작업의 예정 및 진행 상태를 관리합니다.'
              : '담당자가 입력한 실제 적설·결빙 관측과 조치 이력을 조회하고 기록합니다.'}
          </p>
        </div>
        <div className="field-inspection-actions">
          <span>대상 산</span>
          <label>
            산 선택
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
            환경 분석으로 돌아가기
          </button>
        </div>
      </header>

      <nav className="field-inspection-tabs" aria-label="현장 관리 화면">
        <button
          type="button"
          aria-current={view === 'planning' ? 'page' : undefined}
          onClick={() => setView('planning')}
        >
          겨울철 계획·조치 관리
        </button>
        <button
          type="button"
          aria-current={view === 'records' ? 'page' : undefined}
          onClick={() => setView('records')}
        >
          실제 점검 기록
        </button>
      </nav>

      {view === 'planning' ? (
        <WinterManagement
          key={`${mountainId}/${segmentId ?? ''}`}
          mountainId={mountainId}
          mountainName={mountainName}
          segmentId={segmentId}
          api={api}
        />
      ) : segmentId ? (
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
          <p className="inspection-note">
            실제 관측과 조치 이력은 담당자가 입력한 내용만 저장됩니다. 이 기록은
            위의 점검 계획 및 작업 상태와 별도로 관리됩니다.
          </p>
        </>
      ) : (
        <section className="inspection-empty-state">
          <h3>실제 점검 기록을 볼 구간을 선택해 주세요</h3>
          <p>
            지도에서 구간을 선택한 뒤 현장 관리 화면을 열면 해당 구간의 실제
            점검 이력을 확인하고 입력할 수 있습니다.
          </p>
          <button className="button" type="button" onClick={onBack}>
            지도로 돌아가기
          </button>
        </section>
      )}
    </section>
  );
}
