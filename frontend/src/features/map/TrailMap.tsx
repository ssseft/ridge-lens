import Map from 'ol/Map';
import View from 'ol/View';
import { defaults as defaultControls } from 'ol/control/defaults';
import GeoJSON from 'ol/format/GeoJSON';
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

const initialCenter = fromLonLat([126.9639, 37.4453]);
const geoJSON = new GeoJSON();
const trailStyle = [
  new Style({ stroke: new Stroke({ color: '#fff', width: 5 }) }),
  new Style({ stroke: new Stroke({ color: '#14705a', width: 3 }) }),
];
const selectedStyle = [
  new Style({ stroke: new Stroke({ color: '#fff', width: 9 }), zIndex: 1 }),
  new Style({ stroke: new Stroke({ color: '#bc4c09', width: 6 }), zIndex: 2 }),
];
const sunStyles = ['#605974', '#59428e', '#a05b36', '#e09b22', '#f6cc45'].map(
  (color) => [
    trailStyle[0],
    new Style({ stroke: new Stroke({ color, width: 4 }) }),
  ],
);
const ndviColors = ['#8c2d04', '#d95f0e', '#f7f7f7', '#78c679', '#006837'];

type TrailMapProps = {
  mountain: { id: string; longitude: number; latitude: number } | undefined;
  collection: TrailCollection | undefined;
  selectedId: string | undefined;
  rasterAsset: RasterAsset | undefined;
  sunlight: SunlightWindow | undefined;
  layer: 'trails' | 'ndvi' | 'sunlight';
  onSelect: (id: string | undefined) => void;
};

export function TrailMap({
  mountain,
  collection,
  selectedId,
  rasterAsset,
  sunlight,
  layer,
  onSelect,
}: TrailMapProps) {
  const target = useRef<HTMLDivElement>(null);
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
  } | null>(null);

  useLayoutEffect(() => {
    if (!target.current) return;
    const source = new VectorSource({ wrapX: false });
    const trailLayer = new VectorLayer({ source, style: trailStyle });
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
    });
    const map = new Map({
      target: target.current,
      layers: [new TileLayer({ source: new OSM() }), ndviLayer, trailLayer],
      view: new View({
        center: initialCenter,
        zoom: 13,
        projection: 'EPSG:3857',
      }),
      controls: defaultControls({ attributionOptions: { collapsible: false } }),
    });
    layers.current = { map, source, ndviLayer, trailLayer };
    const resizeObserver = new ResizeObserver(() => map.updateSize());
    resizeObserver.observe(target.current);

    map.on('singleclick', (event) => {
      const id = map.forEachFeatureAtPixel(
        event.pixel,
        (feature) => feature.getId(),
        { layerFilter: (layer) => layer === trailLayer, hitTolerance: 5 },
      );
      onSelect(typeof id === 'string' ? id : undefined);
    });

    return () => {
      resizeObserver.disconnect();
      map.dispose();
      layers.current = null;
    };
  }, [onSelect]);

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
      interpolate: false,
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
        view.fit(extent, { padding: [32, 32, 32, 32], maxZoom: 16 });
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
    const feature = layers.current?.source.getFeatureById(selectedId);
    if (!feature || Array.isArray(feature)) return;
    feature.setStyle(selectedStyle);
    return () => feature.setStyle(undefined);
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

  return (
    <section className="map-shell" aria-label="산행 지도">
      {layer === 'sunlight' && sunlight?.analysisId && (
        <div className="sunlight-legend" data-analysis-id={sunlight.analysisId}>
          <strong>잠재 직사 일조</strong>
          <span>회색 · 자료 없음</span>
          <span>보라 → 노랑 · 0–60분</span>
        </div>
      )}
      <div
        className="map"
        ref={target}
        role="region"
        aria-label="OpenStreetMap, NDVI 및 등산로 지도"
        tabIndex={0}
      />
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
