import type { ReactNode } from 'react';

export function AdminLayout({
  children,
  adminOpen,
  onAdminToggle,
}: {
  children: ReactNode;
  adminOpen: boolean;
  onAdminToggle: () => void;
}) {
  return (
    <div className="workspace">
      <header className="masthead">
        <div className="brand">
          <span className="wordmark">RidgeLens</span>
          <span className="subtitle">등산로 환경 분석 및 관리</span>
        </div>
        <nav className="admin-nav" aria-label="주 메뉴">
          <span aria-current="page">환경 분석</span>
          <button
            className="button button-header"
            type="button"
            aria-expanded={adminOpen}
            onClick={onAdminToggle}
          >
            관리자 기능
          </button>
        </nav>
      </header>
      {children}
    </div>
  );
}
