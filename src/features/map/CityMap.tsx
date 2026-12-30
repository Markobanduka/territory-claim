import { Camera, GeoJSONSource, Images, Layer, Map, type CameraRef, type MapRef } from '@maplibre/maplibre-react-native';
import { useImperativeHandle, useMemo, useRef, type Ref } from 'react';
import { StyleSheet } from 'react-native';

import type { Painted } from '@/features/walk/walkRecorder';
import { usePalette } from '@/features/settings/darkMode';
import { colors } from '@/theme';
import { closestGem, gemIcons, gemLayout, tapBox } from './gemLayer';
import { MAX_ZOOM, MIN_ZOOM, type CameraView, type LngLat } from './followCamera';
import { ABOVE_PAINT, buildMapStyle } from './mapStyle';

export type CityMapRef = {
  show: (view: CameraView) => void;
  /** The id of the place whose gem is at a point on the map view, if any. */
  gemAt: (x: number, y: number) => Promise<string | null>;
};
export type CityMapProps = {
  ref: Ref<CityMapRef>;
  initialView: CameraView;
  /** Map version to show, or null for the latest. */
  tiles: string | null;
  /** Ground painted before this walk, and by it. */
  settled: Painted;
  live: Painted;
  route: LngLat[][];
  /** Places to collect from. Each has an `icon`: gem or gem-found. */
  gems: GeoJSON.FeatureCollection<GeoJSON.Point>;
  onLoad: () => void;
  onError: () => void;
};

const routeShape = (route: LngLat[][]): GeoJSON.Feature<GeoJSON.MultiLineString> => ({
  type: 'Feature', properties: {}, geometry: { type: 'MultiLineString', coordinates: route.filter((part) => part.length > 1) },
});
// The outline hides hairlines where two map squares meet.
const fillOf = (color: string) => ({ 'fill-color': color }) as const;
const edgeOf = (color: string) => ({ 'line-color': color, 'line-width': 1.5 }) as const;
// Drawn again over the buildings, so painted ground reads as one piece.
const veilOf = (color: string, opacity: number) => ({ 'fill-color': color, 'fill-opacity': opacity, 'fill-antialias': false }) as const;
const routeLine = { 'line-color': colors.boot, 'line-width': 3 } as const;

/** The 3D city. It takes no touches itself; the screen above it drives the camera. */
export function CityMap({ ref, initialView, tiles, settled, live, route, gems, onLoad, onError }: CityMapProps) {
  const camera = useRef<CameraRef>(null);
  const map = useRef<MapRef>(null);
  useImperativeHandle(ref, () => ({
    show: (view) => {
      try {
        camera.current?.setStop({ ...view, duration: 0 }).catch(() => {});
      } catch {
        // The native camera isn't attached yet; the next frame will catch up.
      }
    },
    gemAt: async (x, y) => {
      const m = map.current;
      if (!m) return null;
      const gems = await m.queryRenderedFeatures(tapBox(x, y), { layers: ['gems-icon'] });
      return closestGem(gems, x, y, async (at) => m.project(at));
    },
  }), []);

  const palette = usePalette();
  const style = useMemo(() => buildMapStyle(tiles, palette), [tiles, palette]);
  const [paintFill, paintEdge, paintVeil] = useMemo(() => [fillOf(palette.paint), edgeOf(palette.paint), veilOf(palette.paint, palette.veil)], [palette]);
  const trail = useMemo(() => routeShape(route), [route]);

  return (
    <Map
      ref={map}
      key={palette.block} // a fresh map for day and night, so paint is never lost while styles swap
      style={StyleSheet.absoluteFill}
      mapStyle={style}
      dragPan={false}
      touchZoom={false}
      doubleTapZoom={false}
      doubleTapHoldZoom={false}
      touchRotate={false}
      touchPitch={false}
      attribution={false}
      logo={false}
      compass={false}
      scaleBar={false}
      onDidFinishLoadingMap={onLoad}
      onDidFailLoadingMap={onError}>
      <Camera ref={camera} initialViewState={initialView} minZoom={MIN_ZOOM} maxZoom={MAX_ZOOM} />
      <GeoJSONSource id="settled" data={settled}>
        <Layer id="settled-fill" type="fill" paint={paintFill} beforeId={ABOVE_PAINT} />
        <Layer id="settled-edge" type="line" paint={paintEdge} beforeId={ABOVE_PAINT} />
        <Layer id="settled-veil" type="fill" paint={paintVeil} />
      </GeoJSONSource>
      <GeoJSONSource id="live" data={live}>
        <Layer id="live-fill" type="fill" paint={paintFill} beforeId={ABOVE_PAINT} />
        <Layer id="live-edge" type="line" paint={paintEdge} beforeId={ABOVE_PAINT} />
        <Layer id="live-veil" type="fill" paint={paintVeil} />
      </GeoJSONSource>
      <GeoJSONSource id="route" data={trail}>
        <Layer id="route-line" type="line" layout={{ 'line-cap': 'round', 'line-join': 'round' }} paint={routeLine} />
      </GeoJSONSource>
      <Images images={gemIcons} />
      <GeoJSONSource id="gems" data={gems}>
        <Layer id="gems-icon" type="symbol" layout={gemLayout} />
      </GeoJSONSource>
    </Map>
  );
}
