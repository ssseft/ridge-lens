import Map from 'ol/Map';
import View from 'ol/View';
import Overlay from 'ol/Overlay';
import { defaults as defaultControls } from 'ol/control/defaults';
import GeoJSON from 'ol/format/GeoJSON';
import LineString from 'ol/geom/LineString';
import TileLayer from 'ol/layer/Tile';
import WebGLTileLayer from 'ol/layer/WebGLTile';
import VectorLayer from 'ol/layer/Vector';
import { unByKey } from 'ol/Observable';
import { fromLonLat } from 'ol/proj';
import GeoTIFF from 'ol/source/GeoTIFF';
import OSM from 'ol/source/OSM';
import VectorSource from 'ol/source/Vector';
import Stroke from 'ol/style/Stroke';
import Style from 'ol/style/Style';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import './map.css';
import { observationLabel, type RasterAsset } from '../raster/rasterAssets';
import type { SunlightWindow } from '../sunlight/sunlight';
import type { TrailCollection } from '../trail/trails';
import type { RouteDetail } from '../analysis/routeAnalysis';

const initialCenter = fromLonLat([126.9639, 37.4453]);
const geoJSON = new GeoJSON();
const trailFitOptions = { padding: [32, 32, 32, 32], maxZoom: 16 };
const trailStyle = [
  new Style({ stroke: new Stroke({ color: '#fff', width: 5 }) }),
  new Style({ stroke: new Stroke({ color: '#62756e', width: 3 }) }),
];
const selectedStyle = [
  new Style({ stroke: new Stroke({ color: '#fff', width: 9 }), zIndex: 1 }),
  new Style({ stroke: new Stroke({ color: '#174c3c', width: 6 }), zIndex: 2 }),
];
const routeStyle = [
  new Style({ stroke: new Stroke({ color: '#fff', width: 10 }) }),
  new Style({ stroke: new Stroke({ color: '#d56a1e', width: 6 }) }),
];
const sunStyles = ['#62756e', '#59428e', '#a05b36', '#e09b22', '#f6cc45'].map(
  (color) => [
    trailStyle[0],
    new Style({ stroke: new Stroke({ color, width: 4 }) }),
  ],
);
const ndviColors = ['#8c2d04', '#d95f0e', '#f7f7f7', '#78c679', '#006837'];
const rankColors = ['#175c42', '#3b8964', '#78a84e', '#d2a638', '#a65e32'];

type TrailMapProps = {
  mountain:
    | { id: string; name: string; longitude: number; latitude: number }
    | undefined;
  collection: TrailCollection | undefined;
  trailStatus: string;
  selectedId: string | undefined;
  rasterAsset: RasterAsset | undefined;
  sunlight: SunlightWindow | undefined;
  layer: 'trails' | 'ndvi' | 'sunlight' | 'ranking';
  rankingBySegment: globalThis.Map<string, number>;
  rankingCardKind?: string;
  rankingStatus?: string;
  routeMembers: RouteDetail['members'] | undefined;
  routeName: string | undefined;
  selectedRouteId: string | undefined;
  onSelect: (id: string | undefined) => void;
  onSelectRoute: (id: string | undefined) => void;
};

