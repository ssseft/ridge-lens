import { useState } from 'react';
import { useAdminSession } from '../../features/auth/useAdminSession';
import { InspectionEditor } from '../../features/inspection/InspectionEditor';
import { AnalysisJobs } from '../../features/operations/AnalysisJobs';
import { SourceFiles } from '../../features/operations/SourceFiles';
import { NdviRegistration } from '../../features/raster/NdviRegistration';
import { MountainInputs } from './MountainInputs';
import './admin.css';

const pages = {
  overview: '운영 현황',
  inspection: '현장점검 관리',
  sources: '산 및 원천자료',
  satellite: '위성영상 관리',
  jobs: '분석 작업',
  publication: '검수 및 공개',
};

export function AdminPage({
  mountains,
  mountain,
  segment,
  start,
  onBack,
  onMountainRegistered,
  onPublicationChanged,
}: {
  mountains: { id: string; name: string }[];
  mountain?: string;
  segment?: string;
  start: 'overview' | 'inspection';
  onBack: () => void;
  onMountainRegistered: () => void;
  onPublicationChanged: () => void;
}) {
  const [page, setPage] = useState<keyof typeof pages>(start);
  const [chosenMountain, setChosenMountain] = useState<string>();
  const target = chosenMountain ?? mountain ?? '';
  const [revision, setRevision] = useState(0);
  const { session, api, message, pending, login, logout } = useAdminSession();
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
          <strong>RidgeLens</strong>
          <p>등산로 환경 분석 및 관리</p>
        </div>
        <form
          className="admin-card"
          onSubmit={(event) => {
            event.preventDefault();
            void login(new FormData(event.currentTarget));
          }}
        >
          <h1>관리자 로그인</h1>
          <label>
            계정
            <input name="username" autoComplete="username" required />
          </label>
          <label>
            비밀번호
            <input
              name="password"
              type="password"
              autoComplete="current-password"
              required
            />
          </label>
          {message && <p role="alert">{message}</p>}
          <button className="admin-primary" type="submit" disabled={pending}>
            {pending ? '로그인 확인 중' : '로그인'}
          </button>
          <button type="button" onClick={onBack}>
            지도로 돌아가기
          </button>
        </form>
      </main>
    );

  return (
    <main className="admin-page">
      <header className="admin-title">
        <div>
          <p>관리자 / {pages[page]}</p>
          <h1>{pages[page]}</h1>
        </div>
        <div className="admin-actions">
          <span>{session.username}</span>
          <button type="button" onClick={onBack}>
            지도로 돌아가기
          </button>
          <button
            type="button"
            disabled={pending}
            onClick={() => void logout()}
          >
            로그아웃
          </button>
        </div>
      </header>
      <nav className="admin-tabs" aria-label="관리자 메뉴">
        {Object.entries(pages).map(([key, name]) => (
          <button
            type="button"
            key={key}
            aria-current={page === key ? 'page' : undefined}
            onClick={() => setPage(key as keyof typeof pages)}
          >
            {name}
          </button>
        ))}
      </nav>
      {message && <p role="alert">{message}</p>}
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
      {page === 'overview' && (
        <div className="admin-grid">
          <MountainInputs
            api={api}
            mountain={target}
            satellite={false}
            revision={revision}
          />
          <MountainInputs
            api={api}
            mountain={target}
            satellite
            revision={revision}
          />
          <AnalysisJobs
            key={target}
            api={api}
            mountain={target}
            panel="overview"
          />
        </div>
      )}
      {page === 'inspection' && (
        <section className="admin-card">
          <h2>
            {selectedSegment
              ? `${site?.name ?? target} · 구간 ${selectedSegment}`
              : '점검할 구간을 선택하세요'}
          </h2>
          {target && selectedSegment ? (
            <InspectionEditor
              key={`${target}/${selectedSegment}`}
              path={`/api/admin/mountains/${encodeURIComponent(target)}/trails/${encodeURIComponent(selectedSegment)}/inspections`}
              api={api}
            />
          ) : (
            <button type="button" onClick={onBack}>
              지도에서 구간 선택
            </button>
          )}
        </section>
      )}
      {page === 'sources' && (
        <div className="admin-grid">
          <MountainInputs
            api={api}
            mountain={target}
            satellite={false}
            revision={revision}
          />
          <SourceFiles api={api} />
          <AnalysisJobs
            key={target}
            api={api}
            mountain={target}
            panel="sources"
            onRegistered={() => {
              setRevision((value) => value + 1);
              onMountainRegistered();
            }}
          />
        </div>
      )}
      {page === 'satellite' && (
        <div className="admin-grid">
          <MountainInputs
            api={api}
            mountain={target}
            satellite
            revision={revision}
          />
          <NdviRegistration
            api={api}
            onRegistered={() => setRevision((value) => value + 1)}
          />
          <section className="admin-card">
            <h2>위성 수집 및 대표 영상 선정</h2>
            <p>
              후보 검색, 자동 수집, 대표 영상 자동 선정 및 위성 밴드에서 NDVI
              생성은 미지원입니다. 이미 처리한 영상은 검수 manifest와 함께
              등록할 수 있습니다.
            </p>
            <button type="button" onClick={() => setPage('jobs')}>
              NDVI 구간 통계 작업으로 이동
            </button>
          </section>
        </div>
      )}
      {(page === 'jobs' || page === 'publication') && (
        <div className="admin-grid">
          <AnalysisJobs
            key={`${page}/${target}`}
            api={api}
            mountain={target}
            panel={page}
            onPublicationChanged={onPublicationChanged}
          />
        </div>
      )}
    </main>
  );
}
