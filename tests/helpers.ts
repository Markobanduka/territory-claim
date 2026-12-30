import type { LngLat } from '@/features/map/followCamera';
import { paintStroke, type Square } from '@/features/walk/paint';
import { Straightener } from '@/features/walk/straighten';
import { WalkTrace, type RawPoint } from '@/features/walk/trace';

const HOME: LngLat = [14.506, 46.0514];
const M = 111_319.49;
/** Metres east and north of a fixed spot. */
export const at = (east: number, north: number): LngLat =>
  [HOME[0] + east / (M * Math.cos((HOME[1] * Math.PI) / 180)), HOME[1] + north / M];

export type Leg = { to: [number, number]; speed: number };
/** Readings every 2 s along straight legs, in metres from HOME. */
export function walk(from: [number, number], legs: Leg[], { t0 = 1_000_000, accuracy = 5, noise = 0, seed = 7 } = {}): RawPoint[] {
  let s = seed;
  const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647 - 0.5;
  const out: RawPoint[] = [];
  let [x, y] = from;
  let t = t0;
  const push = () => {
    const [lng, lat] = at(x + rnd() * 2 * noise, y + rnd() * 2 * noise);
    out.push({ t, lng, lat, accuracy });
  };
  push();
  for (const { to, speed } of legs) {
    const length = Math.hypot(to[0] - x, to[1] - y);
    const steps = Math.max(1, Math.round(length / (speed * 2)));
    const [x0, y0] = [x, y];
    for (let i = 1; i <= steps; i++) {
      x = x0 + ((to[0] - x0) * i) / steps;
      y = y0 + ((to[1] - y0) * i) / steps;
      t += 2000;
      push();
    }
  }
  return out;
}

/** Paints readings straight onto a map held in memory and returns the new ground in m². */
export function paint(map: Map<string, Square>, points: RawPoint[]) {
  const trace = new WalkTrace();
  const line = new Straightener();
  let added = 0;
  let metres = 0;
  const strokes = points.flatMap((p) => {
    const stroke = trace.add(p);
    return stroke ? line.add(stroke) : [];
  });
  for (const stroke of [...strokes, ...line.flush()]) {
    metres += stroke.metres;
    const { changed, addedM2 } = paintStroke(stroke, (key) => map.get(key) ?? null);
    changed.forEach((sq) => map.set(sq.key, sq));
    added += addedM2;
  }
  return { added, metres, driving: trace.driving };
}
export const total = (map: Map<string, Square>) => [...map.values()].reduce((sum, s) => sum + s.areaM2, 0);