export function TrailMap({
  mountain,
  collection,
  trailStatus,
  selectedId,
  rasterAsset,
  sunlight,
  layer,
  rankingBySegment,
  rankingCardKind,
  rankingStatus,
  routeMembers,
  routeName,
  selectedRouteId,
  onSelect,
  onSelectRoute,
}: TrailMapProps) {
  const target = useRef<HTMLDivElement>(null);
  const selectedLabel = useRef<HTMLDivElement>(null);
  const routeSelection = useRef({ selectedRouteId, onSelectRoute });
  useEffect(() => {
    routeSelection.current = { selectedRouteId, onSelectRoute };
  }, [selectedRouteId, onSelectRoute]);
  const rasterRequest = useMemo(
    () => rasterAsset && { asset: rasterAsset },
    [rasterAsset],
  );
  const [rasterResult, setRasterResult] = useState<{
    request: NonNullable<typeof rasterRequest>;
    status: 'ready' | 'error';
  }>();
  const layers = useRef<{
    map: Map;
    source: VectorSource;
    ndviLayer: WebGLTileLayer;
    trailLayer: VectorLayer<VectorSource>;
    routeSource: VectorSource;
    routeLayer: VectorLayer<VectorSource>;
    selectionOverlay: Overlay;
  } | null>(null);

  useLayoutEffect(() => {
    if (!target.current) return;
    const source = new VectorSource({ wrapX: false });
    const trailLayer = new VectorLayer({ source, style: trailStyle });
    const routeSource = new VectorSource({ wrapX: false });
    const routeLayer = new VectorLayer({
      source: routeSource,
      style: routeStyle,
      zIndex: 10,
    });
    const ndviLayer = new WebGLTileLayer({
      style: {
        color: [
          'interpolate',
          ['linear'],
          ['band', 1],
          -1,
          ndviColors[0],
          -0.5,
          ndviColors[1],
          0,
          ndviColors[2],
          0.5,
          ndviColors[3],
          1,
          ndviColors[4],
        ],
      },
      visible: false,
      preload: 1,
    });
    const map = new Map({
      target: target.current,
      layers: [
        new TileLayer({ source: new OSM(), opacity: 0.64 }),
        ndviLayer,
        trailLayer,
        routeLayer,
      ],
      view: new View({
        center: initialCenter,
        zoom: 13,
        projection: 'EPSG:3857',
      }),
      controls: defaultControls({ attributionOptions: { collapsible: false } }),
    });
    const selectionOverlay = new Overlay({
      element: selectedLabel.current ?? undefined,
      positioning: 'center-left',
      stopEvent: false,
    });
    map.addOverlay(selectionOverlay);
    layers.current = {
      map,
      source,
      ndviLayer,
      trailLayer,
      routeSource,
      routeLayer,
      selectionOverlay,
    };
    const resizeObserver = new ResizeObserver(() => map.updateSize());
    resizeObserver.observe(target.current);

    map.on('singleclick', (event) => {
      const routeFeature = map.forEachFeatureAtPixel(
        event.pixel,
        (feature) => feature,
        { layerFilter: (layer) => layer === routeLayer, hitTolerance: 6 },
      );
      if (routeFeature) {
        routeSelection.current.onSelectRoute(
          routeSelection.current.selectedRouteId,
        );
        return;
      }
      const id = map.forEachFeatureAtPixel(
        event.pixel,
        (feature) => feature.getId(),
        { layerFilter: (layer) => layer === trailLayer, hitTolerance: 5 },
      );
      onSelect(typeof id === 'string' ? id : undefined);
    });

    return () => {
      resizeObserver.disconnect();
      map.removeOverlay(selectionOverlay);
      map.dispose();
      layers.current = null;
    };
  }, [onSelect]);

  useEffect(() => {
    const current = layers.current;
    if (!current) return;
    current.routeSource.clear(true);
    if (!routeMembers?.features.length) return;
    current.routeSource.addFeatures(
      geoJSON.readFeatures(routeMembers, {
        dataProjection: 'EPSG:4326',
        featureProjection: current.map.getView().getProjection(),
      }),
    );
    const extent = current.routeSource.getExtent();
    if (extent) current.map.getView().fit(extent, trailFitOptions);
  }, [routeMembers]);

  useLayoutEffect(() => {
    const layer = layers.current?.ndviLayer;
    if (!layer || !rasterRequest) return;
    const controller = new AbortController();
    const source = new GeoTIFF({
      sources: [
        {
          url: rasterRequest.asset.url,
          bands: [1],
          loader: (url, headers, signal) =>
            fetch(url, {
              headers,
              signal: AbortSignal.any([signal, controller.signal]),
            }),
        },
      ],
      normalize: false,
      interpolate: true,
      transition: 0,
    });
    const fail = () => {
      if (layer.getSource() !== source) return;
      layer.setVisible(false);
      layer.setSource(null);
      controller.abort();
      setRasterResult({ request: rasterRequest, status: 'error' });
    };

    const listeners = [
      source.on('change', () => {
        if (layer.getSource() !== source) return;
        if (source.getState() === 'error') fail();
        if (source.getState() === 'ready') {
          setRasterResult({ request: rasterRequest, status: 'ready' });
        }
      }),
      source.on('tileloaderror', fail),
    ];
    layer.setSource(source);

    return () => {
      unByKey(listeners);
      layer.setVisible(false);
      layer.setSource(null);
      controller.abort();
      source.dispose();
    };
  }, [rasterRequest, onSelect]);

  const rasterStatus =
    rasterResult?.request === rasterRequest ? rasterResult?.status : undefined;

  useEffect(() => {
    layers.current?.ndviLayer.setVisible(
      layer === 'ndvi' && rasterStatus === 'ready',
    );
  }, [layer, rasterStatus, onSelect]);

  useEffect(() => {
    const current = layers.current;
    if (!current) return;
    const { map, source } = current;
    const view = map.getView();
    view.cancelAnimations();
    source.clear(true);
    if (!mountain) return;

    if (collection?.features.length) {
      source.addFeatures(
        geoJSON.readFeatures(collection, {
          dataProjection: 'EPSG:4326',
          featureProjection: view.getProjection(),
        }),
      );
      const extent = source.getExtent();
      if (extent) {
        view.fit(extent, trailFitOptions);
        return;
      }
    }
    view.setCenter(
      fromLonLat([mountain.longitude, mountain.latitude], view.getProjection()),
    );
    view.setZoom(14);
  }, [collection, mountain, onSelect]);

  useEffect(() => {
    if (selectedId === undefined) return;
    const current = layers.current;
    if (!current) return;
    const feature = current.source.getFeatureById(selectedId);
    if (!feature || Array.isArray(feature)) return;
    feature.setStyle(selectedStyle);
    const geometry = feature.getGeometry();
    if (geometry instanceof LineString)
      current.selectionOverlay.setPosition(geometry.getCoordinateAt(0.5));
    return () => {
      feature.setStyle(undefined);
      current.selectionOverlay.setPosition(undefined);
    };
  }, [collection, selectedId]);

  useEffect(() => {
    const trailLayer = layers.current?.trailLayer;
    if (!trailLayer) return;
    if (layer !== 'sunlight' || !sunlight?.analysisId) {
      trailLayer.setStyle(trailStyle);
      return;
    }
    trailLayer.setStyle((feature) => {
      const minutes =
        sunlight.segments[String(feature.getId())]?.meanSunMinutes;
      if (minutes === null || minutes === undefined) return sunStyles[0];
      return sunStyles[1 + Math.min(3, Math.floor(minutes / 15))];
    });
  }, [sunlight, layer]);

  useEffect(() => {
    const trailLayer = layers.current?.trailLayer;
    if (!trailLayer) return;
    if (layer !== 'ranking') return;
    trailLayer.setStyle((feature) => {
      const rank = rankingBySegment.get(String(feature.getId()));
      if (rank === undefined)
        return [
          trailStyle[0],
          new Style({ stroke: new Stroke({ color: '#b8c0bd', width: 2 }) }),
        ];
      const bucket = Math.min(4, Math.max(0, Math.floor((rank - 1) / 2)));
      return [
        trailStyle[0],
        new Style({
          stroke: new Stroke({ color: rankColors[bucket], width: 5 }),
        }),
      ];
    });
  }, [rankingBySegment, layer]);

  return (
    <section className="map-shell" aria-label="산행 지도">
      <div className="map-overview">
        <div className="map-info">
          <strong>
            {mountain
              ? `${mountain.name} · 종합 환경 분석`
              : '산별 종합 환경 분석'}
          </strong>
          <span>
            {routeName ??
              (selectedId
                ? `선택 · 구간 ${selectedId}`
                : '등산로 구간을 선택하세요.')}
          </span>
        </div>
        <div className="map-info">
          <strong>{routeName ? '선택 경로 강조' : '전체 등산로 지도'}</strong>
          <span role="status">
            {collection
              ? routeName
                ? `${routeMembers?.features.length ?? 0}개 순서 구간 · 주황색 경로`
                : `${collection.features.length}개 등록 구간`
              : trailStatus || '산 선택 필요'}
          </span>
          <small>
            표시 레이어 ·{' '}
            {layer === 'ndvi'
              ? 'NDVI 식생지수'
              : layer === 'sunlight'
                ? '잠재 일조'
                : layer === 'ranking'
                  ? '목적별 상대 순위'
                  : '등산로 네트워크'}
          </small>
        </div>
      </div>
      <button
        className="button map-fit"
        type="button"
        disabled={!collection?.features.length}
        onClick={() => {
          const current = layers.current;
          if (!current) return;
          const extent = current.source.getExtent();
          if (extent) current.map.getView().fit(extent, trailFitOptions);
        }}
      >
        전체
      </button>
      <div className="map-overlay-host">
        <div className="map-segment-label" ref={selectedLabel}>
          <strong>구간 {selectedId}</strong>
          <span>선택 구간</span>
        </div>
      </div>
      {(layer === 'trails' ||
        (layer === 'ndvi' && !rasterAsset) ||
        (layer === 'sunlight' && !sunlight?.analysisId)) && (
        <aside
          className="map-legend map-network-legend"
          aria-label="등산로 범례"
        >
          <strong>등산로 지도</strong>
          <span>
            <i aria-hidden="true" />
            선택 구간
          </span>
          <span>
            <i aria-hidden="true" />
            등산로 네트워크
          </span>
          <small>색은 구간 선택 상태를 나타냅니다.</small>
        </aside>
      )}
      {layer === 'sunlight' && sunlight?.analysisId && (
        <div className="sunlight-legend" data-analysis-id={sunlight.analysisId}>
          <strong>잠재 직사 일조</strong>
          <span>회색 · 자료 없음</span>
          <span>보라 → 노랑 · 0–60분</span>
        </div>
      )}
      {layer === 'ranking' && (
        <aside className="sunlight-legend" aria-label="목적별 순위 범례">
          <strong>목적별 상대 순위 · {rankingStatus ?? '자료 없음'}</strong>
          <span>초록 → 갈색 · 상위 10개 표시</span>
          <span>회색 · 해당 카드 상위 후보 외 구간</span>
          <small>
            {rankingCardKind ?? '카드 선택 필요'} · 안전·위험 등급 아님
          </small>
        </aside>
      )}
      <div
        className="map"
        ref={target}
        role="region"
        aria-label="OpenStreetMap, NDVI 및 등산로 지도"
        tabIndex={0}
      />
      {routeName && (
        <p className="route-map-hint" role="status">
          주황색 강조선은 검수 경로의 순서와 방향을 보존합니다. 선을 선택하면
          경로 상세를 엽니다.
        </p>
      )}
      {layer === 'ndvi' && rasterAsset && rasterStatus !== 'ready' && (
        <div className="map-legend" role="status">
          {rasterStatus === 'error'
            ? 'NDVI 영상을 불러오지 못했습니다.'
            : 'NDVI 영상을 불러오는 중입니다.'}
        </div>
      )}
      {layer === 'ndvi' && rasterAsset && rasterStatus === 'ready' && (
        <aside
          className="map-legend"
          aria-label="NDVI 범례"
          data-asset-id={rasterAsset.assetId}
        >
          <strong>{observationLabel(rasterAsset)} NDVI</strong>
          {rasterAsset.source && (
            <span className="map-legend-caption">
              출처 · {rasterAsset.source}
            </span>
          )}
          <span className="map-legend-caption">식생지수 · NoData 투명</span>
          {rasterAsset.qualityStatus === 'UNKNOWN' && (
            <span className="map-legend-caption">
              구름·그림자 마스크 미확인
            </span>
          )}
          <div className="ndvi-ramp" aria-hidden="true" />
          <div className="ndvi-labels" aria-hidden="true">
            <span>-1</span>
            <span>0</span>
            <span>1</span>
          </div>
        </aside>
      )}
    </section>
  );
}
