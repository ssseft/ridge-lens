import { useState } from 'react';
import type { useAdminSession } from '../../features/auth/useAdminSession';
import { AnalysisJobs } from '../../features/operations/AnalysisJobs';
import { SourceFiles } from '../../features/operations/SourceFiles';
import { FieldInspectionPage } from '../inspection/FieldInspectionPage';
import { SatellitePage } from '../satellite/SatellitePage';
import type { OpenImage } from '../../features/monitoring/sources';
import { SettingsPage } from '../settings/SettingsPage';
import { MountainInputs } from './MountainInputs';
import './admin.css';

const pages = {
  overview: '운영 현황',
  inspection: '겨울철 점검·조치 관리',
  sources: '산 및 원천자료',
  satellite: '위성영상 관리',
  jobs: '분석 작업',
  publication: '결과 검수 및 적용',
  settings: '환경 설정',
};
export type AdminSection = keyof typeof pages;

export function AdminPage({
  mountains,
  mountain,
  segment,
  page,
  onPageChange,
  admin,
  onBack,
  onOpenImage,
  onMountainRegistered,
  onPublicationChanged,
}: {
  mountains: {
    id: string;
    name: string;
    longitude: number;
    latitude: number;
  }[];
  mountain?: string;
  segment?: string;
  page: AdminSection;
  onPageChange: (page: AdminSection) => void;
  admin: ReturnType<typeof useAdminSession>;
  onOpenImage: OpenImage;
  onBack: () => void;
  onMountainRegistered: () => void;
  onPublicationChanged: () => void;
}) {
  const [opsTab, setOpsTab] = useState<'sources' | 'jobs' | 'inspection'>(
    'jobs',
  );
  const [analysisTab, setAnalysisTab] = useState<'jobs' | 'publication'>(
    'jobs',
  );
  const [chosenMountain, setChosenMountain] = useState<string>();
  const target = chosenMountain ?? mountain ?? '';
  const mountainTarget = target === '__new__' ? '' : target;
  const [revision, setRevision] = useState(0);
  const [requestOpen, setRequestOpen] = useState(false);
  const { session, api, message, pending, login } = admin;
  const site = mountains.find(({ id }) => id === mountainTarget);
  const selectedSegment = mountain === target ? segment : undefined;
  const registeredMountain = (mountainId: string) => {
    setRevision((value) => value + 1);
    setChosenMountain(mountainId);
    onMountainRegistered();
  };
  const sourceControls = (
    <div className="admin-source-controls">
      <label className="admin-source-target">
        <span>대상 산</span>
        <select
          value={target}
          onChange={(event) => setChosenMountain(event.target.value)}
        >
          <option value="">산 선택</option>
          {mountains.map((item) => (
            <option key={item.id} value={item.id}>
              {item.name}
            </option>
          ))}
          {target &&
            target !== '__new__' &&
            !mountains.some((item) => item.id === target) && (
              <option value={target}>{target} · 등록 처리 중</option>
            )}
          <option value="__new__">신규 산 등록</option>
        </select>
      </label>
      <SourceFiles
        api={api}
        mountain={target}
        mountains={mountains}
        onSubmitted={() => setRevision((value) => value + 1)}
      />
    </div>
  );

  if (session === undefined)
    return (
      <main className="admin-page">
        <p role="status">관리자 세션 확인 중입니다.</p>
      </main>
    );
  if (!session)
    return (
      <main className="admin-page admin-login">
        <div className="admin-login-brand">
          <strong>RidgeLens</strong>
          <h1>
            위성영상 기반 등산로
            <br />
            환경 모니터링 및 관리
          </h1>
          <p>산과 시점을 선택하여 환경을 확인합니다.</p>
        </div>
        <div className="admin-login-panel">
          <form
            className="admin-card admin-login-form"
            onSubmit={(event) => {
              event.preventDefault();
              void login(new FormData(event.currentTarget));
            }}
          >
            <p className="admin-login-eyebrow">RIDGELENS / ADMIN</p>
            <h2>관리자 로그인</h2>
            <p>위성영상 기반 등산로 환경 모니터링</p>
            <label>
              아이디
              <input
                name="username"
                autoComplete="username"
                placeholder="관리자 아이디 입력"
                required
              />
            </label>
            <label>
              비밀번호
              <input
                name="password"
                type="password"
                autoComplete="current-password"
                placeholder="비밀번호 입력"
                required
              />
            </label>
            {message && <p role="alert">{message}</p>}
            <button className="admin-primary" type="submit" disabled={pending}>
              {pending ? '로그인 확인 중' : '로그인'}
            </button>
            <button className="admin-login-back" type="button" onClick={onBack}>
              환경 분석으로 돌아가기
            </button>
            <p className="admin-login-note">
              발급된 관리자 계정만 이용할 수 있습니다.
            </p>
          </form>
        </div>
      </main>
    );

  if (page === 'satellite')
    return (
      <SatellitePage
        key={target}
        api={api}
        mountain={mountainTarget}
        mountains={mountains}
        onMountainChange={setChosenMountain}
        onOpenImage={onOpenImage}
        onOpenJobs={() => onPageChange('jobs')}
        onOpenPublication={() => onPageChange('publication')}
      />
    );
  if (page === 'settings')
    return (
      <SettingsPage
        onAnalysis={onBack}
        onCollection={() => {
          onPageChange('satellite');
        }}
      />
    );

  return (
    <main className={`admin-page admin-page--${page}`}>
      {page !== 'inspection' && (
        <>
          <header className="admin-title">
            <div>
              <p>{`관리자 / ${pages[page]}`}</p>
              <h1>{page === 'jobs' ? '비동기 분석 작업 관리' : pages[page]}</h1>
              <p className="admin-title-description">
                {page === 'overview'
                  ? '원천자료, 분석·검수 상태와 겨울철 점검 계획을 관리합니다.'
                  : page === 'jobs'
                    ? '분석 요청, 비동기 실행 상태 및 실패 사유를 관리합니다.'
                    : page === 'publication'
                      ? '산출물을 검수하고 공개 버전과 복원 이력을 관리합니다.'
                      : page === 'sources'
                        ? '산별 등산로 및 래스터 원천자료를 등록합니다.'
                        : ''}
              </p>
            </div>

            {page === 'overview' && (
              <button
                className="button"
                type="button"
                onClick={() => setOpsTab('inspection')}
              >
                겨울철 점검·조치 바로가기
              </button>
            )}
          </header>
          {page !== 'overview' && (
            <nav className="admin-tabs" aria-label="관리자 메뉴">
              {page === 'sources' ? (
                <>
                  <button
                    type="button"
                    aria-current={page === 'sources' ? 'page' : undefined}
                    onClick={() => onPageChange('sources')}
                  >
                    원천자료 관리
                  </button>
                  <button
                    type="button"
                    onClick={() => onPageChange('satellite')}
                  >
                    위성영상 관리
                  </button>
                </>
              ) : (
                (['overview', 'jobs', 'publication'] as const).map((key) => (
                  <button
                    type="button"
                    key={key}
                    aria-current={page === key ? 'page' : undefined}
                    onClick={() => onPageChange(key as AdminSection)}
                  >
                    {pages[key]}
                  </button>
                ))
              )}
            </nav>
          )}
          {message && <p role="alert">{message}</p>}
        </>
      )}
      {page === 'overview' && (
        <>
          <nav className="admin-tabs operations-tabs" aria-label="운영 관리">
            {(['sources', 'jobs', 'inspection'] as const).map((tab) => (
              <button
                type="button"
                key={tab}
                aria-current={opsTab === tab ? 'page' : undefined}
                onClick={() => setOpsTab(tab)}
              >
                {tab === 'sources'
                  ? '원천자료'
                  : tab === 'jobs'
                    ? '분석 작업 및 결과'
                    : '겨울철 점검·조치'}
              </button>
            ))}
          </nav>
          {opsTab === 'sources' && (
            <>
              {sourceControls}
              <div className="admin-source-page">
                <MountainInputs
                  api={api}
                  mountain={mountainTarget}
                  satellite={false}
                  revision={revision}
                />
                <AnalysisJobs
                  key={'ops-source/' + target}
                  api={api}
                  mountains={mountains}
                  mountain={mountainTarget}
                  panel="sources"
                  refreshRevision={revision}
                  onRegistered={registeredMountain}
                />
              </div>
            </>
          )}
          {opsTab === 'jobs' && (
            <div className="admin-analysis-workspace">
              <nav className="analysis-tabs" aria-label="분석 작업과 결과">
                {(['jobs', 'publication'] as const).map((tab) => (
                  <button
                    className={`analysis-tab${analysisTab === tab ? ' active' : ''}`}
                    type="button"
                    key={tab}
                    aria-current={analysisTab === tab ? 'page' : undefined}
                    onClick={() => setAnalysisTab(tab)}
                  >
                    {tab === 'jobs' ? '분석 작업' : '분석 결과'}
                  </button>
                ))}
              </nav>
              <div
                className="admin-analysis-panel"
                hidden={analysisTab !== 'jobs'}
              >
                <AnalysisJobs
                  key="ops-analysis/jobs"
                  api={api}
                  mountains={mountains}
                  mountain=""
                  panel="jobs"
                  refreshRevision={revision}
                  requestOpen={requestOpen}
                  onRequestOpenChange={setRequestOpen}
                  onRegistered={registeredMountain}
                  onPublicationChanged={onPublicationChanged}
                />
              </div>
              <div
                className="admin-analysis-panel"
                hidden={analysisTab !== 'publication'}
              >
                <AnalysisJobs
                  key="ops-analysis/publication"
                  api={api}
                  mountains={mountains}
                  mountain=""
                  panel="publication"
                  refreshRevision={revision}
                  onRegistered={registeredMountain}
                  onPublicationChanged={onPublicationChanged}
                />
              </div>
            </div>
          )}
          {opsTab === 'inspection' && (
            <FieldInspectionPage
              mountainId={mountainTarget}
              mountainName={site?.name ?? target}
              segmentId={selectedSegment}
              api={api}
              onBack={onBack}
              mountains={mountains}
              onMountainChange={setChosenMountain}
            />
          )}
        </>
      )}
      {page === 'inspection' && (
        <FieldInspectionPage
          mountainId={mountainTarget}
          mountainName={site?.name ?? target}
          segmentId={selectedSegment}
          api={api}
          onBack={onBack}
          mountains={mountains}
          onMountainChange={setChosenMountain}
        />
      )}
      {page === 'sources' && (
        <>
          {sourceControls}
          <div className="admin-source-page">
            <MountainInputs
              api={api}
              mountain={mountainTarget}
              satellite={false}
              revision={revision}
            />
            <AnalysisJobs
              key={`sources/${target}`}
              api={api}
              mountains={mountains}
              mountain={mountainTarget}
              panel="sources"
              refreshRevision={revision}
              onRegistered={registeredMountain}
            />
          </div>
        </>
      )}

      {(page === 'jobs' || page === 'publication') && (
        <div className="admin-grid">
          <AnalysisJobs
            key={`${page}/${target}`}
            api={api}
            mountains={mountains}
            mountain=""
            panel={page}
            refreshRevision={revision}
            requestOpen={requestOpen}
            onRequestOpenChange={setRequestOpen}
            onRegistered={registeredMountain}
            onPublicationChanged={onPublicationChanged}
          />
        </div>
      )}
    </main>
  );
}
