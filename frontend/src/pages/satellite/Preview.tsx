import { useEffect, useRef, useState } from 'react';
import Map from 'ol/Map';
import View from 'ol/View';
import GeoTIFF from 'ol/source/GeoTIFF';
import WebGLTileLayer from 'ol/layer/WebGLTile';

export function Preview({
  url,
  thumbnail,
  empty = '미리보기 미제공',
}: {
  url?: string | null;
  thumbnail?: string;
  empty?: string;
}) {
  const target = useRef<HTMLSpanElement>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!url || !target.current) return;
    const controller = new AbortController();
    const source = new GeoTIFF({
      sources: [
        {
          url,
          bands: [1],
          loader: (path, headers, signal) =>
            fetch(path, {
              headers,
              signal: AbortSignal.any([signal, controller.signal]),
            }),
        },
      ],
      normalize: false,
      interpolate: false,
    });
    let map: Map | undefined;
    const fail = () => {
      if (!controller.signal.aborted) setFailed(true);
    };
    source.on('tileloaderror', fail);
    void source
      .getView()
      .then((options) => {
        if (controller.signal.aborted || !target.current) return;
        const view = new View(options);
        const layer = new WebGLTileLayer({
          source,
          style: {
            color: [
              'case',
              ['all', ['>=', ['band', 1], -1], ['<=', ['band', 1], 1]],
              [
                'interpolate',
                ['linear'],
                ['band', 1],
                -1,
                '#8c2d04',
                -0.5,
                '#d95f0e',
                0,
                '#f7f7f7',
                0.5,
                '#78c679',
                1,
                '#006837',
              ],
              'rgba(0,0,0,0)',
            ],
          },
        });
        map = new Map({
          target: target.current,
          layers: [layer],
          controls: [],
          interactions: [],
          view,
        });
        if (options.extent) view.fit(options.extent, { size: map.getSize() });
      })
      .catch(fail);
    return () => {
      controller.abort();
      map?.dispose();
      source.dispose();
    };
  }, [url]);
  return (
    <span className="sat-preview">
      {failed ? (
        '미리보기 로드 실패'
      ) : url ? (
        <span className="sat-map" ref={target} />
      ) : thumbnail?.startsWith('https://') ? (
        <img
          alt="위성영상 미리보기"
          referrerPolicy="no-referrer"
          src={thumbnail}
          onError={() => setFailed(true)}
        />
      ) : (
        empty
      )}
    </span>
  );
}
