import type { ReactNode } from 'react';
import type { AdminSection } from '../../pages/admin/AdminPage';

export function AdminLayout({
  children,
  adminSection,
  signedIn,
  sessionPending,
  onAnalysis,
  onAdmin,
  onLogin,
  onLogout,
  analysisOpen = false,
  monitoringOpen = false,
  loginOpen = false,
}: {
  children: ReactNode;
  adminSection?: AdminSection;
  signedIn: boolean;
  sessionPending: boolean;
  onAnalysis: () => void;
  onAdmin: (section: AdminSection) => void;
  onLogin: () => void;
  onLogout: () => void;
  analysisOpen?: boolean;
  monitoringOpen?: boolean;
  loginOpen?: boolean;
}) {
  return (
    <div
      className={[
        'workspace',
        analysisOpen && 'analysis-workspace',
        monitoringOpen && 'monitoring-workspace',
        loginOpen && 'admin-login-workspace',
      ]
        .filter(Boolean)
        .join(' ')}
    >
      {!loginOpen && (
        <header className="masthead">
          <button type="button" className="brand" onClick={onAnalysis}>
            <span className="brand-lockup">
              <svg
                className="brand-symbol"
                viewBox="0 0 36 36"
                aria-hidden="true"
              >
                <path
                  d="M3 27.5 12.2 12l5.2 8.1 5-6.4L33 27.5H3Z"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.2"
                  strokeLinejoin="round"
                />
                <path
                  d="m8.5 27.5 6.1-9.8 2.8 4.3 5-6.4 8.1 12H8.5Z"
                  fill="currentColor"
                  opacity=".14"
                />
              </svg>
              <span className="wordmark">RidgeLens</span>
            </span>
            <span className="subtitle">등산로 환경 분석 및 관리</span>
          </button>
          <nav className="admin-nav" aria-label="주 메뉴">
            <button
              type="button"
              aria-current={!adminSection ? 'page' : undefined}
              onClick={onAnalysis}
            >
              환경 모니터링
            </button>
            <button
              type="button"
              aria-current={adminSection === 'satellite' ? 'page' : undefined}
              onClick={() => onAdmin('satellite')}
            >
              위성영상 관리
            </button>
            <button
              type="button"
              aria-current={
                adminSection && adminSection !== 'satellite'
                  ? 'page'
                  : undefined
              }
              onClick={() => onAdmin('overview')}
            >
              운영 관리
            </button>
          </nav>
          <div className="masthead-account">
            <button
              type="button"
              className="badge"
              title="관리자 운영 현황"
              onClick={() => onAdmin('overview')}
            >
              관리자 전용
            </button>
            <button
              type="button"
              className="button"
              disabled={sessionPending}
              onClick={signedIn ? onLogout : onLogin}
            >
              {signedIn ? '로그아웃' : '관리자 로그인'}
            </button>
          </div>
        </header>
      )}
      {children}
    </div>
  );
}
