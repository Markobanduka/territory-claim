import type { StyleSpecification } from '@maplibre/maplibre-gl-style-spec';

import { colors, type Palette } from '@/theme';

type Layer = StyleSpecification['layers'][number];
type Width = Extract<Layer, { type: 'line' }>['paint'];

/**
 * A line width in real metres. Doubling per zoom level keeps streets true to scale, which matters
 * because the player judges a 20 m brush against them. Exact at 45° latitude, close elsewhere.
 */
const metres = (m: number): NonNullable<Width>['line-width'] => {
  const at = (zoom: number) => m / ((40_075_016.7 * Math.SQRT1_2) / (512 * 2 ** zoom));
  return ['interpolate', ['exponential', 2], ['zoom'], 13, Math.max(0.5, at(13)), 20, at(20)];
};

const FOOTPATHS = ['path', 'pedestrian', 'track'];
const STREETS: { classes: string[]; width: number }[] = [
  { classes: ['service'], width: 5 },
  { classes: ['minor', 'busway'], width: 8 },
  { classes: ['tertiary'], width: 10 },
  { classes: ['secondary'], width: 12 },
  { classes: ['primary', 'trunk'], width: 15 },
  { classes: ['motorway'], width: 20 },
];

const street = (id: string, classes: string[], width: number, color: string): Layer => ({
  id,
  type: 'line',
  source: 'world',
  'source-layer': 'transportation',
  filter: ['all', ['match', ['get', 'class'], classes, true, false], ['!=', ['get', 'brunnel'], 'tunnel']],
  layout: { 'line-cap': 'round', 'line-join': 'round' },
  paint: { 'line-color': color, 'line-width': metres(width) },
});

const area = (id: string, sourceLayer: string, color: string, classes?: string[]): Layer => ({
  id,
  type: 'fill',
  source: 'world',
  'source-layer': sourceLayer,
  ...(classes && { filter: ['match', ['get', 'class'], classes, true, false] }),
  paint: { 'fill-color': color },
});

export const TILE_INDEX = 'https://tiles.openfreemap.org/planet';
/** Paint goes in just below this layer. */
export const ABOVE_PAINT = 'over-footpath';

const over = (id: string, classes: string[], width: number) => {
  const layer = street(`over-${id}`, classes, width, colors.white);
  return { ...layer, paint: { ...layer.paint, 'line-opacity': 0.16 } } as Layer;
};

/** `tiles` pins the map to one published version, so a saved area keeps matching. Null means the latest. */
export const worldSource = (tiles: string | null): StyleSpecification['sources'][string] =>
  tiles ? { type: 'vector', tiles: [tiles], minzoom: 0, maxzoom: 14 } : { type: 'vector', url: TILE_INDEX };

/** The unclaimed paper city: no labels, low buildings, so the player's paint is the only strong colour. */
export const buildMapStyle = (tiles: string | null, c: Palette): StyleSpecification => ({
  version: 8,
  sources: { world: worldSource(tiles) },
  light: { anchor: 'viewport', position: [1.3, 215, 35], color: c.light, intensity: 0.28 },
  layers: [
    { id: 'ground', type: 'background', paint: { 'background-color': c.block } },
    area('grass', 'landcover', c.park, ['grass']),
    area('park', 'park', c.park),
    area('pitch', 'landuse', c.park, ['pitch', 'cemetery', 'playground', 'zoo']),
    area('wood', 'landcover', c.wood, ['wood']),
    area('water', 'water', c.water),
    {
      id: 'stream',
      type: 'line',
      source: 'world',
      'source-layer': 'waterway',
      filter: ['!=', ['get', 'brunnel'], 'tunnel'],
      paint: { 'line-color': c.water, 'line-width': metres(4) },
    },
    {
      id: 'square',
      type: 'fill',
      source: 'world',
      'source-layer': 'transportation',
      filter: ['match', ['geometry-type'], ['Polygon', 'MultiPolygon'], true, false],
      paint: { 'fill-color': c.street },
    },
    street('rail', ['rail', 'transit'], 2, c.rail),
    // No kerbs on footpaths: cities map pavements separately, and outlining them clutters every road.
    street('footpath', FOOTPATHS, 2.4, c.street),
    { ...street('pedestrian', FOOTPATHS, 7, c.street), filter: ['==', ['get', 'subclass'], 'pedestrian'] } as Layer,
    // Every kerb below every road, so junctions join up without lines across them.
    ...STREETS.map((s) => street(`kerb-${s.classes[0]}`, s.classes, s.width + 1.6, c.kerb)),
    ...STREETS.map((s) => street(`road-${s.classes[0]}`, s.classes, s.width, c.street)),
    // Barely visible on bare ground, but they keep streets readable once painted.
    over('footpath', FOOTPATHS, 2.4),
    ...STREETS.map((s) => over(s.classes[0], s.classes, s.width)),
    {
      id: 'buildings',
      type: 'fill-extrusion',
      source: 'world',
      'source-layer': 'building',
      minzoom: 15.5,
      filter: ['!', ['has', 'hide_3d']],
      paint: {
        'fill-extrusion-color': c.roof,
        // Squashed so tall blocks never hide the street the player is standing in.
        'fill-extrusion-height': ['min', 14, ['+', 2, ['*', 0.4, ['coalesce', ['get', 'render_height'], 5]]]],
        'fill-extrusion-base': 0,
        'fill-extrusion-opacity': 0.92,
        'fill-extrusion-vertical-gradient': true,
      },
    },
  ],
});
