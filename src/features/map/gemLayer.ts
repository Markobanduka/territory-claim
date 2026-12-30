import type { ExpressionSpecification, SymbolLayerSpecification } from '@maplibre/maplibre-gl-style-spec';

export const gemIcons = { gem: require('../../../assets/gem.png'), 'gem-found': require('../../../assets/gem-found.png') } as const;
const PICKED: ExpressionSpecification = ['boolean', ['get', 'picked'], false];
const sized = (normal: number, picked: number): ExpressionSpecification => ['case', PICKED, picked, normal];

/** Bigger up close, and always standing upright. */
export const gemLayout: NonNullable<SymbolLayerSpecification['layout']> = {
  'icon-image': ['get', 'icon'],
  'icon-size': ['interpolate', ['linear'], ['zoom'], 14.5, sized(0.35, 0.75), 17.5, sized(0.8, 1.25), 19, sized(1.1, 1.6)],
  'symbol-sort-key': ['case', PICKED, 1, 0], // on top of its neighbours
  'icon-anchor': 'bottom',
  'icon-allow-overlap': true,
  'icon-ignore-placement': true,
};

const FINGER = 14; // points around the tap; the gem's own size comes on top
const GEM_MIDDLE = 14; // points above the spot it stands on

type Point = [x: number, y: number];
export const tapBox = (x: number, y: number): [Point, Point] => [[x - FINGER, y - FINGER], [x + FINGER, y + FINGER]];

/** The id of the tapped gem that stands closest to the finger. */
export async function closestGem(gems: GeoJSON.Feature[], x: number, y: number, project: (at: Point) => Point | Promise<Point>) {
  let best: { id: string; away: number } | null = null;
  for (const { geometry, properties } of gems) {
    if (geometry.type !== 'Point') continue;
    const [px, py] = await project([geometry.coordinates[0], geometry.coordinates[1]]);
    const away = Math.hypot(px - x, py - GEM_MIDDLE - y);
    if (away < (best?.away ?? Infinity)) best = { id: String(properties?.id), away };
  }
  return best?.id ?? null;
}
