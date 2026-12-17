import GeoJSON from 'ol/format/GeoJSON';
import Draw from 'ol/interaction/Draw';
import type { FeatureLike } from 'ol/Feature';
import OLMap from 'ol/Map';
import View from 'ol/View';
import { defaults as defaultControls } from 'ol/control/defaults';
import TileLayer from 'ol/layer/Tile';
import VectorLayer from 'ol/layer/Vector';
import WebGLTileLayer from 'ol/layer/WebGLTile';
import { unByKey } from 'ol/Observable';
import { fromLonLat } from 'ol/proj';
import GeoTIFF from 'ol/source/GeoTIFF';
import OSM from 'ol/source/OSM';
import VectorSource from 'ol/source/Vector';
import Polygon from 'ol/geom/Polygon';
import Stroke from 'ol/style/Stroke';
import Style from 'ol/style/Style';
import Fill from 'ol/style/Fill';
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import type { Api } from '../auth/adminApi';
import type { TrailCollection } from '../trail/trails';
import './environment-monitor.css';

type Mountain = {
  id: string;
  name: string;
  longitude: number;
  latitude: number;
};

import {
  canMap,
  seasonName,
  type Season,
  type MonitoringSources,
  type NdviSource,
} from './sources';

type Metric = {
  lengthWeightedMean: number | null;
  validSegments: number;
  validLengthM: number;
  validLengthRatio: number | null;
  status: string;
  distribution: {
    value: number;
    lengthM: number;
    fractionOfValidLength: number;
  }[];
};

type MetricObservation = {
  value: number | null;
  referenceValue: number | null;
  coverage: number | null;
  status: string;
};

type SelectionResult = {
  mountainId: string;
  scope: 'ALL' | 'SEGMENT' | 'AOI';
  contextId: string;
  trailSourceVersion: string;
  segmentIds: string[];
  segments: {
    id: string;
    lengthM: number;
    ndvi: MetricObservation;
    sunlight: MetricObservation;
  }[];
  selectedSegments: number;
  totalLengthM: number;
  ndviSourceStatus: string;
  ndviSource: {
    assetId: string;
    observedOn: string | null;
    sourceVersion: string;
    sha256: string;
    analysisId: string | null;
    season: Season;
    seasonYear: number;
    publicationRevision: number;
    algorithmVersion: string | null;
    configHash: string | null;
    quality: string;
    status: string;
  } | null;
  sunlightSource: {
    simulationDate: string;
    timezone: string;
    publicationStatus: string;
    analysisId: string | null;
    publicationRevision: number | null;
    daylightMinutes: number | null;
    rasterStatus: string;
    raster: { contentUrl: string; metadata: Record<string, unknown> } | null;
  } | null;
  ndvi: Metric;
  referenceNdvi: Metric | null;
  sunlight: Metric;
  sunlightExposureFraction: number | null;
};

type DailySunlight = {
  mountainId: string;
  simulationDate: string;
  publicationStatus: string;
  qualityStatus: string;
  analysisId: string | null;
  publicationRevision: number | null;
  daylightMinutes: number | null;
  rasterStatus: string;
  raster: { contentUrl: string; metadata: Record<string, unknown> } | null;
  summary: {
    totalSegments: number;
    validSegments: number;
    totalLengthM: number;
    validLengthM: number;
    validLengthRatio: number | null;
    meanSunMinutes: number | null;
    exposureFraction: number | null;
  };
};

type WeatherElement = {
  element: string;
  value: number | null;
  unit: string;
  sampleStatus: string;
  observedAt: string | null;
  fetchedAt: string | null;
  accumulationMinutes: number;
  accumulationStart: string | null;
  ageMinutes: number | null;
  freshnessStatus: string;
  rangeLabel: string | null;
};

type Weather = {
  mountainId: string;
  provider: string;
  status: string;
  freshnessStatus: string;
  asOf: string;
  station: {
    id: number;
    name: string;
    elevationM: number | null;
    distanceM: number | null;
  } | null;
  latestObservedAt: string | null;
  lastCollection: { status: string; attemptedAt: string } | null;
  elements: WeatherElement[];
};

type Geometry = { type: 'Polygon'; coordinates: number[][][] };
type Scope = 'ALL' | 'SEGMENT' | 'AOI';
type Indicator = 'ndvi' | 'sunlight';
type LoadState<T> =
  | { mountainId: string; requestKey: string; status: 'error'; message: string }
  | { mountainId: string; requestKey: string; status: 'ready'; value: T };
type AnalysisState =
  | { mountainId: string; requestKey: string; status: 'loading' }
  | { mountainId: string; requestKey: string; status: 'error'; message: string }
  | {
      mountainId: string;
      requestKey: string;
      status: 'ready';
      value: SelectionResult;
    };

const seasons: { value: Season; label: string }[] = [
  { value: 'spring', label: '봄' },
  { value: 'summer', label: '여름' },
  { value: 'autumn', label: '가을' },
  { value: 'winter', label: '겨울' },
];

const ndviColors = ['#8c2d04', '#d95f0e', '#f7f7f7', '#78c679', '#006837'];
const sunlightColors = ['#59428e', '#a05b36', '#e09b22', '#f6cc45'];
const selectionOutlineColor = '#203b63';
const numberFormat = new Intl.NumberFormat('ko-KR', {
  maximumFractionDigits: 1,
});
const ndviFormat = new Intl.NumberFormat('ko-KR', { maximumFractionDigits: 3 });
const coverageFormat = new Intl.NumberFormat('ko-KR', {
  style: 'percent',
  maximumFractionDigits: 3,
});
const geoJson = new GeoJSON();

function isSeason(value: string): value is Season {
  return seasons.some((season) => season.value === value);
}

function metricColor(
  value: number | null,
  indicator: Indicator,
  daylightMinutes: number | null,
) {
  if (value === null) return '#9ca7a2';
  const colors = indicator === 'ndvi' ? ndviColors : sunlightColors;
  const max = indicator === 'ndvi' ? 1 : daylightMinutes;
  const min = indicator === 'ndvi' ? -1 : 0;
  if (max === null || max <= min || value < min || value > max)
    return '#9ca7a2';
  const bucket = Math.min(
    colors.length - 1,
    Math.floor(((value - min) / (max - min)) * colors.length),
  );
  return colors[bucket];
}

function useCurrentValue<T>(value: T) {
  const ref = useRef(value);
  useEffect(() => {
    ref.current = value;
  }, [value]);
  return ref;
}

