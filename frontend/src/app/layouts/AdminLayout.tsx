import type { ReactNode } from 'react';
import type { AdminSection } from '../../pages/admin/AdminPage';

const navigation = [
  ['inspection', '현장점검 관리'],
  ['sources', '공간 데이터 관리'],
  ['jobs', '분석 작업 관리'],
] as const;

export function AdminLayout({
  children,
  adminSection,
  signedIn,
  sessionPending,
  onAnalysis,
  onAdmin,
  onLogout,
  analysisOpen = false,
  loginOpen = false,
}: {
  children: ReactNode;
  adminSection?: AdminSection;
  signedIn: boolean;
  sessionPending: boolean;
  onAnalysis: () => void;
  onAdmin: (section: AdminSection) => void;
  onLogout: () => void;
  analysisOpen?: boolean;
  loginOpen?: boolean;
}) {
  return (
    <div
      className={[
        'workspace',
        analysisOpen && 'analysis-workspace',
        loginOpen && 'admin-login-workspace',
      ]
        .filter(Boolean)
        .join(' ')}
    >
      {!loginOpen && (
        <header className="masthead">
          <button type="button" className="brand" onClick={onAnalysis}>
            <span className="wordmark">RidgeLens</span>
            <span className="subtitle">등산로 환경 분석 및 관리</span>
          </button>
          <nav className="admin-nav" aria-label="주 메뉴">
            <button
              type="button"
              aria-current={!adminSection ? 'page' : undefined}
              onClick={onAnalysis}
            >
              환경 분석
            </button>
            {navigation.map(([section, label]) => (
              <button
                key={section}
                type="button"
                aria-current={
                  adminSection === section ||
                  (section === 'sources' && adminSection === 'satellite') ||
                  (section === 'jobs' && adminSection === 'publication')
                    ? 'page'
                    : undefined
                }
                onClick={() => onAdmin(section)}
              >
                {label}
              </button>
            ))}
            <button type="button" disabled title="환경 설정은 준비 중입니다.">
              환경 설정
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
              onClick={signedIn ? onLogout : () => onAdmin('overview')}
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
