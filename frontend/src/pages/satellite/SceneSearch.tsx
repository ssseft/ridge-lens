import { useState, useRef, useEffect } from 'react';
import type { Api } from '../../features/auth/adminApi';
import type { NdviSource } from '../../features/monitoring/sources';
export type Scene = {
  id: string;
  collection: string;
  bbox?: number[];
  properties: {
    datetime: string;
    platform?: string;
    'eo:cloud_cover'?: number | null;
  };
  assets: Record<string, { href?: string }>;
};
type Results = {
  items: Scene[];
  total?: number;
  status?: string;
  reason?: string;
};
const errors: Record<string, string> = {
  HTTP_401: '제공 기관 인증 필요',
  HTTP_403: '제공 기관 접근 제한',
  HTTP_429: '요청 한도 초과 · 잠시 후 다시 시도하세요',
  TIMEOUT: '응답 시간 초과',
  NETWORK: '제공 기관 연결 실패',
  CURSOR: '중복 페이지 감지',
  LIMIT: '10페이지 한도 도달 · 검색 기간을 줄여 주세요',
  INVALID: '잘못된 후보 또는 페이지 정보',
  SAVE: '후보 저장 실패',
};
export function observed(scene: Scene) {
  const date = new Date(scene.properties.datetime);
  return Number.isNaN(date.getTime())
    ? '미확인'
    : date.toLocaleDateString('sv-SE', { timeZone: 'Asia/Seoul' });
}
export function matches(s: NdviSource, item: Scene) {
  return (
    s.provider === 'earth-search' &&
    s.collection === item.collection &&
    s.itemId === item.id
  );
}
const size = 10;
const cloudCoverOptions = [0, 20, 40, 60, 80, 100];

function currentSeoulMonth() {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Seoul',
    year: 'numeric',
    month: '2-digit',
  }).formatToParts(new Date());
  const year = parts.find((part) => part.type === 'year')?.value;
  const month = parts.find((part) => part.type === 'month')?.value;
  return year && month ? `${year}-${month}` : '';
}

function monthDateRange(yearMonth: string) {
  const [year, month] = yearMonth.split('-').map(Number);
  const endDate = new Date(0);
  endDate.setUTCFullYear(year, month, 0);
  return {
    start: `${yearMonth}-01`,
    end: `${yearMonth}-${String(endDate.getUTCDate()).padStart(2, '0')}`,
  };
}