function MonitoringMap({
  mountain,
  collection,
  trailMessage,
  scope,
  drawing,
  aoiGeometry,
  selectedIds,
  indicator,
  metrics,
  daylightMinutes,
  ndviRaster,
  ndviVisible,
  ndviRasterStatus,
  sunlightRaster,
  sunlightVisible,
  sunlightRasterStatus,
  onSegmentSelect,
  onAoiDrawn,
  onRasterStatus,
}: {
  mountain: Mountain | undefined;
  collection: TrailCollection | undefined;
  trailMessage: string;
  scope: Scope;
  drawing: boolean;
  aoiGeometry: Geometry | undefined;
  selectedIds: string[];
  indicator: Indicator;
  metrics: SelectionResult | undefined;
  daylightMinutes: number | null;
  ndviRaster: { key: string; url: string } | undefined;
  ndviVisible: boolean;
  ndviRasterStatus: 'ready' | 'error' | 'loading';
  sunlightRaster: { key: string; url: string } | undefined;
  sunlightVisible: boolean;
  sunlightRasterStatus: 'ready' | 'error' | 'loading';
  onSegmentSelect: (id: string | undefined) => void;
  onAoiDrawn: (geometry: Geometry) => void;
  onRasterStatus: (
    kind: Indicator,
    status: 'ready' | 'error' | 'loading',
  ) => void;
}) {
  const target = useRef<HTMLDivElement>(null);
  const layers = useRef<
    | {
        map: OLMap;
        trails: VectorSource;
        trailLayer: VectorLayer<VectorSource>;
        ndviLayer: WebGLTileLayer;
        sunlightLayer: WebGLTileLayer;
        aoi: VectorSource;
        draw?: Draw;
      }
    | undefined
  >(undefined);
  const selectionRef = useCurrentValue({ scope, onSegmentSelect });
  const drawCallbackRef = useCurrentValue(onAoiDrawn);
  const metricRef = useCurrentValue({
    metrics,
    selectedIds,
    indicator,
    daylightMinutes,
  });
  const ndviRasterKey = ndviRaster?.key;
  const ndviRasterUrl = ndviRaster?.url;
  const sunlightRasterKey = sunlightRaster?.key;
  const sunlightRasterUrl = sunlightRaster?.url;

  useLayoutEffect(() => {
    if (!target.current) return;
    const trailSource = new VectorSource({ wrapX: false });
    const aoiSource = new VectorSource({ wrapX: false });
    const styleCache = new Map<string, Style[]>();
    const styleTrail = (feature: FeatureLike) => {
      const state = metricRef.current;
      const id = String(feature.getId() ?? '');
      const selected = state.selectedIds.includes(id);
      const segment = state.metrics?.segments.find((item) => item.id === id);
      const value =
        state.indicator === 'ndvi' &&
        state.metrics?.ndviSourceStatus === 'REFERENCE_ONLY'
          ? (segment?.ndvi.referenceValue ?? null)
          : (segment?.[state.indicator].value ?? null);
      const color = metricColor(value, state.indicator, state.daylightMinutes);
      const cacheKey = selected ? `selected:${color}` : color;
      const cached = styleCache.get(cacheKey);
      if (cached) return cached;
      const styles = selected
        ? [
            new Style({
              zIndex: 1,
              stroke: new Stroke({ color: selectionOutlineColor, width: 9 }),
            }),
            new Style({
              zIndex: 1,
              stroke: new Stroke({ color: '#ffffff', width: 6 }),
            }),
            new Style({ zIndex: 1, stroke: new Stroke({ color, width: 3 }) }),
          ]
        : [
            new Style({ stroke: new Stroke({ color: '#ffffff', width: 5 }) }),
            new Style({ stroke: new Stroke({ color, width: 3 }) }),
          ];
      styleCache.set(cacheKey, styles);
      return styles;
    };
    const trailLayer = new VectorLayer({
      source: trailSource,
      style: styleTrail,
    });
    const ndviLayer = new WebGLTileLayer({ visible: false, preload: 1 });
    const sunlightLayer = new WebGLTileLayer({ visible: false });
    const aoiLayer = new VectorLayer({
      source: aoiSource,
      style: new Style({
        stroke: new Stroke({ color: '#174c3c', width: 2, lineDash: [8, 5] }),
        fill: new Fill({ color: 'rgba(23, 76, 60, 0.12)' }),
      }),
      zIndex: 8,
    });
    const map = new OLMap({
      target: target.current,
      layers: [
        new TileLayer({ source: new OSM() }),
        ndviLayer,
        sunlightLayer,
        trailLayer,
        aoiLayer,
      ],
      view: new View({
        center: fromLonLat([
          mountain?.longitude ?? 126.9639,
          mountain?.latitude ?? 37.4453,
        ]),
        zoom: 13,
        projection: 'EPSG:3857',
      }),
      controls: defaultControls({ attributionOptions: { collapsible: false } }),
    });
    layers.current = {
      map,
      trails: trailSource,
      trailLayer,
      ndviLayer,
      sunlightLayer,
      aoi: aoiSource,
    };
    const resizeObserver = new ResizeObserver(() => map.updateSize());
    resizeObserver.observe(target.current);
    map.on('singleclick', (event) => {
      if (selectionRef.current.scope === 'AOI') return;
      const id = map.forEachFeatureAtPixel(
        event.pixel,
        (feature) => feature.getId(),
        {
          layerFilter: (layer) => layer === trailLayer,
          hitTolerance: 5,
        },
      );
      if (typeof id === 'string') selectionRef.current.onSegmentSelect(id);
      else if (selectionRef.current.scope === 'SEGMENT')
        selectionRef.current.onSegmentSelect(undefined);
    });
    return () => {
      resizeObserver.disconnect();
      map.dispose();
      layers.current = undefined;
    };
    // The map is created once; event callbacks read current values from refs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const current = layers.current;
    if (!current) return;
    current.trails.clear(true);
    const view = current.map.getView();
    view.cancelAnimations();
    if (collection?.features.length) {
      current.trails.addFeatures(
        geoJson.readFeatures(collection, {
          dataProjection: 'EPSG:4326',
          featureProjection: view.getProjection(),
        }),
      );
      const extent = current.trails.getExtent();
      if (extent) {
        view.fit(extent, {
          padding: [32, 32, 32, 32],
          maxZoom: 15,
          duration: 250,
        });
      }
    } else if (mountain) {
      view.setCenter(
        fromLonLat(
          [mountain.longitude, mountain.latitude],
          view.getProjection(),
        ),
      );
      view.setZoom(13);
    }
  }, [collection, mountain]);

  useEffect(() => {
    const current = layers.current;
    if (!current) return;
    current.aoi.clear(true);
    if (!aoiGeometry) return;
    const feature = geoJson.readFeature(
      {
        type: 'Feature',
        properties: {},
        geometry: aoiGeometry,
      },
      {
        dataProjection: 'EPSG:4326',
        featureProjection: current.map.getView().getProjection(),
      },
    );
    if (!Array.isArray(feature)) current.aoi.addFeature(feature);
  }, [aoiGeometry]);

  useEffect(() => {
    layers.current?.trailLayer.changed();
  }, [metrics, selectedIds, indicator, daylightMinutes]);

  useEffect(() => {
    const current = layers.current;
    if (!current) return;
    const blendVisibleRasters =
      ndviVisible &&
      sunlightVisible &&
      ndviRasterStatus === 'ready' &&
      sunlightRasterStatus === 'ready';
    const opacity = blendVisibleRasters ? 0.5 : 1;
    current.ndviLayer.setOpacity(opacity);
    current.sunlightLayer.setOpacity(opacity);
  }, [ndviRasterStatus, ndviVisible, sunlightRasterStatus, sunlightVisible]);

  useEffect(() => {
    const current = layers.current;
    if (!current) return;
    const layer = current.ndviLayer;
    layer.setVisible(false);
    layer.setSource(null);
    if (!ndviVisible || !ndviRasterUrl) {
      if (ndviVisible) onRasterStatus('ndvi', 'error');
      return;
    }
    onRasterStatus('ndvi', 'loading');
    const controller = new AbortController();
    const source = new GeoTIFF({
      sources: [
        {
          url: ndviRasterUrl,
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
    const handleChange = () => {
      if (layer.getSource() !== source) return;
      if (source.getState() === 'ready') {
        layer.setStyle({
          color: [
            'case',
            ['all', ['>=', ['band', 1], -1], ['<=', ['band', 1], 1]],
            [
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
            'rgba(0,0,0,0)',
          ],
        });
        layer.setVisible(true);
        onRasterStatus('ndvi', 'ready');
      }
      if (source.getState() === 'error') onRasterStatus('ndvi', 'error');
    };
    const key = source.on('change', handleChange);
    layer.setSource(source);
    return () => {
      unByKey(key);
      controller.abort();
      layer.setVisible(false);
      layer.setSource(null);
      source.dispose();
    };
  }, [ndviRasterKey, ndviRasterUrl, ndviVisible, onRasterStatus]);

  useEffect(() => {
    const current = layers.current;
    if (!current) return;
    const layer = current.sunlightLayer;
    layer.setVisible(false);
    layer.setSource(null);
    if (!sunlightVisible || !sunlightRasterUrl) {
      if (sunlightVisible) onRasterStatus('sunlight', 'error');
      return;
    }
    onRasterStatus('sunlight', 'loading');
    const controller = new AbortController();
    const source = new GeoTIFF({
      sources: [
        {
          url: sunlightRasterUrl,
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
    const handleChange = () => {
      if (layer.getSource() !== source) return;
      if (source.getState() === 'ready') {
        const max = Math.max(1, daylightMinutes ?? 0);
        layer.setStyle({
          color: [
            'case',
            ['all', ['>=', ['band', 1], 0], ['<=', ['band', 1], max]],
            [
              'interpolate',
              ['linear'],
              ['band', 1],
              0,
              sunlightColors[0],
              max * 0.33,
              sunlightColors[1],
              max * 0.66,
              sunlightColors[2],
              max,
              sunlightColors[3],
            ],
            'rgba(0,0,0,0)',
          ],
        });
        layer.setVisible(true);
        onRasterStatus('sunlight', 'ready');
      }
      if (source.getState() === 'error') onRasterStatus('sunlight', 'error');
    };
    const key = source.on('change', handleChange);
    layer.setSource(source);
    return () => {
      unByKey(key);
      controller.abort();
      layer.setVisible(false);
      layer.setSource(null);
      source.dispose();
    };
  }, [
    sunlightRasterKey,
    sunlightRasterUrl,
    sunlightVisible,
    daylightMinutes,
    onRasterStatus,
  ]);

  useEffect(() => {
    const current = layers.current;
    if (!current) return;
    if (current.draw) current.map.removeInteraction(current.draw);
    current.draw = undefined;
    if (!drawing || scope !== 'AOI') return;
    const draw = new Draw({ type: 'Polygon' });
    current.map.addInteraction(draw);
    current.draw = draw;
    const key = draw.on('drawend', (event) => {
      const geometry = event.feature.getGeometry();
      if (!(geometry instanceof Polygon) || geometry.getArea() <= 0) return;
      const geo = geoJson.writeGeometryObject(geometry, {
        featureProjection: current.map.getView().getProjection(),
        dataProjection: 'EPSG:4326',
      }) as Geometry;
      if (
        geo.coordinates
          .flat()
          .some(
            ([longitude, latitude]) =>
              !Number.isFinite(longitude) ||
              !Number.isFinite(latitude) ||
              longitude < -180 ||
              longitude > 180 ||
              latitude < -90 ||
              latitude > 90,
          )
      )
        return;
      drawCallbackRef.current(geo);
    });
    return () => {
      unByKey(key);
      if (current.draw === draw) {
        current.map.removeInteraction(draw);
        current.draw = undefined;
      }
    };
  }, [drawing, scope, drawCallbackRef]);

  const rasterStatus = [
    ndviVisible && ndviRaster ? 'NDVI 래스터 표출' : '',
    sunlightVisible && sunlightRaster ? '일조 래스터 표출' : '',
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <section className="monitor-map" aria-label="환경 모니터링 지도">
      <div className="monitor-map-canvas" ref={target} />
      <div className="monitor-map-topline">
        <strong>{mountain?.name ?? '산 선택'}</strong>
        {scope !== 'AOI' || !collection?.features.length ? (
          <span>{trailMessage}</span>
        ) : null}
      </div>
      <button
        className="monitor-map-fit"
        type="button"
        disabled={!collection?.features.length}
        onClick={() => {
          const current = layers.current;
          if (!current || !current.trails.getFeatures().length) return;
          const extent = current.trails.getExtent();
          if (extent)
            current.map.getView().fit(extent, {
              padding: [36, 36, 36, 36],
              maxZoom: 15,
              duration: 250,
            });
        }}
      >
        전체 보기
      </button>
      {scope === 'AOI' && drawing && (
        <span className="monitor-map-draw-hint">
          세 지점 이상을 클릭한 뒤 첫 점을 다시 눌러 영역을 완성하세요.
        </span>
      )}
      <div
        className="monitor-map-legend"
        aria-label={
          indicator === 'ndvi' ? 'NDVI 구간 범례' : '일일 잠재 일조 구간 범례'
        }
      >
        <strong>
          {indicator === 'ndvi' ? '구간 NDVI' : '구간 일일 잠재 일조'}
          {indicator === 'ndvi' &&
            metrics?.ndviSourceStatus === 'REFERENCE_ONLY' &&
            ' · 참고용'}
        </strong>
        <div
          className="monitor-legend-ramp"
          style={{
            background:
              indicator === 'ndvi'
                ? `linear-gradient(90deg, ${ndviColors.join(', ')})`
                : `linear-gradient(90deg, ${sunlightColors.join(', ')})`,
          }}
        />
        <div className="monitor-legend-labels">
          <span>{indicator === 'ndvi' ? '−1' : '0분'}</span>
          <span>
            {indicator === 'ndvi'
              ? '0'
              : daylightMinutes == null
                ? '낮 길이 미확보'
                : `${numberFormat.format(daylightMinutes)}분`}
          </span>
          <span>{indicator === 'ndvi' ? '1' : '낮 길이'}</span>
        </div>
        <small>회색은 유효 수치 미확보</small>
        {selectedIds.length > 0 && (
          <small>남색 테두리는 선택 구간 · {selectedIds.length}개</small>
        )}
        {rasterStatus && <small>{rasterStatus}</small>}
      </div>
    </section>
  );
}

function dateLabel(value: string | null | undefined) {
  if (!value) return '자료 없음';
  return value;
}

function formatWeatherTime(value: string | null | undefined) {
  if (!value) return '관측 시각 미확인';
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime())
    ? value
    : `${new Intl.DateTimeFormat('ko-KR', { dateStyle: 'short', timeStyle: 'short', timeZone: 'Asia/Seoul' }).format(parsed)} KST`;
}

function weatherStateLabel(status: string) {
  switch (status) {
    case 'NOT_MAPPED':
      return '대표 관측소 미지정';
    case 'NOT_AVAILABLE':
      return '저장 관측 자료 미확보';
    case 'COLLECTION_FAILED':
      return '최근 수집 실패';
    case 'NO_VALID_VALUES':
      return '유효 관측값 없음';
    case 'PARTIAL':
      return '일부 관측 항목 미확보';
    case 'AVAILABLE':
      return '저장 관측 자료';
    case 'LATEST':
      return '최신 자료';
    case 'STALE':
      return '오래된 자료';
    case 'MIXED':
      return '항목별 최신성 다름';
    default:
      return '최신성 미판정';
  }
}

function elementLabel(element: string) {
  switch (element) {
    case 'temperature':
      return '기온';
    case 'rain':
      return '강수량';
    case 'fresh_snow':
      return '신적설';
    case 'snow_depth':
      return '적설';
    default:
      return element;
  }
}

function qualityLabel(value: string | null | undefined) {
  if (!value) return '확인되지 않음';
  const labels: Record<string, string> = {
    READY: '검수 분석',
    PARTIAL: '일부 자료 유효',
    UNAVAILABLE: '자료 미확보',
    REFERENCE_ONLY: '참고 자료',
    VERSION_MISMATCH: '분석 버전 불일치',
    APPLIED: '적용 자료',
    PUBLISHED: '공개 자료',
    NO_SAMPLE: '관측 없음',
    MISSING: '결측',
    missing: '결측',
  };
  return labels[value] ?? value;
}

export function EnvironmentMonitor({
  initialImage,
  mountains,
  mountain,
  collection,
  trailMessage,
  api,
  signedIn,
  sessionPending,
  onLogin,
  onMountainChange,
}: {
  initialImage?: NdviSource;
  mountains: Mountain[];
  mountain: Mountain | undefined;
  collection: TrailCollection | undefined;
  trailMessage: string;
  api: Api;
  signedIn: boolean;
  sessionPending: boolean;
  onLogin: () => void;
  onMountainChange: (id: string) => void;
}) {
  const [scope, setScope] = useState<Scope>('ALL');
  const [indicator, setIndicator] = useState<Indicator>('ndvi');
  const [pinned, setPinned] = useState(initialImage);
  const [chosenSeason, setChosenSeason] = useState<Season | undefined>(
    initialImage?.season,
  );
  const [chosenYear, setChosenYear] = useState<number | undefined>(
    initialImage?.seasonYear,
  );
  const [chosenDate, setChosenDate] = useState<string | null>();
  const [selectedSegment, setSelectedSegment] = useState<string>();
  const [aoi, setAoi] = useState<Geometry>();
  const [drawing, setDrawing] = useState(false);
  const [ndviVisible, setNdviVisible] = useState(Boolean(initialImage));
  const [sunlightVisible, setSunlightVisible] = useState(false);
  const [ndviRasterStatus, setNdviRasterStatus] = useState<
    'ready' | 'error' | 'loading'
  >('error');
  const [sunlightRasterStatus, setSunlightRasterStatus] = useState<
    'ready' | 'error' | 'loading'
  >('error');
  const [refresh, setRefresh] = useState(0);
  const [sourcesState, setSourcesState] =
    useState<LoadState<MonitoringSources>>();
  const [weatherState, setWeatherState] = useState<LoadState<Weather>>();
  const [dailyState, setDailyState] = useState<LoadState<DailySunlight>>();
  const [analysisState, setAnalysisState] = useState<AnalysisState>();
  const contextRef = useRef<{ key: string; id: string } | undefined>(undefined);
  const currentMountainId = mountain?.id;
  const sourcesRequestKey = JSON.stringify([
    currentMountainId,
    signedIn,
    refresh,
  ]);

  useEffect(() => {
    if (!currentMountainId) return;
    if (!signedIn) return;
    const controller = new AbortController();
    const id = currentMountainId;
    void Promise.allSettled([
      api<MonitoringSources>(
        `/api/admin/mountains/${encodeURIComponent(id)}/monitoring-sources`,
        { signal: controller.signal },
      ),
      api<Weather>(
        `/api/admin/mountains/${encodeURIComponent(id)}/weather/latest`,
        { signal: controller.signal },
      ),
    ]).then(([sourceResult, weatherResult]) => {
      if (controller.signal.aborted) return;
      if (
        sourceResult.status === 'fulfilled' &&
        sourceResult.value.mountainId === id
      ) {
        setSourcesState({
          mountainId: id,
          requestKey: sourcesRequestKey,
          status: 'ready',
          value: sourceResult.value,
        });
      } else {
        setSourcesState({
          mountainId: id,
          requestKey: sourcesRequestKey,
          status: 'error',
          message: '환경 자료 목록을 불러오지 못했습니다.',
        });
      }
      if (
        weatherResult.status === 'fulfilled' &&
        weatherResult.value.mountainId === id
      ) {
        setWeatherState({
          mountainId: id,
          requestKey: sourcesRequestKey,
          status: 'ready',
          value: weatherResult.value,
        });
      } else {
        setWeatherState({
          mountainId: id,
          requestKey: sourcesRequestKey,
          status: 'error',
          message: '저장 기상 자료 조회에 실패했습니다.',
        });
      }
    });
    return () => controller.abort();
  }, [api, currentMountainId, signedIn, refresh, sourcesRequestKey]);

  const currentSourcesState =
    sourcesState &&
    sourcesState.mountainId === currentMountainId &&
    sourcesState.requestKey === sourcesRequestKey
      ? sourcesState
      : undefined;
  const sources =
    currentSourcesState?.status === 'ready'
      ? currentSourcesState.value
      : undefined;
  const season = chosenSeason ?? sources?.defaultSeason.season;
  const year = chosenYear ?? sources?.defaultSeason.seasonYear;
  const publishedSources = useMemo(
    () =>
      (sources?.ndviSources ?? [])
        .filter(canMap)
        .sort((a, b) => (a.observedOn ?? '').localeCompare(b.observedOn ?? '')),
    [sources],
  );
  const matchingDefaultSource = publishedSources.find(
    (source) => source.assetId === sources?.defaultNdviAssetId,
  );
  const ndviForSelection = pinned
    ? publishedSources.find(
        (source) =>
          source.assetId === pinned.assetId &&
          source.season === season &&
          source.seasonYear === year &&
          source.publicationRevision === pinned.publicationRevision &&
          source.analysisId === pinned.analysisId &&
          source.publicationStatus === pinned.publicationStatus &&
          source.sha256 === pinned.sha256 &&
          source.sourceVersion === pinned.sourceVersion,
      )
    : matchingDefaultSource &&
        matchingDefaultSource.season === season &&
        matchingDefaultSource.seasonYear === year
      ? matchingDefaultSource
      : publishedSources
          .filter(
            (source) =>
              source.season === season &&
              source.seasonYear === year &&
              (source.publicationStatus === 'PUBLISHED' ||
                chosenSeason !== undefined ||
                chosenYear !== undefined),
          )
          .sort((left, right) =>
            (right.observedOn ?? '').localeCompare(left.observedOn ?? ''),
          )[0];
  const sunlightDates = (sources?.sunlightDates ?? []).filter(
    (item) => item.publicationStatus === 'PUBLISHED',
  );
  const simulationDate =
    chosenDate === undefined
      ? (sources?.suggestedSunlightDate ?? '')
      : (chosenDate ?? '');
  const exactSunlightDate = sunlightDates.find(
    (item) => item.simulationDate === simulationDate,
  );
  const sunlightOnObservationDate = sunlightDates.find(
    (item) => item.simulationDate === ndviForSelection?.observedOn,
  )?.simulationDate;
  const yearOptions = [
    ...new Set(
      publishedSources
        .filter((source) => source.season === season)
        .map((source) => source.seasonYear),
    ),
  ];
  if (year !== undefined && !yearOptions.includes(year)) yearOptions.push(year);
  yearOptions.sort((left, right) => right - left);
  const ndviAssetId = ndviForSelection?.assetId ?? null;
  const effectiveSimulationDate = exactSunlightDate ? simulationDate : null;
  const dailyRequestKey = JSON.stringify([
    sourcesRequestKey,
    currentMountainId,
    signedIn,
    simulationDate,
  ]);

  useEffect(() => {
    if (!currentMountainId || !signedIn || !sources || !simulationDate) return;
    const controller = new AbortController();
    const id = currentMountainId;
    const date = simulationDate;
    void api<DailySunlight>(
      `/api/admin/mountains/${encodeURIComponent(id)}/daily-sunlight?date=${encodeURIComponent(date)}`,
      { signal: controller.signal },
    )
      .then((value) => {
        if (!controller.signal.aborted)
          setDailyState(
            value.mountainId === id && value.simulationDate === date
              ? {
                  mountainId: id,
                  requestKey: dailyRequestKey,
                  status: 'ready',
                  value,
                }
              : {
                  mountainId: id,
                  requestKey: dailyRequestKey,
                  status: 'error',
                  message: '선택 날짜의 일조 결과 응답이 일치하지 않습니다.',
                },
          );
      })
      .catch(() => {
        if (!controller.signal.aborted)
          setDailyState({
            mountainId: id,
            requestKey: dailyRequestKey,
            status: 'error',
            message: '선택한 날짜의 일조 분석을 불러오지 못했습니다.',
          });
      });
    return () => controller.abort();
  }, [
    api,
    currentMountainId,
    signedIn,
    sources,
    simulationDate,
    dailyRequestKey,
  ]);

  const requestInput = useMemo(() => {
    if (!currentMountainId || !sources || !season || year === undefined)
      return undefined;
    if (scope === 'SEGMENT' && !selectedSegment) return undefined;
    if (scope === 'AOI' && !aoi) return undefined;
    return {
      scope,
      ...(scope === 'SEGMENT' ? { segmentId: selectedSegment } : {}),
      ...(scope === 'AOI' ? { aoi } : {}),
      ndviAssetId,
      ndviSeason: season,
      ndviSeasonYear: year,
      simulationDate: effectiveSimulationDate,
    };
  }, [
    currentMountainId,
    sources,
    season,
    year,
    scope,
    selectedSegment,
    aoi,
    ndviAssetId,
    effectiveSimulationDate,
  ]);
  const contextKey = requestInput
    ? JSON.stringify([currentMountainId, requestInput])
    : '';
  const requestKey = contextKey
    ? JSON.stringify([sourcesRequestKey, contextKey])
    : '';

  const loadAnalysis = useCallback(
    async (signal?: AbortSignal) => {
      if (!currentMountainId || !requestInput || !signedIn) return;
      const id = currentMountainId;
      const key = JSON.stringify([id, requestInput]);
      setAnalysisState({ mountainId: id, requestKey, status: 'loading' });
      const body = (contextId?: string) => ({
        ...requestInput,
        ...(contextId ? { contextId } : {}),
      });
      const cachedContext =
        contextRef.current?.key === key ? contextRef.current.id : undefined;
      const send = (contextId?: string) =>
        api<SelectionResult>(
          `/api/admin/mountains/${encodeURIComponent(id)}/environment-selection`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(body(contextId)),
            signal,
          },
        );
      try {
        let value: SelectionResult;
        try {
          value = await send(cachedContext);
        } catch (error) {
          const conflict =
            error instanceof Error && error.message.includes('(409)');
          if (!conflict || !cachedContext) throw error;
          contextRef.current = undefined;
          value = await send();
        }
        if (signal?.aborted) return;
        if (value.mountainId !== id || value.scope !== requestInput.scope)
          throw new Error('분석 응답 기준이 요청과 일치하지 않습니다.');
        contextRef.current = { key, id: value.contextId };
        setAnalysisState({
          mountainId: id,
          requestKey,
          status: 'ready',
          value,
        });
      } catch (error) {
        if (signal?.aborted) return;
        const conflict =
          error instanceof Error && error.message.includes('(409)');
        setAnalysisState({
          mountainId: id,
          requestKey,
          status: 'error',
          message: conflict
            ? '자료 공개 버전이 변경되었습니다. 자동 재조회는 한 번만 시도했습니다.'
            : '환경 분석을 불러오지 못했습니다.',
        });
      }
    },
    [api, currentMountainId, requestInput, requestKey, signedIn],
  );

  useEffect(() => {
    if (!requestKey || !requestInput || !signedIn) return;
    const controller = new AbortController();
    const timer = window.setTimeout(
      () => void loadAnalysis(controller.signal),
      0,
    );
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [requestKey, requestInput, signedIn, loadAnalysis]);

  const currentAnalysisState =
    analysisState && analysisState.mountainId === currentMountainId
      ? analysisState
      : undefined;
  const activeAnalysisState =
    currentAnalysisState?.requestKey === requestKey
      ? currentAnalysisState
      : undefined;
  const analysis =
    activeAnalysisState?.status === 'ready'
      ? activeAnalysisState.value
      : undefined;
  const analysisErrorMessage =
    activeAnalysisState?.status === 'error' ? activeAnalysisState.message : '';
  const sourceVersionMatches = Boolean(
    analysis &&
    collection &&
    analysis.trailSourceVersion === collection.sourceVersion,
  );
  const referenceOnly =
    ndviForSelection?.publicationStatus === 'REFERENCE_ONLY';
  const staleImage =
    (pinned && sources && !ndviForSelection) ||
    (analysis &&
      ndviForSelection &&
      (analysis.ndviSource?.assetId !== ndviForSelection.assetId ||
        analysis.ndviSource.analysisId !== ndviForSelection.analysisId ||
        analysis.ndviSource.publicationRevision !==
          ndviForSelection.publicationRevision ||
        analysis.ndviSource.sha256 !== ndviForSelection.sha256 ||
        analysis.ndviSource.sourceVersion !== ndviForSelection.sourceVersion ||
        analysis.ndviSource.configHash !== ndviForSelection.configHash ||
        analysis.ndviSource.algorithmVersion !==
          ndviForSelection.algorithmVersion ||
        analysis.ndviSource.status !==
          (referenceOnly ? 'REFERENCE_ONLY' : 'READY')));
  const displayAnalysis =
    sourceVersionMatches && !staleImage ? analysis : undefined;
  const highlightedIds =
    scope === 'ALL' ? [] : (displayAnalysis?.segmentIds ?? []);
  const ndviMetric = referenceOnly
    ? displayAnalysis?.referenceNdvi
    : displayAnalysis?.ndvi;
  const activeMetric =
    indicator === 'ndvi' ? ndviMetric : displayAnalysis?.sunlight;
  const sunlightRevision = displayAnalysis?.sunlightSource?.publicationRevision;
  const currentDailyState =
    dailyState &&
    dailyState.mountainId === currentMountainId &&
    dailyState.requestKey === dailyRequestKey
      ? dailyState
      : undefined;
  const matchingDaily =
    currentDailyState?.status === 'ready' &&
    currentDailyState.value.simulationDate === simulationDate
      ? currentDailyState.value
      : undefined;
  const dailyLoadError = currentDailyState?.status === 'error';
  const sunlightIdentityMatches = Boolean(
    displayAnalysis?.sunlightSource &&
    matchingDaily &&
    displayAnalysis.sunlightSource.simulationDate ===
      matchingDaily.simulationDate &&
    displayAnalysis.sunlightSource.analysisId === matchingDaily.analysisId &&
    displayAnalysis.sunlightSource.publicationRevision ===
      matchingDaily.publicationRevision,
  );
  const ndviRaster =
    displayAnalysis?.ndviSource && ndviForSelection?.rasterUrl
      ? {
          key: `${ndviForSelection.assetId}/${ndviForSelection.publicationRevision}/${ndviForSelection.sha256}`,
          url: ndviForSelection.rasterUrl,
        }
      : undefined;
  const sunlightContent =
    sunlightIdentityMatches &&
    matchingDaily?.publicationStatus === 'PUBLISHED' &&
    matchingDaily.rasterStatus === 'READY' &&
    matchingDaily.raster?.contentUrl
      ? matchingDaily.raster
      : undefined;
  const sunlightRaster =
    sunlightContent &&
    displayAnalysis?.sunlightSource?.rasterStatus === 'READY' &&
    displayAnalysis.sunlightSource.raster?.contentUrl ===
      sunlightContent.contentUrl
      ? {
          key: `${matchingDaily?.analysisId}/${matchingDaily?.publicationRevision}`,
          url: sunlightContent.contentUrl,
        }
      : undefined;
  const currentWeatherState =
    weatherState &&
    weatherState.mountainId === currentMountainId &&
    weatherState.requestKey === sourcesRequestKey
      ? weatherState
      : undefined;
  const weather =
    currentWeatherState?.status === 'ready'
      ? currentWeatherState.value
      : undefined;
  const weatherElements = weather?.elements ?? [];
  const selectedMetricValue = activeMetric?.lengthWeightedMean;
  const changeScope = (next: Scope) => {
    setScope(next);
    setSelectedSegment(undefined);
    setAoi(undefined);
    setDrawing(next === 'AOI');
    contextRef.current = undefined;
  };

  const clearSelection = () => {
    setScope('ALL');
    setSelectedSegment(undefined);
    setAoi(undefined);
    setDrawing(false);
    contextRef.current = undefined;
  };

  const onRasterStatus = useCallback(
    (kind: Indicator, status: 'ready' | 'error' | 'loading') => {
      if (kind === 'ndvi') setNdviRasterStatus(status);
      else setSunlightRasterStatus(status);
    },
    [],
  );

  const sourcesLoading = !currentSourcesState;
  const sourcesError = currentSourcesState?.status === 'error';
  const environmentSelectionLoading = activeAnalysisState?.status === 'loading';
  const weatherLoadError = currentWeatherState?.status === 'error';

  return (
    <main className="environment-monitor" aria-label="환경 모니터링">
      <aside className="monitor-controls" aria-label="환경 조회 조건">
        <div className="monitor-panel-heading">
          <span>ENVIRONMENT</span>
          <h1>환경 모니터링</h1>
        </div>

        <section className="monitor-control-section">
          <label htmlFor="monitor-mountain">대상 산</label>
          <select
            id="monitor-mountain"
            value={mountain?.id ?? ''}
            onChange={(event) => {
              setScope('ALL');
              setSelectedSegment(undefined);
              setAoi(undefined);
              setDrawing(false);
              setPinned(undefined);
              setChosenSeason(undefined);
              setChosenYear(undefined);
              setChosenDate(undefined);
              setNdviVisible(false);
              setSunlightVisible(false);
              contextRef.current = undefined;
              const next = mountains.find(
                (item) => item.id === event.target.value,
              );
              if (next && next.id !== mountain?.id) onMountainChange(next.id);
            }}
            disabled={mountains.length === 0}
          >
            {mountains.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </select>
          <p className="monitor-muted">
            위성영상 기반 등산로 환경 자료를 확인합니다.
          </p>
        </section>

        <section className="monitor-control-section">
          <span className="monitor-label">조회 지표</span>
          <div
            className="monitor-segmented"
            role="group"
            aria-label="환경 지표"
          >
            <button
              type="button"
              aria-pressed={indicator === 'ndvi'}
              onClick={() => setIndicator('ndvi')}
            >
              식생환경
            </button>
            <button
              type="button"
              aria-pressed={indicator === 'sunlight'}
              onClick={() => setIndicator('sunlight')}
            >
              일조환경
            </button>
          </div>
          {indicator === 'ndvi' ? (
            <div className="monitor-period-fields">
              <label>
                연도
                <select
                  aria-label="NDVI 연도"
                  value={year ?? ''}
                  onChange={(event) => {
                    setPinned(undefined);
                    setChosenYear(Number(event.target.value));
                  }}
                  disabled={sourcesLoading || sourcesError}
                >
                  {yearOptions.map((value) => (
                    <option key={value} value={value}>
                      {value}년
                    </option>
                  ))}
                </select>
              </label>
              <label>
                계절
                <select
                  aria-label="NDVI 계절"
                  value={season ?? ''}
                  onChange={(event) => {
                    setPinned(undefined);
                    if (isSeason(event.target.value))
                      setChosenSeason(event.target.value);
                  }}
                  disabled={sourcesLoading || sourcesError}
                >
                  {seasons.map((item) => (
                    <option key={item.value} value={item.value}>
                      {item.label}
                    </option>
                  ))}
                </select>
              </label>
              {!signedIn && !sessionPending ? (
                <button
                  type="button"
                  className="monitor-reset-button monitor-field-note"
                  onClick={onLogin}
                >
                  로그인하고 공개 영상 조회
                </button>
              ) : sources && publishedSources.length > 0 ? (
                <div
                  className="monitor-field-note monitor-images"
                  role="group"
                  aria-label="공개 영상 선택"
                >
                  <p className="monitor-muted">
                    {ndviForSelection
                      ? '공개 영상 선택'
                      : '선택한 시기에 영상이 없습니다. 공개 영상을 선택하세요.'}
                  </p>
                  {publishedSources.map((image) => (
                    <button
                      key={image.assetId}
                      type="button"
                      className="monitor-reset-button"
                      aria-pressed={ndviForSelection?.assetId === image.assetId}
                      title={image.observedOn ?? '관측일 미확인'}
                      onClick={() => {
                        setPinned({ ...image });
                        setChosenYear(image.seasonYear);
                        setChosenSeason(image.season);
                      }}
                    >
                      {image.seasonYear}년 {seasonName[image.season]}
                      {image.publicationStatus === 'REFERENCE_ONLY' &&
                        ' · 참고'}
                    </button>
                  ))}
                </div>
              ) : sources ? (
                <p className="monitor-muted monitor-field-note">
                  이 산에 표시할 수 있는 공개 영상이 없습니다.
                </p>
              ) : null}
            </div>
          ) : (
            <div className="monitor-date-field">
              <label htmlFor="monitor-sunlight-date">일조 분석 날짜</label>
              <select
                id="monitor-sunlight-date"
                aria-label="일조 분석 날짜"
                value={simulationDate}
                onChange={(event) => setChosenDate(event.target.value || null)}
                disabled={
                  !sunlightDates.length || sourcesLoading || sourcesError
                }
              >
                {sunlightDates.length === 0 ? (
                  <option value="">공개된 날짜 없음</option>
                ) : (
                  <>
                    <option value="">날짜 선택 안 함</option>
                    {sunlightDates.map((item) => (
                      <option
                        key={item.simulationDate}
                        value={item.simulationDate}
                      >
                        {item.simulationDate}
                      </option>
                    ))}
                  </>
                )}
              </select>
              <span className="monitor-muted">
                한국시간 기준 하루의 잠재 직사 일조
              </span>
              {sunlightOnObservationDate &&
                sunlightOnObservationDate !== simulationDate && (
                  <button
                    type="button"
                    className="monitor-reset-button"
                    disabled={sourcesLoading || sourcesError}
                    onClick={() => setChosenDate(sunlightOnObservationDate)}
                  >
                    NDVI 관측일로 맞추기 · {sunlightOnObservationDate}
                  </button>
                )}
            </div>
          )}
        </section>

        <section className="monitor-control-section">
          <span className="monitor-label">분석 대상</span>
          <div
            className="monitor-mode-list"
            role="group"
            aria-label="분석 대상 범위"
          >
            <button
              type="button"
              aria-pressed={scope === 'ALL'}
              onClick={() => changeScope('ALL')}
            >
              <span>산 전체</span>
              <small>전체 등산로 구간</small>
            </button>
            <button
              type="button"
              aria-pressed={scope === 'SEGMENT'}
              onClick={() => changeScope('SEGMENT')}
            >
              <span>개별 등산로</span>
              <small>지도에서 구간을 선택</small>
            </button>
            <button
              type="button"
              aria-pressed={scope === 'AOI'}
              onClick={() => changeScope('AOI')}
            >
              <span>관심 영역</span>
              <small>영역과 교차하는 구간</small>
            </button>
          </div>
          {scope === 'SEGMENT' && (
            <p className="monitor-inline-help">
              지도의 선을 눌러 분석할 구간을 고르세요.
            </p>
          )}
          {scope === 'AOI' && (
            <div className="monitor-aoi-actions">
              <p className="monitor-inline-help">
                AOI와 교차하는 원천 구간 전체의 길이와 지표를 집계합니다.
              </p>
              <button
                type="button"
                className="monitor-text-button"
                onClick={() => {
                  setAoi(undefined);
                  setDrawing(true);
                }}
              >
                영역 다시 그리기
              </button>
              <button
                type="button"
                className="monitor-text-button"
                onClick={clearSelection}
              >
                선택 초기화
              </button>
            </div>
          )}
          {scope !== 'ALL' && (
            <button
              type="button"
              className="monitor-reset-button"
              onClick={clearSelection}
            >
              분석 대상 초기화
            </button>
          )}
        </section>

        <section className="monitor-control-section monitor-layer-section">
          <span className="monitor-label">지도 레이어</span>
          <label className="monitor-layer-toggle">
            <span>
              <strong>NDVI 식생 래스터{referenceOnly && ' · 참고용'}</strong>
              <small>
                {ndviRaster
                  ? `${year}년 ${season ? seasonName[season] : ''} · ${ndviForSelection?.observedOn ?? '관측일 미확인'}`
                  : '선택 조건의 공개 래스터 없음'}
              </small>
            </span>
            <input
              type="checkbox"
              checked={ndviVisible && Boolean(ndviRaster)}
              disabled={!ndviRaster}
              onChange={(event) => setNdviVisible(event.target.checked)}
              aria-label="NDVI 래스터 표시"
            />
          </label>
          <label className="monitor-layer-toggle">
            <span>
              <strong>일조시간 래스터</strong>
              <small>
                {sunlightRaster
                  ? `${simulationDate} · ${qualityLabel(matchingDaily?.qualityStatus)}`
                  : '선택 날짜의 공개 래스터 없음'}
              </small>
            </span>
            <input
              type="checkbox"
              checked={sunlightVisible && Boolean(sunlightRaster)}
              disabled={!sunlightRaster}
              onChange={(event) => setSunlightVisible(event.target.checked)}
              aria-label="일조시간 래스터 표시"
            />
          </label>
          {ndviRaster && ndviVisible && ndviRasterStatus === 'error' && (
            <p className="monitor-inline-error">
              NDVI 래스터를 불러오지 못했습니다.
            </p>
          )}
          {sunlightVisible && sunlightRasterStatus === 'error' && (
            <p className="monitor-inline-error">
              일조시간 래스터를 불러오지 못했습니다.
            </p>
          )}
        </section>

        <section className="monitor-weather" aria-label="현재 저장 기상정보">
          <header>
            <div>
              <span>WEATHER · LATEST STORED</span>
              <h2>현재 기상</h2>
            </div>
            <button
              type="button"
              className="monitor-icon-button"
              aria-label="자료 새로고침"
              onClick={() => setRefresh((value) => value + 1)}
            >
              ↻
            </button>
          </header>
          {sessionPending ? (
            <p role="status">관리자 인증 확인 중입니다.</p>
          ) : !signedIn ? (
            <div className="monitor-weather-empty">
              <p>관리자 인증 후 저장 관측정보를 조회할 수 있습니다.</p>
              <button type="button" onClick={onLogin}>
                관리자 로그인
              </button>
            </div>
          ) : weatherLoadError ? (
            <p role="status">
              {currentWeatherState?.status === 'error'
                ? currentWeatherState.message
                : '기상 조회 실패'}
            </p>
          ) : !weather ? (
            <p role="status">기상 자료를 불러오는 중입니다.</p>
          ) : (
            <>
              <div className="monitor-weather-status">
                <strong>
                  {weather.provider} · {weatherStateLabel(weather.status)}
                </strong>
                <span>{weatherStateLabel(weather.freshnessStatus)}</span>
              </div>
              <p className="monitor-weather-station">
                {weather.station
                  ? `${weather.station.name} · ${weather.station.distanceM == null ? '거리 미확인' : `${numberFormat.format(weather.station.distanceM)}m`}${weather.station.elevationM == null ? '' : ` · 해발 ${numberFormat.format(weather.station.elevationM)}m`}`
                  : weatherStateLabel(weather.status)}
              </p>
              <dl className="monitor-weather-grid">
                {weatherElements.map((element) => (
                  <div key={element.element} className="monitor-weather-item">
                    <dt>{elementLabel(element.element)}</dt>
                    <dd>
                      {element.value == null
                        ? '자료 없음'
                        : `${numberFormat.format(element.value)} ${element.unit}`}
                    </dd>
                    <small>
                      {element.observedAt
                        ? `관측 ${formatWeatherTime(element.observedAt)}`
                        : weatherStateLabel(element.sampleStatus)}
                    </small>
                    <small>
                      {element.ageMinutes == null
                        ? weatherStateLabel(element.freshnessStatus)
                        : `${element.ageMinutes}분 경과 · ${weatherStateLabel(element.freshnessStatus)}`}
                    </small>
                    {element.element === 'rain' &&
                      element.accumulationMinutes > 0 && (
                        <small>
                          {element.accumulationMinutes}분 누적
                          {element.accumulationStart
                            ? ` · ${formatWeatherTime(element.accumulationStart)}부터`
                            : ''}
                        </small>
                      )}
                  </div>
                ))}
              </dl>
              <p className="monitor-weather-time">
                관측: {formatWeatherTime(weather.latestObservedAt)}
                <br />
                조회 기준: {formatWeatherTime(weather.asOf)}
              </p>
              {weather.lastCollection &&
                weather.lastCollection.status !== 'ok' &&
                weather.lastCollection.status !== 'no_data' && (
                  <p className="monitor-weather-warning">
                    최근 수집 상태: {weather.lastCollection.status} ·{' '}
                    {formatWeatherTime(weather.lastCollection.attemptedAt)}
                  </p>
                )}
              <p className="monitor-weather-note">
                기상 관측은 위성영상·일조 분석 기준과 별도로 표시합니다.
              </p>
            </>
          )}
        </section>
      </aside>

      <MonitoringMap
        mountain={mountain}
        collection={collection}
        trailMessage={trailMessage}
        scope={scope}
        drawing={drawing}
        aoiGeometry={aoi}
        selectedIds={highlightedIds}
        indicator={indicator}
        metrics={displayAnalysis}
        daylightMinutes={
          displayAnalysis?.sunlightSource?.daylightMinutes ??
          matchingDaily?.daylightMinutes ??
          null
        }
        ndviRaster={ndviRaster}
        ndviVisible={ndviVisible && !!ndviRaster}
        ndviRasterStatus={ndviRasterStatus}
        sunlightRaster={sunlightRaster}
        sunlightVisible={sunlightVisible}
        sunlightRasterStatus={sunlightRasterStatus}
        onSegmentSelect={(id) => {
          setScope('SEGMENT');
          setSelectedSegment(id);
          contextRef.current = undefined;
        }}
        onAoiDrawn={(geometry) => {
          setAoi(geometry);
          setDrawing(false);
          contextRef.current = undefined;
        }}
        onRasterStatus={onRasterStatus}
      />

      <aside className="monitor-results" aria-label="환경 분석 결과">
        <div className="monitor-results-heading">
          <div>
            <span>ENVIRONMENT SUMMARY</span>
            <h2>{mountain?.name ?? '산별'} 환경 분석 결과</h2>
          </div>
          <button
            type="button"
            className="monitor-refresh-button"
            onClick={() => setRefresh((value) => value + 1)}
          >
            새로고침
          </button>
        </div>
        <div className="monitor-results-scope">
          <span>
            {scope === 'ALL'
              ? '산 전체'
              : scope === 'SEGMENT'
                ? `개별 구간${selectedSegment ? ` · ${selectedSegment}` : ''}`
                : '관심 영역'}
          </span>
          <span>
            {indicator === 'ndvi'
              ? year
                ? `${year}년 ${season ? seasonName[season] : ''}`
                : '연도·계절 미선택'
              : simulationDate || '일조 날짜 미선택'}
          </span>
        </div>
        {sessionPending ? (
          <div className="monitor-state-card" role="status">
            관리자 인증을 확인하고 있습니다.
          </div>
        ) : !signedIn ? (
          <section
            className="monitor-demo-guide"
            aria-labelledby="monitor-demo-guide-title"
          >
            <header>
              <span>RIDGELENS · DEMO GUIDE</span>
              <h3 id="monitor-demo-guide-title">이 순서로 시연해 보세요</h3>
              <p>관리자 로그인 후 실제 자료와 관리 기능을 차례로 확인합니다.</p>
            </header>
            <ol>
              <li>
                <span>01</span>
                <div>
                  <strong>사계절 환경</strong>
                  <p>관악산·북한산의 식생 자료와 일조 모의일 비교</p>
                </div>
              </li>
              <li>
                <span>02</span>
                <div>
                  <strong>등산로 구간 분석</strong>
                  <p>지도에서 개별 구간이나 관심 영역 선택</p>
                </div>
              </li>
              <li>
                <span>03</span>
                <div>
                  <strong>자료·분석 운영</strong>
                  <p>위성영상, 분석 작업과 결과 검수 상태 확인</p>
                </div>
              </li>
              <li>
                <span>04</span>
                <div>
                  <strong>겨울철 점검·조치</strong>
                  <p>구간별 점검 계획과 제설·결빙 작업 관리</p>
                </div>
              </li>
            </ol>
            <p className="monitor-demo-note">
              실제 점검 기록과 조치 완료는 담당자가 입력한 경우에만 표시됩니다.
            </p>
            <button
              className="monitor-demo-login"
              type="button"
              onClick={onLogin}
            >
              관리자 로그인 후 시연 시작
            </button>
          </section>
        ) : sourcesLoading ? (
          <div className="monitor-state-card" role="status">
            공개 환경 자료를 불러오는 중입니다.
          </div>
        ) : sourcesError ? (
          <div className="monitor-state-card monitor-state-error" role="alert">
            <p>
              {currentSourcesState?.status === 'error'
                ? currentSourcesState.message
                : '환경 자료 조회 실패'}
            </p>
            <button
              type="button"
              onClick={() => setRefresh((value) => value + 1)}
            >
              다시 시도
            </button>
          </div>
        ) : staleImage ? (
          <div className="monitor-state-card monitor-state-error" role="alert">
            선택한 영상의 공개 버전이 변경되었거나 사용할 수 없습니다. 위성영상
            관리에서 다시 선택하세요.
          </div>
        ) : !requestInput && scope === 'SEGMENT' ? (
          <div className="monitor-state-card">
            분석할 등산로 구간을 지도에서 선택하세요.
          </div>
        ) : !requestInput && scope === 'AOI' ? (
          <div className="monitor-state-card">
            지도에서 AOI를 그리면 교차 구간을 분석합니다.
          </div>
        ) : environmentSelectionLoading || !activeAnalysisState ? (
          <div className="monitor-state-card" role="status">
            선택 범위의 환경 지표를 계산하고 있습니다.
          </div>
        ) : analysisErrorMessage ? (
          <div className="monitor-state-card monitor-state-error" role="alert">
            <p>{analysisErrorMessage}</p>
            <button type="button" onClick={() => void loadAnalysis()}>
              다시 분석
            </button>
          </div>
        ) : analysis && !collection ? (
          <div className="monitor-state-card" role="status">
            등산로 원천 버전을 확인하고 있습니다.
          </div>
        ) : analysis && !sourceVersionMatches ? (
          <div className="monitor-state-card monitor-state-error" role="alert">
            <p>
              등산로 원천 버전이 바뀌었습니다. 최신 분석 자료를 다시 불러오세요.
            </p>
            <button
              type="button"
              onClick={() => setRefresh((value) => value + 1)}
            >
              자료 새로고침
            </button>
          </div>
        ) : displayAnalysis ? (
          <>
            {referenceOnly && (
              <p className="monitor-reference-note">
                <strong>참고용 NDVI</strong> · 구름과 그림자 마스크를 확인할 수
                없어 정식 집계에서 제외했습니다. 수치가 있는 구간만 참고용으로
                계산합니다.
              </p>
            )}
            <section className="monitor-primary-metric">
              <span>
                {indicator === 'ndvi'
                  ? referenceOnly
                    ? '참고용 길이 가중 평균 NDVI'
                    : '길이 가중 평균 NDVI'
                  : '길이 가중 평균 일일 잠재 일조'}
              </span>
              <strong>
                {selectedMetricValue == null
                  ? '자료 미확보'
                  : indicator === 'ndvi'
                    ? ndviFormat.format(selectedMetricValue)
                    : `${numberFormat.format(selectedMetricValue)}분`}
              </strong>
              <small>
                {indicator === 'ndvi'
                  ? `${dateLabel(displayAnalysis.ndviSource?.observedOn)} 관측 · ${qualityLabel(displayAnalysis.ndviSource?.status)}`
                  : `${simulationDate} 분석 · 낮 길이 ${displayAnalysis.sunlightSource?.daylightMinutes == null ? '미확보' : `${numberFormat.format(displayAnalysis.sunlightSource.daylightMinutes)}분`}`}
              </small>
            </section>
            <section className="monitor-summary-grid">
              <div>
                <span>선택 구간</span>
                <strong>
                  {numberFormat.format(displayAnalysis.selectedSegments)}개
                </strong>
              </div>
              <div>
                <span>전체 길이</span>
                <strong>
                  {numberFormat.format(displayAnalysis.totalLengthM)}m
                </strong>
              </div>
              <div>
                <span>
                  {indicator === 'ndvi'
                    ? referenceOnly
                      ? 'NDVI 참고 구간'
                      : 'NDVI 유효 자료'
                    : '일조 유효 자료'}
                </span>
                <strong>
                  {activeMetric
                    ? `${activeMetric.validSegments}/${displayAnalysis.selectedSegments}`
                    : '—'}
                </strong>
              </div>
              <div>
                <span>길이 기준 자료 확보율</span>
                <strong>
                  {activeMetric?.validLengthRatio == null
                    ? '자료 없음'
                    : coverageFormat.format(activeMetric.validLengthRatio)}
                </strong>
              </div>
            </section>
            <section className="monitor-secondary-metrics">
              <h3>환경 지표</h3>
              <dl>
                <dt>NDVI 관측일</dt>
                <dd>{dateLabel(displayAnalysis.ndviSource?.observedOn)}</dd>
                <dt>길이 가중 평균 NDVI{referenceOnly && ' (참고)'}</dt>
                <dd>
                  {ndviMetric?.lengthWeightedMean == null
                    ? '자료 미확보'
                    : ndviFormat.format(ndviMetric.lengthWeightedMean)}
                </dd>
                <dt>일조 모의일</dt>
                <dd>
                  {dateLabel(displayAnalysis.sunlightSource?.simulationDate)}
                </dd>
                <dt>평균 일일 잠재 일조</dt>
                <dd>
                  {displayAnalysis.sunlight.lengthWeightedMean == null
                    ? '자료 미확보'
                    : `${numberFormat.format(displayAnalysis.sunlight.lengthWeightedMean)}분`}
                </dd>
                <dt>일조 노출 비율</dt>
                <dd>
                  {displayAnalysis.sunlightExposureFraction == null
                    ? '자료 미확보'
                    : `${numberFormat.format(displayAnalysis.sunlightExposureFraction * 100)}%`}
                </dd>
                <dt>집계 구간 길이</dt>
                <dd>
                  NDVI{referenceOnly && '(참고)'}{' '}
                  {numberFormat.format(ndviMetric?.validLengthM ?? 0)}m · 일조{' '}
                  {numberFormat.format(displayAnalysis.sunlight.validLengthM)}m
                </dd>
              </dl>
            </section>
            {activeMetric?.distribution.length ? (
              <details className="monitor-distribution">
                <summary>
                  {indicator === 'ndvi'
                    ? referenceOnly
                      ? '참고용 NDVI'
                      : 'NDVI'
                    : '일조시간'}{' '}
                  값 분포 · {activeMetric.distribution.length}개 고유값
                </summary>
                <div className="monitor-distribution-list">
                  {activeMetric.distribution.map((item) => (
                    <div
                      className="monitor-distribution-item"
                      key={`${item.value}/${item.lengthM}`}
                    >
                      <div>
                        <span>
                          {indicator === 'ndvi'
                            ? ndviFormat.format(item.value)
                            : `${numberFormat.format(item.value)}분`}
                        </span>
                        <strong>{numberFormat.format(item.lengthM)}m</strong>
                      </div>
                      <span className="monitor-distribution-track">
                        <i
                          style={{
                            width: `${Math.min(100, Math.max(0, item.fractionOfValidLength * 100))}%`,
                          }}
                        />
                      </span>
                    </div>
                  ))}
                </div>
              </details>
            ) : null}
            <section className="monitor-quality">
              <h3>분석 기준 및 자료 품질</h3>
              <dl>
                <dt>등산로 원천 버전</dt>
                <dd>{displayAnalysis.trailSourceVersion}</dd>
                <dt>NDVI 공개 리비전</dt>
                <dd>
                  {displayAnalysis.ndviSource
                    ? `R${displayAnalysis.ndviSource.publicationRevision} · ${displayAnalysis.ndviSource.algorithmVersion ?? '알고리즘 미상'}`
                    : '선택 시기 공개자료 없음'}
                </dd>
                <dt>일조 공개 리비전</dt>
                <dd>
                  {displayAnalysis.sunlightSource
                    ? `${sunlightRevision == null ? displayAnalysis.sunlightSource.publicationStatus : `R${sunlightRevision}`} · ${displayAnalysis.sunlightSource.analysisId ?? '분석 ID 없음'}`
                    : '선택 날짜 공개자료 없음'}
                </dd>
                <dt>NDVI 품질</dt>
                <dd>
                  {referenceOnly
                    ? '참고용 · 마스크 미확인'
                    : `${qualityLabel(displayAnalysis.ndvi.status)} · ${qualityLabel(displayAnalysis.ndviSourceStatus)}`}
                </dd>
                <dt>일조 품질</dt>
                <dd>
                  {qualityLabel(displayAnalysis.sunlight.status)} ·{' '}
                  {qualityLabel(displayAnalysis.sunlightSource?.rasterStatus)}
                </dd>
                <dt>일조 통계·COG 기준</dt>
                <dd>
                  {!effectiveSimulationDate
                    ? '비교할 일조 날짜 없음'
                    : sunlightIdentityMatches
                      ? '분석 ID·공개 리비전 일치'
                      : dailyLoadError
                        ? '일조 상세 자료 조회 실패'
                        : '분석 버전 대조 대기 또는 불일치'}
                </dd>
              </dl>
              {displayAnalysis.sunlightSource &&
                displayAnalysis.sunlightSource.publicationStatus !==
                  'PUBLISHED' && (
                  <p>
                    검수·공개되지 않은 일조 분석은 공식 결과로 표시하지
                    않습니다.
                  </p>
                )}
              <p className="monitor-analysis-note">
                일조는 지형 기반 잠재 직사 일조이며 실제 기상 관측 일조가
                아닙니다. AOI는 교차한 원천 구간 전체를 사용합니다.
              </p>
            </section>
          </>
        ) : (
          <div className="monitor-state-card">
            선택 조건의 분석 결과가 없습니다.
          </div>
        )}
        {sources?.ndviSources.length === 0 && signedIn && (
          <p className="monitor-bottom-notice">
            등록된 NDVI 자료가 없습니다. 선택 연도·계절의 자료가 있으면 이
            화면에서 조회할 수 있습니다.
          </p>
        )}
        {exactSunlightDate && matchingDaily?.summary.validSegments === 0 && (
          <p className="monitor-bottom-notice">
            선택한 일조 날짜에 유효한 구간 자료가 없습니다.
          </p>
        )}
      </aside>
    </main>
  );
}
