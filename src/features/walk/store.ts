import type { Find } from '@/features/places/places';
import type { Square } from './paint';
import type { RawPoint } from './trace';

export type WalkRow = {
  id: string;
  startedAt: number;
  /** Null while recording, or when the walk was cut off. */
  endedAt: number | null;
  /** False until every saved reading is reflected in the painted squares. */
  painted: boolean;
  metres: number;
  /** New ground only. */
  areaM2: number;
};

/** One player's walks and painted ground. Calls finish before they return, so nothing is "about to be" saved. */
export interface WalkStore {
  createWalk(id: string, startedAt: number): void;
  updateWalk(id: string, change: Partial<Pick<WalkRow, 'endedAt' | 'painted'>>): void;
  deleteWalk(id: string): void;
  unfinishedWalks(): WalkRow[];
  addPoints(walkId: string, points: RawPoint[]): void;
  /** In the order they were measured, which can differ from the order they arrived. */
  points(walkId: string): RawPoint[];
  square(key: string): Square | null;
  squaresIn(x0: number, x1: number, y0: number, y1: number): Square[];
  /** Squares and walk totals change together or not at all. */
  saveProgress(walkId: string, totals: { metres: number; areaM2: number }, squares: Square[]): void;
  totalAreaM2(): number;
  /** Every walk, repeated streets included. */
  totalMetres(): number;
  /** Distance of walks started since a moment, leaving out the one being recorded. */
  metresSince(t: number, except?: string): number;
  /** Places collected, newest first. */
  finds(): Find[];
  /** Changes nothing for a place that was already collected. */
  addFind(find: Find): void;
}

/** Guests, and the browser preview. Gone when the app closes, by design. */
export class MemoryStore implements WalkStore {
  private walks = new Map<string, WalkRow>();
  private readings = new Map<string, Map<number, RawPoint>>();
  private squares = new Map<string, Square>();
  private collected = new Map<string, Find>();

  createWalk(id: string, startedAt: number) {
    this.walks.set(id, { id, startedAt, endedAt: null, painted: false, metres: 0, areaM2: 0 });
    this.readings.set(id, new Map());
  }
  updateWalk(id: string, change: Partial<WalkRow>) {
    const walk = this.walks.get(id);
    if (walk) this.walks.set(id, { ...walk, ...change });
  }
  deleteWalk(id: string) {
    this.walks.delete(id);
    this.readings.delete(id);
  }
  unfinishedWalks() {
    return [...this.walks.values()].filter((w) => !w.painted);
  }
  addPoints(walkId: string, points: RawPoint[]) {
    const saved = this.readings.get(walkId);
    for (const p of points) if (saved && !saved.has(p.t)) saved.set(p.t, p);
  }
  points(walkId: string) {
    return [...(this.readings.get(walkId)?.values() ?? [])].sort((a, b) => a.t - b.t);
  }
  square(key: string) {
    return this.squares.get(key) ?? null;
  }
  squaresIn(x0: number, x1: number, y0: number, y1: number) {
    return [...this.squares.values()].filter(({ key }) => {
      const [x, y] = key.split('/').map(Number);
      return x >= x0 && x <= x1 && y >= y0 && y <= y1;
    });
  }
  saveProgress(walkId: string, totals: { metres: number; areaM2: number }, squares: Square[]) {
    for (const s of squares) this.squares.set(s.key, s);
    this.updateWalk(walkId, totals);
  }
  totalAreaM2() {
    let sum = 0;
    for (const s of this.squares.values()) sum += s.areaM2;
    return sum;
  }
  totalMetres() {
    let sum = 0;
    for (const w of this.walks.values()) sum += w.metres;
    return sum;
  }
  metresSince(t: number, except = '') {
    let sum = 0;
    for (const w of this.walks.values()) if (w.startedAt >= t && w.id !== except) sum += w.metres;
    return sum;
  }
  finds() {
    return [...this.collected.values()].sort((a, b) => b.foundAt - a.foundAt);
  }
  addFind(find: Find) {
    if (!this.collected.has(find.id)) this.collected.set(find.id, find);
  }
}