export function SceneSearch({
  api,
  mountain,
  name,
  sources,
  selected,
  onSelect,
}: {
  api: Api;
  mountain: string;
  name: string;
  sources: NdviSource[];
  selected?: Scene;
  onSelect: (scene?: Scene) => void;
}) {
  const [latestAvailableMonth] = useState(currentSeoulMonth);
  const [yearMonth, setYearMonth] = useState(latestAvailableMonth);
  const [cloud, setCloud] = useState('40');
  const [result, setResult] = useState<Results>();
  const [message, setMessage] = useState('');
  const [pending, setPending] = useState(false);
  const [cached, setCached] = useState(false);
  const [page, setPage] = useState(0);
  const request = useRef<AbortController | null>(null);
  useEffect(() => () => request.current?.abort(), []);
  function clear() {
    request.current?.abort();
    request.current = null;
    setPending(false);
    setResult(undefined);
    onSelect();
    setMessage('');
    setPage(0);
  }
  async function search(cache: boolean, index = 0) {
    if (request.current) return;
    clear();
    if (!yearMonth) {
      setMessage('검색할 연월을 선택하세요.');
      return;
    }
    const { start, end } = monthDateRange(yearMonth);
    const controller = new AbortController();
    request.current = controller;
    setPending(true);
    setCached(cache);
    setPage(index);
    const params = new URLSearchParams({ start, end, maxCloud: cloud });
    if (cache) {
      params.set('limit', String(size));
      params.set('offset', String(index * size));
    }
    try {
      const data = await api<Results>(
        '/api/' +
          (cache ? '' : 'admin/') +
          'mountains/' +
          encodeURIComponent(mountain) +
          '/stac-items?' +
          params,
        { method: cache ? 'GET' : 'POST', signal: controller.signal },
      );
      if (!controller.signal.aborted) {
        setResult(data);
        if (data.reason)
          setMessage(
            (data.status === 'PARTIAL'
              ? '일부 결과만 저장됨 · '
              : '검색 실패 · ') + (errors[data.reason] ?? data.reason),
          );
      }
    } catch (error) {
      if (!controller.signal.aborted)
        setMessage(
          String(error).includes('(409)')
            ? '이 산의 검색이 진행 중입니다. 완료 후 저장 후보를 확인하세요.'
            : String(error).includes('(400)')
              ? '위성 검색 범위와 검색 조건을 확인하세요.'
              : '후보를 조회하지 못했습니다. 잠시 후 다시 시도하세요.',
        );
    } finally {
      if (request.current === controller) {
        request.current = null;
        setPending(false);
      }
    }
  }
  const total = result?.total ?? result?.items.length ?? 0;
  const [currentYear, currentMonth] = latestAvailableMonth
    .split('-')
    .map(Number);
  const [selectedYear, selectedMonth] = yearMonth.split('-');
  const years = Array.from({ length: 5 }, (_, index) => currentYear - index);
  const months = Array.from({ length: 12 }, (_, index) => index + 1);
  const rows = cached
    ? result?.items
    : result?.items.slice(page * size, (page + 1) * size);
  const move = (next: number) => {
    if (cached) void search(true, next);
    else {
      onSelect();
      setPage(next);
    }
  };
  return (
    <section className="sat-panel">
      <h2>신규 위성영상 검색</h2>
      <form
        className="sat-fields"
        onSubmit={(e) => {
          e.preventDefault();
          void search(
            (e.nativeEvent as SubmitEvent).submitter?.id === 'sat-cache',
          );
        }}
      >
        <label>
          검색 연도
          <select
            required
            value={selectedYear}
            onChange={(e) => {
              clear();
              const nextYear = e.target.value;
              const nextMonth =
                Number(nextYear) === currentYear &&
                Number(selectedMonth) > currentMonth
                  ? String(currentMonth).padStart(2, '0')
                  : selectedMonth;
              setYearMonth(`${nextYear}-${nextMonth}`);
            }}
          >
            {years.map((year) => (
              <option key={year} value={year}>
                {year}년
              </option>
            ))}
          </select>
        </label>
        <label>
          검색 월
          <select
            required
            value={selectedMonth}
            onChange={(e) => {
              clear();
              setYearMonth(`${selectedYear}-${e.target.value}`);
            }}
          >
            {months.map((month) => {
              const value = String(month).padStart(2, '0');
              return (
                <option
                  key={value}
                  value={value}
                  disabled={
                    Number(selectedYear) === currentYear && month > currentMonth
                  }
                >
                  {month}월
                </option>
              );
            })}
          </select>
        </label>
        <label>
          최대 구름량 (%)
          <select
            required
            value={cloud}
            onChange={(e) => {
              clear();
              setCloud(e.target.value);
            }}
          >
            {cloudCoverOptions.map((value) => (
              <option key={value} value={value}>
                {value}%
              </option>
            ))}
          </select>
        </label>
        <button disabled={!mountain || pending} className="sat-primary">
          영상 검색
        </button>
        <button id="sat-cache" disabled={!mountain || pending}>
          저장 후보 조회
        </button>
      </form>
      <p>
        {name} 임시 위성 검색 범위 · 최근 5년 내 선택한 연월 전체를 한국시간
        기준으로 검색합니다. 영상 검색 시 외부 카탈로그의 후보 정보를 수집해
        저장합니다.
      </p>
      {message && <p role="alert">{message}</p>}
      <div role="status">
        {pending
          ? cached
            ? '저장 후보 조회 중…'
            : '영상 검색 및 후보 수집 중…'
          : result && result.status !== 'FAILED'
            ? (cached ? '저장 후보 ' : '이번 검색 ') +
              (total ? total + '건' : '결과가 없습니다.')
            : null}
      </div>
      <table>
        <thead>
          <tr>
            <th>위성</th>
            <th>관측일</th>
            <th>대상 산</th>
            <th>구름량</th>
            <th>상태</th>
            <th aria-label="선택" />
          </tr>
        </thead>
        <tbody>
          {rows?.map((item) => (
            <tr key={item.id} data-selected={selected?.id === item.id}>
              <td>{item.properties.platform ?? item.collection}</td>
              <td>{observed(item)}</td>
              <td>{name}</td>
              <td>
                {typeof item.properties['eo:cloud_cover'] === 'number'
                  ? item.properties['eo:cloud_cover'].toFixed(1) + '%'
                  : '미확인'}
              </td>
              <td>
                {sources.some((s) => matches(s, item))
                  ? 'NDVI 등록'
                  : '저장 후보'}
              </td>
              <td>
                <button onClick={() => onSelect(item)}>상세</button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {total > size && (
        <div className="sat-actions">
          <button disabled={page === 0} onClick={() => move(page - 1)}>
            이전
          </button>
          {page + 1} / {Math.ceil(total / size)}
          <button
            disabled={(page + 1) * size >= total}
            onClick={() => move(page + 1)}
          >
            다음
          </button>
        </div>
      )}
    </section>
  );
}
