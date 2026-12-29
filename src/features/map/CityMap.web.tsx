import { useEffect, useImperativeHandle, useRef } from 'react';
import { View, type HostInstance } from 'react-native';

import type { CityMapProps, CityMapRef } from './CityMap';
import type { CameraView } from './followCamera';
import { mapStyle } from './mapStyle';

/**
 * Browser preview for development only: MapLibre's React Native package has no web version, so
 * this draws the same style with MapLibre's web library. The phone apps never include this file.
 */
const LIB = 'https://unpkg.com/maplibre-gl@6.23.1/dist';
// Metro would try to bundle a plain import().
const load = (url: string): Promise<any> => new Function('u', 'return import(u)')(url);

export function CityMap({ ref, initialView, onLoad, onError }: CityMapProps) {
  const host = useRef<HostInstance>(null);
  const map = useRef<{ jumpTo: (v: CameraView) => void; remove: () => void } | null>(null);
  const latest = useRef(initialView);
  useImperativeHandle(ref, (): CityMapRef => ({
    show: (view) => {
      latest.current = view;
      map.current?.jumpTo(view);
    },
  }), []);

  useEffect(() => {
    let gone = false;
    load(`${LIB}/maplibre-gl.mjs`)
      .then((gl) => {
        if (gone) return;
        gl.setWorkerUrl(URL.createObjectURL(new Blob([`import "${LIB}/maplibre-gl-worker.mjs"`], { type: 'text/javascript' })));
        const m = new gl.Map({
          container: host.current, style: mapStyle, ...latest.current,
          maxPitch: 60, interactive: false, attributionControl: false,
        });
        map.current = m;
        m.on('load', onLoad);
        m.on('error', onError);
      })
      .catch(onError);
    return () => {
      gone = true;
      map.current?.remove();
      map.current = null;
    };
  }, [onLoad, onError]);

  return <View ref={host} style={{ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 }} />;
}
