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
        <span className="wordmark">RidgeLens</span>
        <span className="subtitle">Mountain analysis</span>
        <nav className="admin-nav" aria-label="Main menu">
          <span aria-current="page">Mountain overview</span>
          <button
            className="button button-header"
            type="button"
            aria-expanded={adminOpen}
            onClick={onAdminToggle}
          >
            Admin tools
          </button>
        </nav>
      </header>
      {children}
    </div>
  );
}
