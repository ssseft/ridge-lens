import type { Api } from '../../features/auth/adminApi';
import { NdviRegistration } from '../../features/raster/NdviRegistration';
import { MountainInputs } from '../admin/MountainInputs';
import './satellite.css';

export const satelliteViews = {
  search: {
    label: '위성영상 검색',
    title: '위성영상 검색',
    description:
      '산별 대상 영역과 촬영 기간에 맞는 영상 후보를 확인하는 화면입니다.',
  },
  collection: {
    label: '자동수집 정책 및 이력',
    title: '위성영상 자동수집',
    description: '산별 검색 정책과 실행 이력을 확인하는 화면입니다.',
  },
  ndvi: {
    label: 'NDVI 생성 관리',
    title: 'NDVI 생성 관리',
    description:
      '처리된 NDVI 자료를 등록하고 구간 분석 및 결과 검수로 연결합니다.',
  },
};

export type SatelliteView = keyof typeof satelliteViews;

const workflow = [
  ['밴드 수집', '수집 API 미제공'],
  ['품질 검사', '등록 전에 검수 manifest 준비'],
  ['NDVI 산출', '밴드 기반 생성 API 미제공'],
  ['자료 등록', '검수 manifest 및 GeoTIFF'],
  ['구간 분석', '분석 실행 후 결과 검수'],
];

export function SatellitePage({
  view,
  api,
  mountain,
  mountains,
  onMountainChange,
  revision,
  onRegistered,
  onOpenJobs,
  onOpenPublication,
}: {
  view: SatelliteView;
  api: Api;
  mountain: string;
  mountains: { id: string; name: string }[];
  onMountainChange: (id: string) => void;
  revision: number;
  onRegistered: () => void;
  onOpenJobs: () => void;
  onOpenPublication: () => void;
}) {
  const mountainField = (
    <label className="satellite-mountain">
      대상 산
      <select
        value={mountain}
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
  );

  return (
    <div className="satellite-page">
      {view === 'search' && (
        <>
          <section className="admin-panel">
            <h2>검색 조건</h2>
            {mountainField}
            <p>위성영상 후보 검색 및 수집 요청 API가 제공되지 않습니다.</p>
          </section>
          <div className="satellite-columns">
            <section className="admin-panel">
              <h2>검색 결과</h2>
              <p>후보 목록을 조회할 수 없습니다.</p>
            </section>
            <section className="admin-panel">
              <h2>영상 상세</h2>
              <div className="satellite-preview">미리보기 미제공</div>
              <p>
                촬영일, 구름량, 대상 영역의 자료 범위는 후보 조회가 지원되면
                확인할 수 있습니다.
              </p>
            </section>
          </div>
        </>
      )}
      {view === 'collection' && (
        <>
          <section className="admin-metrics" aria-label="수집 요약">
            {['등록 정책', '최근 수집', '품질 보류', '실패'].map((label) => (
              <article className="admin-metric" key={label}>
                <span>{label}</span>
                <strong>—</strong>
                <small>API 미제공</small>
              </article>
            ))}
          </section>
          <div className="satellite-columns">
            <section className="admin-panel">
              <h2>산별 수집 정책</h2>
              {mountainField}
              <p>수집 정책 조회·저장 및 수동 실행 API가 제공되지 않습니다.</p>
            </section>
            <section className="admin-panel">
              <h2>실행 상태</h2>
              <p>최근 실행과 다음 실행 일정을 확인할 수 없습니다.</p>
            </section>
          </div>
          <section className="admin-panel">
            <h2>수집 실행 이력</h2>
            <p>수집 이력 API가 제공되지 않습니다.</p>
          </section>
        </>
      )}
      {view === 'ndvi' && (
        <>
          <section className="admin-panel">
            <h2>처리 흐름</h2>
            <ol className="satellite-steps">
              {workflow.map(([label, detail], index) => (
                <li key={label}>
                  <small>{String(index + 1).padStart(2, '0')}</small>
                  <strong>{label}</strong>
                  <span>{detail}</span>
                </li>
              ))}
            </ol>
          </section>
          <section className="admin-panel">{mountainField}</section>
          <MountainInputs
            api={api}
            mountain={mountain}
            satellite
            revision={revision}
          />
          <div className="satellite-columns">
            <NdviRegistration api={api} onRegistered={onRegistered} />
            <section className="admin-panel satellite-publication">
              <h2>활성 버전 적용 정책</h2>
              <p>
                등록 후 구간 통계를 산출하고, 결과 검수를 거쳐 공개 버전을
                적용합니다.
              </p>
              <button type="button" onClick={onOpenJobs}>
                분석 작업 관리
              </button>
              <button type="button" onClick={onOpenPublication}>
                결과 검수
              </button>
            </section>
          </div>
        </>
      )}
    </div>
  );
}
