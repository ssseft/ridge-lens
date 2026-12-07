import Map from 'ol/Map';
import View from 'ol/View';
import { defaults as defaultControls } from 'ol/control/defaults';
import GeoJSON from 'ol/format/GeoJSON';
import TileLayer from 'ol/layer/Tile';
import VectorLayer from 'ol/layer/Vector';
import { fromLonLat } from 'ol/proj';
import OSM from 'ol/source/OSM';
import VectorSource from 'ol/source/Vector';
import Stroke from 'ol/style/Stroke';
import Style from 'ol/style/Style';
import { useEffect, useRef } from 'react';
import type { TrailCollection } from './trails';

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

type TrailMapProps = {
  mountain: { longitude: number; latitude: number } | undefined;
  collection: TrailCollection | undefined;
  selectedId: string | undefined;
  onSelect: (id: string | undefined) => void;
};

export function TrailMap({
  mountain,
  collection,
  selectedId,
  onSelect,
}: TrailMapProps) {
  const target = useRef<HTMLDivElement>(null);
  const layers = useRef<{ map: Map; source: VectorSource } | null>(null);

  useEffect(() => {
    if (!target.current) return;
    const source = new VectorSource({ wrapX: false });
    const trailLayer = new VectorLayer({ source, style: trailStyle });
    const map = new Map({
      target: target.current,
      layers: [new TileLayer({ source: new OSM() }), trailLayer],
      view: new View({
        center: initialCenter,
        zoom: 13,
        projection: 'EPSG:3857',
      }),
      controls: defaultControls({ attributionOptions: { collapsible: false } }),
    });
    layers.current = { map, source };

    map.on('singleclick', (event) => {
      const id = map.forEachFeatureAtPixel(
        event.pixel,
        (feature) => feature.getId(),
        { layerFilter: (layer) => layer === trailLayer, hitTolerance: 5 },
      );
      onSelect(typeof id === 'string' ? id : undefined);
    });

    return () => {
      map.dispose();
      layers.current = null;
    };
  }, [onSelect]);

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

  return (
    <section className="map-shell" aria-label="산행 지도">
      <div
        className="map"
        ref={target}
        role="region"
        aria-label="OpenStreetMap 등산로 지도"
        tabIndex={0}
      />
    </section>
  );
}
