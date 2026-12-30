import { useEffect, useImperativeHandle, useRef } from 'react';
import { Image, View, type HostInstance } from 'react-native';

import { usePalette } from '@/features/settings/darkMode';
import { colors } from '@/theme';
import type { CityMapProps, CityMapRef } from './CityMap';
import type { CameraView, LngLat } from './followCamera';
import { closestGem, gemIcons, gemLayout, tapBox } from './gemLayer';
import { ABOVE_PAINT, buildMapStyle } from './mapStyle';

/**
 * Browser preview for development only: MapLibre's React Native package has no web version, so
 * this draws the same style with MapLibre's web library. The phone apps never include this file.
 */
const LIB = 'https://unpkg.com/maplibre-gl@6.23.1/dist';
// Metro would try to bundle a plain import().
const load = (url: string): Promise<any> => new Function('u', 'return import(u)')(url);

const routeShape = (route: LngLat[][]) => ({
  type: 'Feature', properties: {}, geometry: { type: 'MultiLineString', coordinates: route.filter((part) => part.length > 1) },
});

export function CityMap({ ref, initialView, tiles, settled, live, route, gems, onLoad, onError }: CityMapProps) {
  const host = useRef<HostInstance>(null);
  const map = useRef<any>(null);
  const latest = useRef(initialView);
  useImperativeHandle(ref, (): CityMapRef => ({
    show: (view) => {
      latest.current = view;
      map.current?.jumpTo(view);
    },
    gemAt: async (x, y) => {
      const m = map.current;
      if (!m?.getLayer('gems')) return null;
      return closestGem(m.queryRenderedFeatures(tapBox(x, y), { layers: ['gems'] }), x, y, (at) => {
        const p = m.project(at);
        return [p.x, p.y];
      });
    },
  }), []);

  const palette = usePalette();
  const shapes = useRef({ settled, live, route: routeShape(route), gems });
  useEffect(() => {
    shapes.current = { settled, live, route: routeShape(route), gems };
    for (const [id, data] of Object.entries(shapes.current)) map.current?.getSource?.(id)?.setData(data);
  }, [settled, live, route, gems]);

  useEffect(() => {
    let gone = false;
    load(`${LIB}/maplibre-gl.mjs`)
      .then((gl) => {
        if (gone) return;
        gl.setWorkerUrl(URL.createObjectURL(new Blob([`import "${LIB}/maplibre-gl-worker.mjs"`], { type: 'text/javascript' })));
        const m = new gl.Map({
          container: host.current, style: buildMapStyle(tiles, palette), ...latest.current,
          maxPitch: 60, interactive: false, attributionControl: false,
        });
        map.current = m;
        m.on('load', async () => {
          for (const id of ['settled', 'live', 'route']) {
            m.addSource(id, { type: 'geojson', data: shapes.current[id as 'live'] });
            if (id === 'route') m.addLayer({ id, type: 'line', source: id, paint: { 'line-color': colors.boot, 'line-width': 3 } });
            else {
              m.addLayer({ id, type: 'fill', source: id, paint: { 'fill-color': palette.paint } }, ABOVE_PAINT);
              m.addLayer({ id: `${id}-edge`, type: 'line', source: id, paint: { 'line-color': palette.paint, 'line-width': 1.5 } }, ABOVE_PAINT);
              m.addLayer({ id: `${id}-veil`, type: 'fill', source: id, paint: { 'fill-color': palette.paint, 'fill-opacity': palette.veil, 'fill-antialias': false } });
            }
          }
          for (const [name, icon] of Object.entries(gemIcons)) m.addImage(name, (await m.loadImage((Image as any).resolveAssetSource?.(icon)?.uri ?? (icon as any).uri ?? icon)).data);
          m.addSource('gems', { type: 'geojson', data: shapes.current.gems });
          m.addLayer({ id: 'gems', type: 'symbol', source: 'gems', layout: gemLayout });
          onLoad();
        });
        m.on('error', onError);
      })
      .catch(onError);
    return () => {
      gone = true;
      map.current?.remove();
      map.current = null;
    };
  }, [tiles, palette, onLoad, onError]);

  return <View ref={host} style={{ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 }} />;
}
