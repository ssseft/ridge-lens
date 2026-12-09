import { useEffect, useState } from 'react';

type PublishedInspection = {
  observedAt: string;
  snowState: string;
  iceState: string;
  actionSummary: string | null;
};

export const inspectionState = {
  PRESENT: '있음',
  ABSENT: '없음',
  UNKNOWN: '미확인',
};
export const seoulTime = new Intl.DateTimeFormat('ko-KR', {
  timeZone: 'Asia/Seoul',
  dateStyle: 'short',
  timeStyle: 'short',
});

export function Inspections({
  mountain,
  segment,
}: {
  mountain: string;
  segment: string;
}) {
  const [rows, setRows] = useState<PublishedInspection[] | null>();
  useEffect(() => {
    const controller = new AbortController();
    void fetch(
      `/api/mountains/${encodeURIComponent(mountain)}/trails/${encodeURIComponent(segment)}/inspections`,
      { signal: controller.signal },
    )
      .then(async (response) => {
        if (!response.ok) throw new Error();
        return (await response.json()) as PublishedInspection[];
      })
      .then(setRows)
      .catch(() => {
        if (!controller.signal.aborted) setRows(null);
      });
    return () => controller.abort();
  }, [mountain, segment]);
  return (
    <section className="trail-details" aria-label="공개 현장 점검">
      <h2>현장 점검</h2>
      {rows === undefined ? (
        <p role="status">점검 이력을 불러오는 중입니다.</p>
      ) : rows === null ? (
        <p role="status">점검 이력을 불러오지 못했습니다.</p>
      ) : rows.length === 0 ? (
        <p>공개된 점검 기록이 없습니다.</p>
      ) : (
        <ul>
          {rows.map((row, i) => (
            <li key={`${row.observedAt}:${i}`}>
              {seoulTime.format(new Date(row.observedAt))} · 잔설{' '}
              {inspectionState[row.snowState as keyof typeof inspectionState]}
              {' · '}결빙{' '}
              {inspectionState[row.iceState as keyof typeof inspectionState]}
              {row.actionSummary && <p>{row.actionSummary}</p>}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
