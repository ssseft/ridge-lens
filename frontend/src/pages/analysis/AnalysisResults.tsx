import { useEffect, useRef, useState } from 'react';
import type { SunlightWindow } from '../../features/sunlight/sunlight';
import type { Trail } from '../../features/trail/trails';
import './analysis.css';

const sorts = {
  length: '길이 · 긴 순',
  sun: '잠재 일조 · 짧은 순',
  coverage: '일조 유효 셀 비율 · 높은 순',
} as const;

export function AnalysisResults({
  trails,
  selectedId,
  onSelect,
  sunlight,
  sunlightStatus,
  segmentOnly = false,
  cardList = false,
}: {
  trails:
    | { status: 'error' }
    | { status: 'ready'; collection: { features: Trail[] } }
    | undefined;
  selectedId: string | undefined;
  onSelect: (id: string) => void;
  sunlight: SunlightWindow | undefined;
  sunlightStatus: string;
  segmentOnly?: boolean;
  cardList?: boolean;
}) {
  const [mode, setMode] = useState<'segment' | 'route'>('segment');
  const [sort, setSort] = useState<keyof typeof sorts>('length');
  const viewport = useRef<HTMLDivElement>(null);
  const activeSort = sunlight?.analysisId ? sort : 'length';
  const rows =
    trails?.status === 'ready'
      ? trails.collection.features
          .map((trail) => ({
            id: trail.id,
            name: trail.properties.name,
            length: trail.properties.lengthM,
            sun: sunlight?.segments[trail.id]?.meanSunMinutes ?? null,
            coverage: sunlight?.segments[trail.id]?.coverage ?? null,
          }))
          .sort((a, b) => {
            const left = a[activeSort];
            const right = b[activeSort];
            if (left == null) return right == null ? 0 : 1;
            if (right == null) return -1;
            return activeSort === 'sun' ? left - right : right - left;
          })
      : [];

  useEffect(() => {
    const box = viewport.current;
    const row = box?.querySelector('[data-selected="true"]');
    if (!box || !row) return;
    const bounds = box.getBoundingClientRect();
    const selectedBounds = row.getBoundingClientRect();
    const headingHeight = box.querySelector('thead')?.offsetHeight ?? 0;
    if (selectedBounds.top < bounds.top + headingHeight)
      box.scrollTop += selectedBounds.top - bounds.top - headingHeight;
    else if (selectedBounds.bottom > bounds.bottom)
      box.scrollTop += selectedBounds.bottom - bounds.bottom;
  }, [activeSort, cardList, mode, selectedId, sunlight, trails]);

  return (
    <section
      className={
        cardList
          ? 'analysis-results dashboard-results'
          : 'analysis-card analysis-results'
      }
      aria-labelledby="analysis-list-title"
    >
      <h3 id="analysis-list-title">
        {cardList ? '등산로 구간 · 상세 결과' : '분석 결과 목록'}
      </h3>
      {!segmentOnly && (
        <div className="analysis-switch" role="group" aria-label="분석 대상">
          <button
            type="button"
            aria-pressed={mode === 'segment'}
            onClick={() => setMode('segment')}
          >
            구간별
          </button>
          <button
            type="button"
            aria-pressed={mode === 'route'}
            onClick={() => setMode('route')}
          >
            경로별
          </button>
        </div>
      )}
      {mode === 'route' ? (
        <p role="status">
          경로별 분석과 순위 미산출 · 연결 경로와 경로별 집계 자료가 필요합니다.
        </p>
      ) : (
        <>
          <label className="analysis-sort">
            {!cardList && '정렬 기준'}
            <select
              aria-label={cardList ? '정렬 기준' : undefined}
              value={activeSort}
              onChange={(event) =>
                setSort(event.target.value as keyof typeof sorts)
              }
            >
              <option value="rank" disabled>
                종합 순위 · 미산출
              </option>
              <option value="length">{sorts.length}</option>
              <option value="sun" disabled={!sunlight?.analysisId}>
                {sorts.sun}
              </option>
              <option value="coverage" disabled={!sunlight?.analysisId}>
                {sorts.coverage}
              </option>
              <option value="ndvi" disabled>
                NDVI · 구간 상세에서 확인
              </option>
            </select>
          </label>
          <p>종합 순위 미산출 · {sunlightStatus}</p>
          {!trails ? (
            <p role="status">산을 선택하거나 등산로 조회를 기다려 주세요.</p>
          ) : trails.status === 'error' ? (
            <p role="status">등산로 목록을 불러오지 못했습니다.</p>
          ) : !rows.length ? (
            <p role="status">등록된 등산로가 없습니다.</p>
          ) : (
            <div
              className={
                cardList ? 'dashboard-result-list' : 'analysis-table-scroll'
              }
              ref={viewport}
              tabIndex={0}
              role="region"
              aria-label={cardList ? '구간 분석 목록' : '구간 분석 표'}
            >
              {cardList ? (
                rows.map((row) => (
                  <button
                    type="button"
                    key={row.id}
                    data-selected={row.id === selectedId}
                    aria-pressed={row.id === selectedId}
                    onClick={() => onSelect(row.id)}
                  >
                    <strong>
                      {row.name ? `${row.name} · ${row.id}` : `구간 ${row.id}`}
                    </strong>
                    <span>{row.length.toFixed(1)} m</span>
                    <small>
                      잠재 일조{' '}
                      {row.sun == null ? '—' : `${row.sun.toFixed(1)}분`}
                    </small>
                    <small>
                      유효 셀{' '}
                      {row.coverage == null
                        ? '—'
                        : `${(row.coverage * 100).toFixed(1)}%`}
                    </small>
                  </button>
                ))
              ) : (
                <table>
                  <thead>
                    <tr>
                      <th scope="col">구간</th>
                      <th scope="col">길이 (m)</th>
                      <th scope="col">일조 (분)</th>
                      <th scope="col">유효 셀 (%)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((row) => (
                      <tr key={row.id} data-selected={row.id === selectedId}>
                        <th scope="row">
                          <button
                            type="button"
                            aria-pressed={row.id === selectedId}
                            onClick={() => onSelect(row.id)}
                          >
                            {row.name
                              ? `${row.name} · ${row.id}`
                              : `구간 ${row.id}`}
                          </button>
                        </th>
                        <td>{row.length.toFixed(1)}</td>
                        <td>{row.sun?.toFixed(1) ?? '—'}</td>
                        <td>
                          {row.coverage == null
                            ? '—'
                            : (row.coverage * 100).toFixed(1)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          )}
          <p>
            — 자료 부족 또는 미산출. NDVI와 산 대표 기상은 상세 근거에서 확인할
            수 있습니다.
          </p>
        </>
      )}
    </section>
  );
}
