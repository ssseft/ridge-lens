import { useEffect, useState } from 'react';
import { AdminConsole } from './AdminConsole';
import { HikeComparison } from './HikeComparison';
import { Inspections } from './Inspections';
import {
  observationLabel,
  type RasterAsset,
  type Season,
  seasonLabels,
  useRasterAssets,
} from './rasterAssets';
import { SegmentNdviDetails } from './SegmentNdvi';
import { useSunlight } from './sunlight';
import { TrailMap } from './TrailMap';
import { type Trail, useTrails } from './trails';

type Mountain = {
  id: string;
  name: string;
  longitude: number;
  latitude: number;
};

type MountainList =
  { status: 'loading' | 'error' } | { status: 'ready'; mountains: Mountain[] };

const hikeHours = Array.from({ length: 24 }, (_, hour) =>
  String(hour).padStart(2, '0'),
);

const lengthFormat = new Intl.NumberFormat('ko-KR', {
  maximumFractionDigits: 1,
  style: 'unit',
  unit: 'meter',
  unitDisplay: 'short',
});

function TrailDetails({
  trail,
  asset,
}: {
  trail: Trail;
  asset: RasterAsset | undefined;
}) {
  const { name, lengthM, difficulty, surface, sourceReferenceDate } =
    trail.properties;
  return (
    <section className="trail-details" aria-labelledby="trail-name">
      <h2 id="trail-name">{name ?? `구간 ${trail.id}`}</h2>
      <dl>
        <dt>길이</dt>
        <dd>{lengthFormat.format(lengthM)}</dd>
        <dt>난이도</dt>
        <dd>{difficulty ?? '자료 없음'}</dd>
        <dt>노면</dt>
        <dd>{surface ?? '자료 없음'}</dd>
        <dt>자료 기준일</dt>
        <dd>{sourceReferenceDate ?? '자료 없음'}</dd>
      </dl>
      {asset && (
        <SegmentNdviDetails
          key={JSON.stringify([
            trail.properties.mountainId,
            trail.id,
            asset.assetId,
          ])}
          mountainId={trail.properties.mountainId}
          segmentId={trail.id}
          asset={asset}
        />
      )}
    </section>
  );
}

