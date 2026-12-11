import { useEffect, useState } from 'react';
import { observationLabel, type RasterAsset } from '../raster/rasterAssets';

const statusLabels = {
  NOT_COMPUTED: '이 관측의 구간 통계가 아직 준비되지 않았습니다.',
  OUTSIDE_RASTER: '이 구간은 관측 영상 범위 밖에 있습니다.',
  NO_TARGET_PIXELS: '구간 버퍼에 대상 픽셀이 없습니다.',
  NO_NUMERIC_PIXELS: '구간 버퍼에 NDVI 수치가 있는 픽셀이 없습니다.',
  NO_QA_PASSED_PIXELS: '품질 검사를 통과한 픽셀이 없습니다.',
  PROVISIONAL: '잠정 평균',
  VERIFIED: '검증 평균',
};

type SegmentNdvi = {
  assetId: string;
  algorithmVersion: string | null;
  mean: number | null;
  numericRatio: number | null;
  validRatio: number | null;
  qualityStatus: string | null;
  status: keyof typeof statusLabels;
};

const ndviFormat = new Intl.NumberFormat('ko-KR', { maximumFractionDigits: 4 });
const percentFormat = new Intl.NumberFormat('ko-KR', {
  style: 'percent',
  maximumFractionDigits: 1,
});

export function useSegmentNdvi(
  mountainId: string,
  segmentId: string,
  assetId?: string,
  revision?: number,
) {
  const [result, setResult] = useState<{
    path: string;
    stats: SegmentNdvi | 'error';
  }>();
  const path =
    assetId && revision !== undefined
      ? `/api/mountains/${encodeURIComponent(mountainId)}/trails/${encodeURIComponent(segmentId)}/ndvi?` +
        new URLSearchParams({ assetId, revision: String(revision) })
      : undefined;

  useEffect(() => {
    if (!path) return;
    const request = path;
    const controller = new AbortController();

    async function load() {
      try {
        const response = await fetch(request, { signal: controller.signal });
        if (!response.ok) throw new Error('Segment NDVI request failed');
        const stats: SegmentNdvi = await response.json();
        if (stats.assetId !== assetId) throw new Error('Unexpected asset ID');
        if (!controller.signal.aborted) setResult({ path: request, stats });
      } catch {
        if (!controller.signal.aborted)
          setResult({ path: request, stats: 'error' });
      }
    }

    void load();
    return () => controller.abort();
  }, [path, assetId]);

  return result?.path === path ? result?.stats : undefined;
}

export function SegmentNdviDetails({
  mountainId,
  segmentId,
  asset,
}: {
  mountainId: string;
  segmentId: string;
  asset: RasterAsset;
}) {
  const stats = useSegmentNdvi(
    mountainId,
    segmentId,
    asset.assetId,
    asset.revision,
  );
  return <SegmentNdviEvidence asset={asset} stats={stats} />;
}

export function SegmentNdviEvidence({
  asset,
  stats,
}: {
  asset: RasterAsset;
  stats: ReturnType<typeof useSegmentNdvi>;
}) {
  return (
    <section aria-labelledby="segment-ndvi-title">
      <h3 id="segment-ndvi-title">구간 NDVI</h3>
      <div
        role="status"
        data-asset-id={stats && stats !== 'error' ? stats.assetId : undefined}
      >
        {stats == null ? (
          '구간 NDVI를 불러오는 중입니다.'
        ) : stats === 'error' ? (
          '구간 NDVI를 불러오지 못했습니다.'
        ) : (
          <>
            <dl>
              <dt>관측일</dt>
              <dd>{observationLabel(asset)}</dd>
              <dt>출처</dt>
              <dd>{asset.source ?? '자료 없음'}</dd>
              {stats.mean != null && (
                <>
                  <dt>{statusLabels[stats.status]}</dt>
                  <dd>{ndviFormat.format(stats.mean)}</dd>
                </>
              )}
              {stats.numericRatio != null && (
                <>
                  <dt>수치 존재 픽셀 비율</dt>
                  <dd>{percentFormat.format(stats.numericRatio)}</dd>
                </>
              )}
              {stats.validRatio != null && (
                <>
                  <dt>품질 검사 통과 비율</dt>
                  <dd>{percentFormat.format(stats.validRatio)}</dd>
                </>
              )}
            </dl>
            {stats.mean == null && <p>{statusLabels[stats.status]}</p>}
            {stats.qualityStatus != null &&
              stats.qualityStatus.toLowerCase() === 'unknown' && (
                <p>구름·그림자 마스크 미확인</p>
              )}
          </>
        )}
      </div>
    </section>
  );
}
