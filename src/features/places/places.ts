import { metresBetween, type LngLat } from '@/features/map/followCamera';

/** What a place is worth, and how close the player has to come. Big buildings are measured from their middle. */
const KINDS = {
  museum: { label: 'Museum', gems: 20, reachM: 50 },
  castle: { label: 'Castle or palace', gems: 20, reachM: 80 },
  zoo: { label: 'Zoo', gems: 20, reachM: 80 },
  library: { label: 'Library', gems: 10, reachM: 50 },
  theatre: { label: 'Theatre', gems: 10, reachM: 50 },
  arts: { label: 'Arts centre', gems: 10, reachM: 50 },
  worship: { label: 'Place of worship', gems: 10, reachM: 50 },
  townhall: { label: 'Town hall', gems: 10, reachM: 50 },
  stadium: { label: 'Stadium', gems: 10, reachM: 80 },
  monument: { label: 'Monument', gems: 10, reachM: 30 },
  landmark: { label: 'Landmark', gems: 10, reachM: 40 },
  ruins: { label: 'Ruins', gems: 10, reachM: 40 },
  park: { label: 'Park', gems: 10, reachM: 30 }, // from its edge, or 80 m from the middle when the edge is unknown
  artwork: { label: 'Statue or artwork', gems: 5, reachM: 30 },
  viewpoint: { label: 'Viewpoint', gems: 5, reachM: 30 },
} as const;
const PARK_WITHOUT_EDGE_M = 80;

export type Kind = keyof typeof KINDS;
export type Place = { id: string; name: string; kind: Kind; at: LngLat; /** A park's edge. */ edge?: LngLat[]; about?: string; /** The Wikipedia article it came from. */ page?: number };
/** A place the player has collected. Each pays once, for good. */
export type Find = { id: string; name: string; kind: Kind; gems: number; at: LngLat; foundAt: number; about: string | null; page: number | null };

/** Falls back for kinds a newer version of the app may have saved. */
export const kindInfo = (kind: Kind) => KINDS[kind] ?? KINDS.landmark;

const FROM_MAP: Record<string, Kind> = {
  'museum/museum': 'museum', 'castle/castle': 'castle', 'castle/ruins': 'ruins', 'zoo/zoo': 'zoo', 'library/library': 'library',
  'theatre/theatre': 'theatre', 'art_gallery/arts_centre': 'arts', 'town_hall/townhall': 'townhall', 'stadium/stadium': 'stadium',
  'monument/monument': 'monument', 'attraction/attraction': 'landmark', 'attraction/viewpoint': 'viewpoint',
  'art_gallery/artwork': 'artwork', 'park/park': 'park',
};
/** Shops, parking and private galleries share the map's classes with real landmarks, so only exact matches count. */
export const kindFromMap = (cls: unknown, subclass: unknown): Kind | null =>
  cls === 'place_of_worship' ? 'worship' : FROM_MAP[`${cls}/${subclass}`] ?? null;

export const reachOf = (p: Place) => (p.kind === 'park' && !p.edge ? PARK_WITHOUT_EDGE_M : kindInfo(p.kind).reachM);

/** Metres from the player to a place. Anywhere inside a park is 0. */
export function distanceTo(place: Place, spot: LngLat): number {
  const middle = metresBetween(place.at, spot);
  if (!place.edge) return middle;
  if (inside(spot, place.edge)) return 0;
  const perLat = 111_319.49;
  const perLng = perLat * Math.cos((spot[1] * Math.PI) / 180);
  const corners = place.edge.map(([lng, lat]) => [(lng - spot[0]) * perLng, (lat - spot[1]) * perLat]);
  let nearest = middle;
  for (let i = 0; i < corners.length; i++) {
    const [ax, ay] = corners[i];
    const [bx, by] = corners[(i + 1) % corners.length];
    const length = (bx - ax) ** 2 + (by - ay) ** 2;
    const along = length ? Math.min(1, Math.max(0, -(ax * (bx - ax) + ay * (by - ay)) / length)) : 0;
    nearest = Math.min(nearest, Math.hypot(ax + along * (bx - ax), ay + along * (by - ay)));
  }
  return nearest;
}

export function inside([x, y]: LngLat, ring: LngLat[]) {
  let within = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) within = !within;
  }
  return within;
}

export const inReach = (place: Place, spot: LngLat) => distanceTo(place, spot) <= reachOf(place);

const STEP_M = 15;
const LOOK_AGAIN_M = 250;

/** Points along a walk, since a straight street is saved as just its two ends. */
function* steps(line: LngLat[]) {
  if (line.length) yield line[0];
  for (let i = 1; i < line.length; i++) {
    const [a, b] = [line[i - 1], line[i]];
    const n = Math.ceil(metresBetween(a, b) / STEP_M);
    for (let k = 1; k <= n; k++) yield [a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n] as LngLat;
  }
}

/** Every place a walk came close enough to collect. `nearby` must cover well past `LOOK_AGAIN_M`. */
export function placesAlong(route: LngLat[][], nearby: (spot: LngLat) => Place[]): Place[] {
  const passed = new Map<string, Place>();
  let looked: LngLat | null = null;
  let around: Place[] = [];
  for (const line of route) {
    for (const spot of steps(line)) {
      if (!looked || metresBetween(looked, spot) > LOOK_AGAIN_M) [looked, around] = [spot, nearby(spot)];
      for (const place of around) if (!passed.has(place.id) && inReach(place, spot)) passed.set(place.id, place);
    }
  }
  return [...passed.values()];
}

export const toFind = (p: Place, foundAt: number): Find => ({
  id: p.id, name: p.name, kind: p.kind, gems: kindInfo(p.kind).gems, at: p.at, foundAt, about: p.about ?? null, page: p.page ?? null,
});

export const gemsIn = (finds: Find[]) => finds.reduce((sum, f) => sum + f.gems, 0);
/** Where the gems stand on the map. Collected ones stay, faded. */
export const gemShapes = (places: Place[], finds: Find[], pickedId: string | null = null): GeoJSON.FeatureCollection<GeoJSON.Point> => {
  const found = new Set(finds.map((f) => f.id));
  return {
    type: 'FeatureCollection',
    features: places.map((p) => ({
      type: 'Feature', properties: { id: p.id, icon: found.has(p.id) ? 'gem-found' : 'gem', picked: p.id === pickedId }, geometry: { type: 'Point', coordinates: p.at },
    })),
  };
};
