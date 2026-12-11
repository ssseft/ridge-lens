import { Fragment, useEffect, useState } from 'react';
import type { RasterAsset, Season } from '../raster/rasterAssets';
import type { SunlightWindow } from '../sunlight/sunlight';

type Reading = {
  validAt: string;
  issuedAt: string;
  durationMinutes: number;
  rangeLabel: string | null;
};

type Context = {
  hikeWindow: { from: string; to: string };
  sunlight: {
    analysisId: string | null;
    segment: { meanSunMinutes: number | null; coverage: number | null } | null;
  };
  vegetation: {
    asset: RasterAsset;
    stats: { mean: number | null; status: string };
  } | null;
  weather: {
    kind: 'observation' | 'forecast';
    sourceCode: string | null;
    source: { stationName: string | null; distanceM: number | null };
    status: string;
    measures: {
      element: keyof typeof elementLabels;
      value: number | null;
      unit: string | null;
      status: string;
      samples: Reading[];
    }[];
  };
};

const elementLabels = {
  temperature: '기온',
  rain: '강수량',
  fresh_snow: '신적설',
  snow_depth: '적설 깊이',
};
const weatherStatus: Record<string, string> = {
  not_available: '해당 시간대 기상 자료 없음',
  source_unmapped: '대표 관측소 미등록',
  access_denied: '기상 자료 이용 권한 오류',
  timeout: '기상청 응답 시간 초과',
  rate_limited: '기상청 호출 제한',
  provider_error: '기상청 응답 오류',
  key_missing: '기상청 인증 미설정',
};
const kst = new Intl.DateTimeFormat('ko-KR', {
  timeZone: 'Asia/Seoul',
  dateStyle: 'short',
  timeStyle: 'short',
});

export function formatExposureEvidence(a: Context, b: Context) {
  const sameWindow =
    a.hikeWindow.from === b.hikeWindow.from &&
    a.hikeWindow.to === b.hikeWindow.to;
  const aSun = a.sunlight.segment?.meanSunMinutes;
  const bSun = b.sunlight.segment?.meanSunMinutes;
  let sunlight =
    '잠재 직사 일조 비교 제한 · 같은 시간대와 분석 버전의 유효 결과 필요';
  if (
    sameWindow &&
    a.sunlight.analysisId &&
    a.sunlight.analysisId === b.sunlight.analysisId &&
    aSun != null &&
    bSun != null
  ) {
    const delta = Math.round((aSun - bSun) * 10) / 10;
    sunlight =
      delta === 0
        ? '두 구간의 잠재 직사 일조가 같음'
        : `A의 잠재 직사 일조가 ${Math.abs(delta)}분 ${delta < 0 ? '짧음' : '김'}`;
  }
  const aNdvi = a.vegetation?.stats.mean;
  const bNdvi = b.vegetation?.stats.mean;
  const vegetation =
    sameWindow &&
    a.vegetation &&
    a.vegetation.asset.assetId === b.vegetation?.asset.assetId &&
    aNdvi != null &&
    bNdvi != null
      ? `평균 NDVI · A ${aNdvi.toFixed(3)} / B ${bNdvi.toFixed(3)} · ${a.vegetation.asset.observedOn} 관측`
      : 'NDVI 비교 제한 · 같은 관측 영상의 유효 구간값 필요';
  return { sunlight, vegetation };
}

type HikeContextQuery = {
  mountainId: string;
  segmentId: string;
  referenceId?: string;
  hikeTime: string;
  assetId?: string;
  revision?: number;
  season?: Season;
};

