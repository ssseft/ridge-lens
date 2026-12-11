import { useState } from 'react';
import type { useAdminSession } from '../../features/auth/useAdminSession';
import { AnalysisJobs } from '../../features/operations/AnalysisJobs';
import { SourceFiles } from '../../features/operations/SourceFiles';
import { FieldInspectionPage } from '../inspection/FieldInspectionPage';
import {
  SatellitePage,
  satelliteViews,
  type SatelliteView,
} from '../satellite/SatellitePage';
import { SettingsPage } from '../settings/SettingsPage';
import { AdminDashboard } from './AdminDashboard';
import { MountainInputs } from './MountainInputs';
import './admin.css';

const pages = {
  overview: '운영 현황',
  inspection: '현장점검 관리',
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
  onMountainRegistered,
  onPublicationChanged,
}: {
  mountains: { id: string; name: string }[];
  mountain?: string;
  segment?: string;
  page: AdminSection;
  onPageChange: (page: AdminSection) => void;
  admin: ReturnType<typeof useAdminSession>;
  onBack: () => void;
  onMountainRegistered: () => void;
  onPublicationChanged: () => void;
}) {
  const [chosenMountain, setChosenMountain] = useState<string>();
  const target = chosenMountain ?? mountain ?? '';
  const [revision, setRevision] = useState(0);
  const [satelliteView, setSatelliteView] = useState<SatelliteView>('search');
  const { session, api, message, pending, login } = admin;
  const site = mountains.find(({ id }) => id === target);
  const selectedSegment = mountain === target ? segment : undefined;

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
          <strong>RIDGELENS / OPERATIONS</strong>
          <h1>
            데이터에서
            <br />
            산행 환경까지
          </h1>
          <p>위성·지형·기상 데이터를 활용해 등산로 관리 판단을 지원합니다.</p>
          <ol>
            <li>산별 원천자료 등록</li>
            <li>비동기 분석</li>
            <li>결과 검수 및 환경 분석 적용</li>
          </ol>
        </div>
        <div className="admin-login-panel">
          <form
            className="admin-card admin-login-form"
            onSubmit={(event) => {
              event.preventDefault();
              void login(new FormData(event.currentTarget));
            }}
          >
            <h2>관리자 로그인</h2>
            <p>계정 정보를 입력해 관리자 공간에 접속하세요.</p>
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

  if (page === 'settings')
    return (
      <SettingsPage
        onAnalysis={onBack}
        onCollection={() => {
          setSatelliteView('collection');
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
              <p>
                {page === 'satellite'
                  ? '공간 데이터 관리 / 위성영상'
                  : `관리자 / ${pages[page]}`}
              </p>
              <h1>
                {page === 'satellite'
                  ? satelliteViews[satelliteView].title
                  : page === 'jobs'
                    ? '비동기 분석 작업 관리'
                    : pages[page]}
              </h1>
              <p className="admin-title-description">
                {page === 'overview'
                  ? '등록 자료와 분석 작업, 결과 공개 상태를 확인합니다.'
                  : page === 'jobs'
                    ? '분석 요청, 비동기 실행 상태 및 실패 사유를 관리합니다.'
                    : page === 'publication'
                      ? '산출물을 검수하고 공개 버전과 복원 이력을 관리합니다.'
                      : page === 'sources'
                        ? '산별 등산로 및 래스터 원천자료를 등록합니다.'
                        : satelliteViews[satelliteView].description}
              </p>
            </div>
            {page === 'satellite' && satelliteView !== 'ndvi' && (
              <span className="badge" data-tone="info">
                API 미제공
              </span>
            )}
            {page === 'overview' && (
              <div className="admin-actions">
                <button
                  className="button button-primary"
                  type="button"
                  onClick={() => onPageChange('jobs')}
                >
                  새 분석 요청
                </button>
              </div>
            )}
          </header>
          <nav className="admin-tabs" aria-label="관리자 메뉴">
            {page === 'sources' || page === 'satellite' ? (
              <>
                <button
                  type="button"
                  aria-current={page === 'sources' ? 'page' : undefined}
                  onClick={() => onPageChange('sources')}
                >
                  원천자료 관리
                </button>
                {Object.entries(satelliteViews).map(([view, { label }]) => (
                  <button
                    key={view}
                    type="button"
                    aria-current={
                      page === 'satellite' && satelliteView === view
                        ? 'page'
                        : undefined
                    }
                    onClick={() => {
                      setSatelliteView(view as SatelliteView);
                      onPageChange('satellite');
                    }}
                  >
                    {label}
                  </button>
                ))}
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
          {message && <p role="alert">{message}</p>}
          {page !== 'jobs' &&
            page !== 'publication' &&
            page !== 'satellite' && (
              <label className="admin-target">
                대상 산{' '}
                <select
                  value={target}
                  onChange={(event) => setChosenMountain(event.target.value)}
                >
                  <option value="">산 선택</option>
                  {mountains.map(({ id, name }) => (
                    <option key={id} value={id}>
                      {name}
                    </option>
                  ))}
                </select>
              </label>
            )}
        </>
      )}
      {page === 'overview' && (
        <AdminDashboard
          mountains={mountains}
          mountain={target}
          api={api}
          onPageChange={onPageChange}
        />
      )}
      {page === 'inspection' && (
        <FieldInspectionPage
          mountainId={target}
          mountainName={site?.name ?? target}
          segmentId={selectedSegment}
          api={api}
          onBack={onBack}
          mountains={mountains}
          onMountainChange={setChosenMountain}
        />
      )}
      {page === 'sources' && (
        <div className="admin-source-page">
          <MountainInputs
            api={api}
            mountain={target}
            satellite={false}
            revision={revision}
          />
          <SourceFiles api={api} />
          <AnalysisJobs
            key={`sources/${target}`}
            api={api}
            mountain={target}
            mountains={mountains}
            onMountainChange={setChosenMountain}
            panel="sources"
            onRegistered={() => {
              setRevision((value) => value + 1);
              onMountainRegistered();
            }}
          />
        </div>
      )}
      {page === 'satellite' && (
        <SatellitePage
          view={satelliteView}
          api={api}
          mountain={target}
          mountains={mountains}
          onMountainChange={setChosenMountain}
          revision={revision}
          onRegistered={() => setRevision((value) => value + 1)}
          onOpenJobs={() => onPageChange('jobs')}
          onOpenPublication={() => onPageChange('publication')}
        />
      )}
      {(page === 'jobs' || page === 'publication') && (
        <div className="admin-grid">
          <AnalysisJobs
            key={`${page}/${target}`}
            api={api}
            mountain={target}
            mountains={mountains}
            onMountainChange={setChosenMountain}
            panel={page}
            onPublicationChanged={onPublicationChanged}
          />
        </div>
      )}
    </main>
  );
}
