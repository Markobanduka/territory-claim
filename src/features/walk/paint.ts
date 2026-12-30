import * as C from 'clipper2-ts';

import type { LngLat } from '@/features/map/followCamera';
import type { Stroke } from './trace';

/** Radius the player claims around themselves. */
export const BRUSH_RADIUS_M = 10;
export const M2_PER_POINT = 100;
export const pointsFor = (areaM2: number) => Math.floor(areaM2 / M2_PER_POINT + 1e-6);

/**
 * Painted ground is kept in map squares about 400 m wide, so adding to it only touches the square
 * underfoot. Shapes are whole centimetres from the square's south-west corner.
 */
export type Square = { key: string; paths: C.Paths64; areaM2: number };
export type SquareSource = (key: string) => Square | null;

const GRID = 2 ** 16; // web-map tiles at zoom 16
const CM_PER_DEG = 11_131_949.08;
const SIMPLIFY_CM = 2;
const RAD = Math.PI / 180;

const column = (lng: number) => ((lng + 180) / 360) * GRID;
const row = (lat: number) => ((1 - Math.asinh(Math.tan(lat * RAD)) / Math.PI) / 2) * GRID;
const latOfRow = (y: number) => Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / GRID))) / RAD;

export const squareAt = ([lng, lat]: LngLat) => ({ x: Math.floor(column(lng)), y: Math.floor(row(lat)) });
export const squareKey = (x: number, y: number) => `${x}/${y}`;

function frame(x: number, y: number) {
  const west = (x / GRID) * 360 - 180;
  const south = latOfRow(y + 1);
  const north = latOfRow(y);
  const perLng = CM_PER_DEG * Math.cos(((south + north) / 2) * RAD);
  return { west, south, perLng, width: Math.round((360 / GRID) * perLng), height: Math.round((north - south) * CM_PER_DEG) };
}

/** Adds one stroke. Returns the squares that gained ground and how much, never counting ground twice. */
export const paintStroke = ({ from, to }: Stroke, load: SquareSource) => paintLine(from ? [from, to] : [to], load);

/** The same for a whole stretch of trail at once. */
export function paintLine(ends: LngLat[], load: SquareSource): { changed: Square[]; addedM2: number } {
  const marginLat = ((BRUSH_RADIUS_M + 1) * 100) / CM_PER_DEG;
  const marginLng = marginLat / Math.cos(ends[0][1] * RAD);
  const lngs = ends.map((p) => p[0]);
  const lats = ends.map((p) => p[1]);
  const first = squareAt([Math.min(...lngs) - marginLng, Math.max(...lats) + marginLat]);
  const last = squareAt([Math.max(...lngs) + marginLng, Math.min(...lats) - marginLat]);

  const changed: Square[] = [];
  let addedM2 = 0;
  for (let x = first.x; x <= last.x; x++) {
    for (let y = first.y; y <= last.y; y++) {
      const f = frame(x, y);
      const line = ends.map(([lng, lat]) => ({
        x: Math.round((lng - f.west) * f.perLng),
        y: Math.round((lat - f.south) * CM_PER_DEG),
      }));
      const shape = C.inflatePaths([line], BRUSH_RADIUS_M * 100, C.JoinType.Round, C.EndType.Round, 2, 5);
      const part = C.rectClip({ left: 0, top: 0, right: f.width, bottom: f.height } as C.Rect64, shape);
      if (!part.length) continue;
      const key = squareKey(x, y);
      const before = load(key);
      const paths = C.simplifyPaths(C.union(before?.paths ?? [], part, C.FillRule.NonZero), SIMPLIFY_CM, true);
      const areaM2 = C.areaPaths(paths) / 10_000;
      const gain = areaM2 - (before?.areaM2 ?? 0);
      if (gain < 0.01) continue; // already covered
      changed.push({ key, paths, areaM2 });
      addedM2 += gain;
    }
  }
  return { changed, addedM2 };
}

/** Everything painted in either copy of a square. */
export function mergeSquare(a: Square, b: Square): Square {
  const paths = C.simplifyPaths(C.union(a.paths, b.paths, C.FillRule.NonZero), SIMPLIFY_CM, true);
  return { key: a.key, paths, areaM2: C.areaPaths(paths) / 10_000 };
}

type Shape = GeoJSON.Feature<GeoJSON.MultiPolygon>;
const shapes = new WeakMap<Square, Shape>(); // only the square underfoot changes between readings

/** The square's painted ground as map shapes, holes included. */
export function toFeature(square: Square): Shape {
  let shape = shapes.get(square);
  if (!shape) shapes.set(square, (shape = buildShape(square)));
  return shape;
}

function buildShape({ key, paths }: Square): Shape {
  const [x, y] = key.split('/').map(Number);
  const f = frame(x, y);
  const ring = (path: C.Path64) => {
    const out = path.map((p) => [f.west + p.x / f.perLng, f.south + p.y / CM_PER_DEG]);
    out.push(out[0]);
    return out;
  };
  const outers = paths
    .map((path) => ({ path, area: C.area(path) }))
    .filter((o) => o.area > 0)
    .sort((a, b) => a.area - b.area)
    .map((o) => ({ path: o.path, rings: [ring(o.path)] }));
  for (const hole of paths) {
    if (C.area(hole) >= 0) continue;
    // Smallest shape around it. A corner can sit exactly on an edge, so any inside corner will do.
    const owner = outers.find((o) => hole.some((p) => C.pointInPolygon(p, o.path) === C.PointInPolygonResult.IsInside));
    owner?.rings.push(ring(hole));
  }
  return { type: 'Feature', properties: {}, geometry: { type: 'MultiPolygon', coordinates: outers.map((o) => o.rings) } };
}

export const packPaths = (paths: C.Paths64) => JSON.stringify(paths.map((path) => path.flatMap((p) => [p.x, p.y])));
export const unpackPaths = (text: string): C.Paths64 =>
  (JSON.parse(text) as number[][]).map((flat) =>
    Array.from({ length: flat.length / 2 }, (_, i) => ({ x: flat[i * 2], y: flat[i * 2 + 1] })));
