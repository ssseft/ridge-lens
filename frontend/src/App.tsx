import { useEffect, useState } from 'react';
import { observationLabel, useRasterAssets } from './rasterAssets';
import { SegmentNdviDetails } from './SegmentNdvi';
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

const lengthFormat = new Intl.NumberFormat('ko-KR', {
  maximumFractionDigits: 1,
  style: 'unit',
  unit: 'meter',
  unitDisplay: 'short',
});

function TrailDetails({
  trail,
  assetId,
}: {
  trail: Trail;
  assetId: string | undefined;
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
      {assetId && (
        <SegmentNdviDetails
          key={JSON.stringify([trail.properties.mountainId, trail.id, assetId])}
          mountainId={trail.properties.mountainId}
          segmentId={trail.id}
          assetId={assetId}
        />
      )}
    </section>
  );
}

export function App() {
  const [list, setList] = useState<MountainList>({ status: 'loading' });
  const [selection, setSelection] = useState<{ id: string }>();
  const [selectedTrailId, setSelectedTrailId] = useState<string>();
  const [selectedAssetId, setSelectedAssetId] = useState<string>();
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
  // The API orders observations by date, then by asset ID.
  const selectedAsset =
    assets.find(({ assetId }) => assetId === selectedAssetId) ?? assets.at(-1);
  const rasterStatus = !mountain
    ? ''
    : !rasterAssets
      ? 'NDVI 관측 목록을 불러오는 중입니다.'
      : rasterAssets.status === 'error'
        ? 'NDVI 관측 목록을 불러오지 못했습니다.'
        : assets.length === 0
          ? '등록된 NDVI 관측이 없습니다.'
          : '';
  const collection = trails?.status === 'ready' ? trails.collection : undefined;
  const selectedTrail = collection?.features.find(
    ({ id }) => id === selectedTrailId,
  );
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
          <label htmlFor="hike-time">산행 일시</label>
          <input id="hike-time" type="datetime-local" />
        </div>
        <div className="field">
          <label htmlFor="ndvi-observation">NDVI 관측</label>
          <div className="select-wrap">
            <select
              id="ndvi-observation"
              value={selectedAsset?.assetId ?? ''}
              disabled={assets.length === 0}
              aria-describedby="ndvi-list-status"
              onChange={(event) => setSelectedAssetId(event.target.value)}
            >
              {assets.length === 0 && <option value="">관측 영상 없음</option>}
              {assets.map(({ assetId, observedOn }) => (
                <option key={`${selection?.id}:${assetId}`} value={assetId}>
                  {observationLabel(observedOn)}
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
          <TrailDetails
            trail={selectedTrail}
            assetId={selectedAsset?.assetId}
          />
        )}
      </aside>
      <TrailMap
        mountain={mountain}
        collection={collection}
        selectedId={selectedTrail?.id}
        rasterAsset={selectedAsset}
        onSelect={setSelectedTrailId}
      />
    </main>
  );
}
