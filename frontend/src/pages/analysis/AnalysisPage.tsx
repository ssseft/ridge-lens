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

export function RouteComparisonStatus({ onBack }: { onBack: () => void }) {
  return (
    <>
      <div className="analysis-metrics">
        <section className="analysis-card">
          <h3>비교 대상 경로</h3>
          <strong>미산출</strong>
          <p>연결 경로 자료가 필요합니다.</p>
        </section>
        <section className="analysis-card">
          <h3>종합 순위</h3>
          <strong>미산출</strong>
          <p>검증된 점수 기준이 필요합니다.</p>
        </section>
      </div>
      <div className="analysis-columns">
        <section className="analysis-card">
          <h3>경로별 환경 지표 비교</h3>
          <table className="analysis-reference-table">
            <thead>
              <tr>
                <th scope="col">비교 항목</th>
                <th scope="col">분석 상태</th>
              </tr>
            </thead>
            <tbody>
              {[
                '종합 점수',
                '거리 / 예상 소요',
                '길이 가중 NDVI',
                '잠재 일조 노출 비율',
                '평균 경사',
                '분석 자료 품질',
              ].map((metric) => (
                <tr key={metric}>
                  <th scope="row">{metric}</th>
                  <td>미산출</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
        <section className="analysis-card">
          <h3>잠재 일조 노출 비교</h3>
          <p>경로별 일조 집계가 아직 제공되지 않습니다.</p>
        </section>
        <section className="analysis-card">
          <h3>경로 비교 기준</h3>
          <p>
            비교하려면 같은 출발·도착 지점과 시간대의 연결 경로가 필요합니다.
          </p>
          <button type="button" className="button" onClick={onBack}>
            지도에서 구간 확인
          </button>
        </section>
        <section className="analysis-card">
          <h3>연결 경로의 구성</h3>
          <p>표시할 경로 형상이 없습니다.</p>
        </section>
      </div>
    </>
  );
}
