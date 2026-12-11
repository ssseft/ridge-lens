import { useLayoutEffect, useRef, type ReactNode } from 'react';

export function AnalysisPage({
  title,
  breadcrumb,
  subtitle,
  actions,
  onBack,
  className,
  children,
}: {
  title: string;
  breadcrumb: string;
  subtitle: string;
  actions?: ReactNode;
  onBack: () => void;
  className?: string;
  children: ReactNode;
}) {
  const heading = useRef<HTMLHeadingElement>(null);

  useLayoutEffect(() => {
    window.scrollTo(0, 0);
    heading.current?.focus({ preventScroll: true });
  }, [title]);

  return (
    <main
      className={className ? `analysis-page ${className}` : 'analysis-page'}
      aria-labelledby="analysis-page-title"
    >
      <header className="analysis-page-heading">
        <div>
          <p className="analysis-caption">환경 분석 / {breadcrumb}</p>
          <h1 id="analysis-page-title" ref={heading} tabIndex={-1}>
            {title}
          </h1>
          <p className="analysis-caption">{subtitle}</p>
        </div>
        <div className="analysis-actions">
          <button type="button" className="button" onClick={onBack}>
            지도로 돌아가기
          </button>
          {actions}
        </div>
      </header>
      {children}
    </main>
  );
}