export function App() {
  const [list, setList] = useState<MountainList>({ status: 'loading' });
  const [selection, setSelection] = useState<{ id: string }>();
  const [selectedTrailId, setSelectedTrailId] = useState<string>();
  const [referenceId, setReferenceId] = useState<string>();
  const [season, setSeason] = useState<Season>();
  const [selectedAssetId, setSelectedAssetId] = useState<string>();
  const [hikeDate, setHikeDate] = useState('');
  const [hikeHour, setHikeHour] = useState('');
  const [adminOpen, setAdminOpen] = useState(false);
  const hikeTime = hikeDate && hikeHour ? `${hikeDate}T${hikeHour}:00` : '';
  const sunlight = useSunlight(selection?.id, hikeTime);
  const trails = useTrails(selection);
  const rasterAssets = useRasterAssets(selection);

  useEffect(() => {
    const controller = new AbortController();

    async function loadMountains() {
      try {
        const response = await fetch('/api/mountains', {
          signal: controller.signal,
        });
        if (!response.ok) throw new Error('Mountain list request failed');
        const mountains: Mountain[] = await response.json();
        if (controller.signal.aborted) return;
        setList({ status: 'ready', mountains });
        const initialMountain =
          mountains.find(({ id }) => id === 'gwanaksan') ?? mountains[0];
        if (initialMountain) setSelection({ id: initialMountain.id });
      } catch {
        if (!controller.signal.aborted) setList({ status: 'error' });
      }
    }

    void loadMountains();
    return () => controller.abort();
  }, []);

  const mountains = list.status === 'ready' ? list.mountains : [];
  const mountain = mountains.find(({ id }) => id === selection?.id);
  const assets = rasterAssets?.status === 'ready' ? rasterAssets.assets : [];
  const selectedSeason = season ?? assets.at(-1)?.season;
  const seasonalAssets = assets.filter(
    (asset) => asset.season === selectedSeason,
  );
  // The API orders observations by date, then by asset ID.
  const selectedAsset =
    seasonalAssets.find(({ assetId }) => assetId === selectedAssetId) ??
    seasonalAssets.at(-1);
  const rasterStatus = !mountain
    ? ''
    : !rasterAssets
      ? 'NDVI 관측 목록을 불러오는 중입니다.'
      : rasterAssets.status === 'error'
        ? 'NDVI 관측 목록을 불러오지 못했습니다.'
        : selectedSeason && seasonalAssets.length === 0
          ? `${seasonLabels[selectedSeason]} NDVI 관측 미등록`
          : assets.length === 0
            ? '등록된 NDVI 관측이 없습니다.'
            : '';
  const collection = trails?.status === 'ready' ? trails.collection : undefined;
  const selectedTrail = collection?.features.find(
    ({ id }) => id === selectedTrailId,
  );
  const referenceTrail = collection?.features.find(
    ({ id }) => id === referenceId,
  );
  const segmentSun =
    selectedTrail && sunlight?.data?.segments[selectedTrail.id];
  const trailStatus = !mountain
    ? ''
    : !trails
      ? '등산로를 불러오는 중입니다.'
      : trails.status === 'error'
        ? '등산로를 불러오지 못했습니다.'
        : trails.collection.features.length === 0
          ? '등록된 등산로가 없습니다.'
          : selectedTrail
            ? ''
            : '지도에서 등산로를 선택하면 구간 정보를 볼 수 있습니다.';
  const status = {
    loading: '산 목록을 불러오는 중입니다.',
    error: '산 목록을 불러오지 못했습니다.',
    ready: mountains.length === 0 ? '등록된 산이 없습니다.' : '',
  }[list.status];

  return (
    <main className="workspace">
      <header className="masthead">
        <span className="wordmark">RidgeLens</span>
        <span className="subtitle">사계절 등산로 안내</span>
      </header>
      <aside className="sidebar" aria-label="산행 설정">
        <h1>산행 지도</h1>
        <div className="field">
          <label htmlFor="mountain">산</label>
          <div className="select-wrap">
            <select
              id="mountain"
              value={selection?.id ?? ''}
              onChange={(event) => {
                setSelection({ id: event.target.value });
                setSelectedTrailId(undefined);
                setReferenceId(undefined);
                setSeason(undefined);
                setSelectedAssetId(undefined);
              }}
              disabled={mountains.length === 0}
              aria-describedby="mountain-status"
            >
              {mountains.length === 0 && <option value="">산 선택</option>}
              {mountains.map(({ id, name }) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
            </select>
          </div>
          <div className="status" id="mountain-status" role="status">
            {status}
          </div>
        </div>
        <div className="field">
          <label htmlFor="hike-date">산행 날짜 (한국시간)</label>
          <input
            id="hike-date"
            type="date"
            value={hikeDate}
            onChange={(event) => setHikeDate(event.target.value)}
            disabled={!mountain}
          />
        </div>
        <div className="field">
          <label htmlFor="hike-time">산행 시작 시각 (한국시간)</label>
          <div className="select-wrap">
            <select
              id="hike-time"
              value={hikeHour}
              onChange={(event) => setHikeHour(event.target.value)}
              disabled={!mountain}
            >
              <option value="">정시 선택</option>
              {hikeHours.map((hour) => (
                <option key={hour} value={hour}>
                  {hour}:00
                </option>
              ))}
            </select>
          </div>
          <div className="status" role="status">
            {mountain &&
              hikeTime &&
              (sunlight === undefined
                ? '잠재 일조 결과를 불러오는 중입니다.'
                : !sunlight.data
                  ? '잠재 일조 결과를 불러오지 못했습니다.'
                  : !sunlight.data.analysisId
                    ? '이 시간대의 모의 결과가 없습니다.'
                    : `${sunlight.data.from.slice(0, 16).replace('T', ' ')} ~ ${sunlight.data.to.slice(11, 16)} · 한국시간`)}
          </div>
        </div>
        <div className="field">
          <label htmlFor="ndvi-season">NDVI 계절</label>
          <div className="select-wrap">
            <select
              id="ndvi-season"
              value={selectedSeason ?? ''}
              disabled={rasterAssets?.status !== 'ready'}
              aria-describedby="ndvi-list-status"
              onChange={(event) => {
                setSeason(event.target.value as Season);
                setSelectedAssetId(undefined);
              }}
            >
              {!selectedSeason && (
                <option value="" disabled>
                  계절 선택
                </option>
              )}
              {(Object.keys(seasonLabels) as Season[]).map((key) => (
                <option key={key} value={key}>
                  {seasonLabels[key]}
                  {rasterAssets?.status === 'ready' &&
                    !assets.some((asset) => asset.season === key) &&
                    ' · 미등록'}
                </option>
              ))}
            </select>
          </div>
        </div>
        <div className="field">
          <label htmlFor="ndvi-observation">NDVI 관측</label>
          <div className="select-wrap">
            <select
              id="ndvi-observation"
              value={selectedAsset?.assetId ?? ''}
              disabled={seasonalAssets.length === 0}
              aria-describedby="ndvi-list-status"
              onChange={(event) => setSelectedAssetId(event.target.value)}
            >
              {seasonalAssets.length === 0 && (
                <option value="">관측 영상 없음</option>
              )}
              {seasonalAssets.map((asset) => (
                <option key={asset.assetId} value={asset.assetId}>
                  {observationLabel(asset)}
                </option>
              ))}
            </select>
          </div>
          <div className="status" id="ndvi-list-status" role="status">
            {rasterStatus}
          </div>
        </div>
        <div className="status" role="status">
          {trailStatus}
        </div>
        {selectedTrail && (
          <>
            <TrailDetails trail={selectedTrail} asset={selectedAsset} />
            <Inspections
              key={`${selectedTrail.properties.mountainId}/${selectedTrail.id}`}
              mountain={selectedTrail.properties.mountainId}
              segment={selectedTrail.id}
            />
            <section className="trail-details" aria-label="비교 구간 선택">
              {referenceTrail ? (
                <>
                  <p>
                    A ·{' '}
                    {referenceTrail.properties.name ??
                      `구간 ${referenceTrail.id}`}
                  </p>
                  <p>
                    {referenceId === selectedTrail.id
                      ? '지도에서 B 구간을 선택하세요.'
                      : `B · ${selectedTrail.properties.name ?? `구간 ${selectedTrail.id}`}`}
                  </p>
                  <button
                    type="button"
                    onClick={() => setReferenceId(undefined)}
                  >
                    비교 해제
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={() => setReferenceId(selectedTrail.id)}
                >
                  이 구간을 A로 지정
                </button>
              )}
              {referenceTrail && !hikeTime && (
                <p>비교할 산행 날짜와 시간을 선택하세요.</p>
              )}
            </section>
            {segmentSun && (
              <section
                className="trail-details"
                data-analysis-id={sunlight.data?.analysisId}
              >
                <h2>잠재 직사 일조</h2>
                <p>
                  {segmentSun.meanSunMinutes === null
                    ? '이 구간의 유효 셀이 없습니다.'
                    : `평균 ${segmentSun.meanSunMinutes.toFixed(1)}분`}
                </p>
                {segmentSun.coverage !== null && (
                  <p>유효 셀 {(segmentSun.coverage * 100).toFixed(1)}%</p>
                )}
              </section>
            )}
            {hikeTime && mountain && (
              <HikeComparison
                mountainId={mountain.id}
                segmentId={selectedTrail.id}
                referenceId={
                  referenceTrail && referenceId !== selectedTrail.id
                    ? referenceId
                    : undefined
                }
                hikeTime={hikeTime}
                assetId={selectedAsset?.assetId}
                revision={selectedAsset?.revision}
                season={selectedSeason}
                sunlight={sunlight?.data}
              />
            )}
          </>
        )}
        <button
          type="button"
          aria-expanded={adminOpen}
          onClick={() => setAdminOpen(!adminOpen)}
        >
          관리자 메뉴
        </button>
        {adminOpen && (
          <AdminConsole mountain={mountain?.id} segment={selectedTrail?.id} />
        )}
      </aside>
      <TrailMap
        mountain={mountain}
        collection={collection}
        selectedId={selectedTrail?.id}
        rasterAsset={selectedAsset}
        sunlight={sunlight?.data}
        onSelect={setSelectedTrailId}
      />
    </main>
  );
}