export function useHikeContexts({
  mountainId,
  segmentId,
  referenceId,
  hikeTime,
  assetId,
  revision,
  season,
}: HikeContextQuery) {
  const [result, setResult] = useState<{
    key: string;
    contexts: Context[] | null;
  }>();
  const key = JSON.stringify([
    mountainId,
    segmentId,
    referenceId,
    hikeTime,
    assetId,
    revision,
    season,
  ]);
  useEffect(() => {
    if (!hikeTime) return;
    const from = new Date(`${hikeTime}:00+09:00`);
    const to = new Date(from.getTime() + 3600000);
    const query = new URLSearchParams({
      from: from.toISOString(),
      to: to.toISOString(),
    });
    if (assetId) query.set('assetId', assetId);
    if (revision !== undefined) query.set('revision', String(revision));
    if (season) query.set('season', season);
    const controller = new AbortController();
    const ids = referenceId ? [referenceId, segmentId] : [segmentId];
    void Promise.all(
      ids.map(async (id) => {
        const res = await fetch(
          `/api/mountains/${encodeURIComponent(mountainId)}/trails/${encodeURIComponent(id)}/context?${query}`,
          { signal: controller.signal },
        );
        if (!res.ok) throw new Error('Context request failed');
        return (await res.json()) as Context;
      }),
    )
      .then((contexts) => {
        if (!controller.signal.aborted) setResult({ key, contexts });
      })
      .catch(() => {
        if (!controller.signal.aborted) setResult({ key, contexts: null });
      });
    return () => controller.abort();
  }, [
    key,
    mountainId,
    segmentId,
    referenceId,
    hikeTime,
    assetId,
    revision,
    season,
  ]);

  return result?.key === key ? result.contexts : undefined;
}

export function compareHikeContexts(
  contexts: Context[],
  segmentId: string,
  referenceId: string | undefined,
  sunlight: SunlightWindow | undefined,
) {
  const [a, b] = contexts;
  const segmentContext = (context: Context, id: string) => ({
    ...context,
    sunlight: {
      analysisId: sunlight?.analysisId ?? null,
      segment: sunlight?.segments[id] ?? null,
    },
  });
  return b && referenceId
    ? formatExposureEvidence(
        segmentContext(a, referenceId),
        segmentContext(b, segmentId),
      )
    : undefined;
}

export function HikeComparison({
  sunlight,
  ...query
}: HikeContextQuery & { sunlight?: SunlightWindow }) {
  const contexts = useHikeContexts(query);
  if (contexts === undefined)
    return <p role="status">산행 시각 자료를 불러오는 중입니다.</p>;
  if (contexts === null)
    return <p role="status">산행 시각 자료를 불러오지 못했습니다.</p>;
  const evidence = compareHikeContexts(
    contexts,
    query.segmentId,
    query.referenceId,
    sunlight,
  );
  return (
    <section className="trail-details" aria-label="산행 시각 근거">
      {evidence && (
        <>
          <h2>구간 비교</h2>
          <p>{evidence.sunlight}</p>
          <p>{evidence.vegetation}</p>
        </>
      )}
      <HikeWeather weather={contexts[0].weather} />
    </section>
  );
}

export function HikeWeather({ weather }: { weather: Context['weather'] }) {
  return (
    <>
      <h2>산 대표 기상</h2>
      <p>
        기상청{' '}
        {weather.kind === 'observation'
          ? `관측 · ${weather.source.stationName ?? '미등록'}`
          : `격자 예보 · ${weather.sourceCode}`}
      </p>
      {weather.status !== 'ok' && (
        <p>{weatherStatus[weather.status] ?? '기상 수집 상태 미확인'}</p>
      )}
      <dl>
        {weather.measures.map((m) => {
          const latest = m.samples.at(-1);
          const first = m.samples[0];
          const range = m.samples
            .map((reading) => reading.rangeLabel)
            .filter(Boolean)
            .join(', ');
          return (
            <Fragment key={m.element}>
              <dt>{elementLabels[m.element]}</dt>
              <dd>
                {m.value != null
                  ? `${m.value.toFixed(1)} ${m.unit}`
                  : range || '자료 부족'}
                {latest && first && (
                  <small>
                    {' '}
                    · {kst.format(new Date(first.validAt))}
                    {first.validAt !== latest.validAt &&
                      ` ~ ${kst.format(new Date(latest.validAt))}`}{' '}
                    기준
                    {latest.durationMinutes > 0 &&
                      ` · ${latest.durationMinutes}분 누적 자료`}
                    {weather.kind === 'forecast' &&
                      ` · ${kst.format(new Date(latest.issuedAt))} 발표`}
                  </small>
                )}
              </dd>
            </Fragment>
          );
        })}
      </dl>
    </>
  );
}
