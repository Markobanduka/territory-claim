import { metresBetween, type LngLat } from '@/features/map/followCamera';
import { placesAlong, toFind, type Find, type Place } from '@/features/places/places';
import { paintLine, paintStroke, pointsFor, squareAt, toFeature, type Square } from './paint';
import type { WalkRow, WalkStore } from './store';
import { Straightener } from './straighten';
import { WalkTrace, type RawPoint, type Stroke } from './trace';

export type Painted = GeoJSON.FeatureCollection<GeoJSON.MultiPolygon>;
export type WalkStats = { startedAt: number; endedAt: number | null; metres: number; areaM2: number; points: number };
export type WalkState = {
  phase: 'idle' | 'starting' | 'recording' | 'stopping' | 'interrupted';
  walk: (WalkStats & { route: LngLat[][]; driving: boolean; lastReadingAt: number | null }) | null;
  /** Everything ever painted. */
  totalM2: number;
  /** Distance over every walk, repeated streets included. */
  totalMetres: number;
  /** Squares this walk has touched, redrawn as it grows. */
  live: Painted;
  /** Changes when the ground outside this walk should be read again. */
  version: number;
  /** With the places collected along the way. */
  summary: (WalkStats & { found: Find[] }) | null;
  /** Every place ever collected, newest first. */
  finds: Find[];
  problem: string | null;
};

const SAVE_EVERY_MS = 10_000;
const FRESH_MS = 90_000; // a walk with a reading this recent is still running
const LAST_READINGS_MS = 1200;
const VIEW_SQUARES = 10; // about 4 km each way

/** The phone, as far as recording is concerned. */
export type Phone = {
  startFeed(): Promise<void>;
  stopFeed(): Promise<void>;
  isFeedRunning(): Promise<boolean>;
  openStore(playerId: string): WalkStore;
  activeWalk: { get(): ActiveWalk | null; set(walk: ActiveWalk | null): void };
  isGuest(playerId: string): boolean;
  newId(): string;
  isVisible(): boolean;
  /** Places known to be around a spot. */
  placesNear(spot: LngLat): Place[];
};
/** Which saved walk is recording, so readings that wake a closed app still find their walk. */
export type ActiveWalk = { playerId: string; walkId: string };

const nothing: Painted = { type: 'FeatureCollection', features: [] };
const blank: WalkState = { phase: 'idle', walk: null, totalM2: 0, totalMetres: 0, live: nothing, version: 0, summary: null, finds: [], problem: null };
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** A walk being painted. Built from its saved readings, so it can always be rebuilt the same way. */
class Painter {
  trace = new WalkTrace();
  private line = new Straightener();
  metres = 0;
  route: LngLat[][] = [];
  touched = new Map<string, Square>();
  lastT: number | null = null;
  outOfOrder = false;
  private unsaved = new Set<string>();
  private savedAt = Date.now();

  constructor(private store: WalkStore, readonly row: WalkRow, public areaM2 = row.areaM2) {}

  add(points: RawPoint[]) {
    for (const p of points) {
      if (this.lastT !== null && p.t < this.lastT) this.outOfOrder = true;
      this.lastT = Math.max(this.lastT ?? 0, p.t);
      const stroke = this.trace.add(p);
      if (stroke) this.line.add(stroke).forEach((s) => this.paint(s));
    }
  }

  /** The walk is over: the last few metres won't get any straighter. */
  finish() {
    this.line.flush().forEach((s) => this.paint(s));
  }

  private load = (key: string) => this.touched.get(key) ?? this.store.square(key);

  private paint(stroke: Stroke) {
    this.metres += stroke.metres;
    if (!stroke.from || !this.route.length) this.route.push([stroke.to]);
    else this.route[this.route.length - 1].push(stroke.to);
    const { changed, addedM2 } = paintStroke(stroke, this.load);
    this.areaM2 += addedM2;
    for (const s of changed) {
      this.touched.set(s.key, s);
      this.unsaved.add(s.key);
    }
  }

  /** The walk as the player should see it: paint right up to their feet, though the end may still shift. */
  shown() {
    const tail = this.line.tail();
    if (!tail.length) return { metres: this.metres, areaM2: this.areaM2, route: this.route, squares: [...this.touched.values()] };
    const { changed, addedM2 } = paintLine(tail, this.load);
    const squares = new Map(this.touched);
    for (const s of changed) squares.set(s.key, s);
    const joined = tail.length > 1 && this.route.length > 0 && tail[0] === this.route.at(-1)!.at(-1);
    return {
      metres: this.metres + tail.slice(1).reduce((sum, p, i) => sum + metresBetween(tail[i], p), 0),
      areaM2: this.areaM2 + addedM2,
      route: joined ? [...this.route.slice(0, -1), [...this.route.at(-1)!, ...tail.slice(1)]] : [...this.route, tail],
      squares: [...squares.values()],
    };
  }

  save(force: boolean) {
    if (!force && Date.now() - this.savedAt < SAVE_EVERY_MS) return;
    const squares = [...this.unsaved].map((key) => this.touched.get(key)!);
    this.store.saveProgress(this.row.id, { metres: this.metres, areaM2: this.areaM2 }, squares);
    this.unsaved.clear();
    this.savedAt = Date.now();
  }
}

/**
 * Records walks and paints the map. Lives outside React because walks go on with the screen locked
 * and nothing mounted. Every reading is saved before anything else happens to it.
 */
export class Recorder {
  private state = blank;
  private listeners = new Set<() => void>();
  private playerId: string | null = null;
  private store: WalkStore | null = null;
  private painter: Painter | null = null;
  /** Total before this walk, so the walk's points always add up to the change in the total. */
  private baseM2 = 0;
  private baseMetres = 0;

  constructor(private phone: Phone) {}

  visibilityChanged() {
    if (this.phone.isVisible()) this.emit({});
    else if (this.state.phase === 'recording') this.painter?.save(true);
  }

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };
  getState = () => this.state;

  /** Loads a player's map, and picks up any walk that was cut off. */
  async open(playerId: string) {
    if (this.playerId === playerId) return;
    if (this.playerId) await this.close();
    this.playerId = playerId;
    const store = (this.store = this.phone.openStore(playerId));

    const active = this.phone.activeWalk.get();
    if (active && active.playerId !== playerId) {
      // Someone else's walk was left running. It stays in their file and is painted when they return.
      await this.phone.stopFeed().catch(() => {});
      const other = this.phone.openStore(active.playerId);
      other.updateWalk(active.walkId, { endedAt: other.points(active.walkId).at(-1)?.t ?? Date.now() });
      this.phone.activeWalk.set(null);
    }

    let current: WalkRow | null = null;
    for (const row of store.unfinishedWalks()) {
      if (row.id === active?.walkId && row.endedAt === null) current = row;
      else this.settle(store, row);
    }
    this.baseM2 = store.totalAreaM2();
    this.baseMetres = store.totalMetres();
    this.state = { ...blank, version: this.state.version + 1, finds: store.finds() };
    if (current) {
      this.baseM2 -= current.areaM2;
      this.baseMetres -= current.metres;
      this.painter = this.replay(store, current);
      const lastSeen = this.painter.lastT ?? current.startedAt;
      const running = Date.now() - lastSeen < FRESH_MS && (await this.phone.isFeedRunning().catch(() => false));
      if (this.playerId !== playerId) return;
      this.state.phase = running ? 'recording' : 'interrupted';
    }
    this.emit({});
  }

  /** The player is leaving. Ends their walk, and forgets a guest completely. */
  async close() {
    if (this.painter) await this.stop();
    this.playerId = null;
    this.store = null;
    this.state = { ...blank, version: this.state.version + 1 };
    this.emit({});
  }

  async start() {
    const { store, playerId } = this;
    if (!store || !playerId || this.state.phase !== 'idle') return;
    const id = this.phone.newId();
    const startedAt = Date.now();
    this.baseM2 = store.totalAreaM2();
    this.baseMetres = store.totalMetres();
    store.createWalk(id, startedAt);
    if (!this.phone.isGuest(playerId)) this.phone.activeWalk.set({ playerId, walkId: id });
    this.painter = new Painter(store, { id, startedAt, endedAt: null, painted: false, metres: 0, areaM2: 0 });
    this.emit({ phase: 'starting', summary: null, problem: null });
    try {
      await this.phone.startFeed();
      this.emit({ phase: 'recording' });
    } catch {
      this.painter = null;
      this.phone.activeWalk.set(null);
      store.deleteWalk(id);
      this.emit({ phase: 'idle', problem: 'The walk couldn’t start. Check that location is on, then try again.' });
    }
  }

  async resume() {
    if (this.state.phase !== 'interrupted') return;
    this.emit({ phase: 'starting', problem: null });
    try {
      await this.phone.startFeed();
      this.emit({ phase: 'recording' });
    } catch {
      this.emit({ phase: 'interrupted', problem: 'The walk couldn’t resume. Check that location is on, then try again.' });
    }
  }

  async stop() {
    const { store, painter } = this;
    if (!store || !painter || this.state.phase === 'stopping') return;
    const wasRecording = this.state.phase === 'recording';
    this.emit({ phase: 'stopping' });
    if (wasRecording) await wait(LAST_READINGS_MS); // Android hands readings over in small batches
    await this.phone.stopFeed().catch(() => {});

    const endedAt = wasRecording ? Date.now() : painter.lastT ?? painter.row.startedAt;
    let summary: WalkState['summary'] = null;
    if (painter.lastT === null) {
      store.deleteWalk(painter.row.id);
    } else {
      painter.finish();
      painter.save(true);
      store.updateWalk(painter.row.id, { endedAt });
      const final = this.settle(store, { ...painter.row, endedAt, areaM2: painter.areaM2 }, painter.outOfOrder ? undefined : painter);
      const found = store.finds().filter((f) => f.foundAt >= painter.row.startedAt);
      summary = { ...this.stats(final, final, endedAt), found };
    }
    this.phone.activeWalk.set(null);
    this.painter = null;
    this.state = { ...this.state, totalM2: store.totalAreaM2(), version: this.state.version + 1 };
    this.emit({ phase: 'idle', summary, finds: store.finds() });
  }

  dismissSummary() {
    this.emit({ summary: null });
  }

  /** True when this player's map is open and no walk is holding part of it in memory. */
  isFree(playerId: string) {
    return this.playerId === playerId && !this.painter;
  }

  /** Shows ground and places that arrived from another phone. */
  refresh() {
    this.emit({ version: this.state.version + 1, finds: this.store?.finds() ?? [] });
  }

  /** Takes the gems from a place the player is standing at. Only while walking, and only once. */
  collect(place: Place) {
    if (!this.store || !this.painter || this.state.phase !== 'recording' || this.painter.trace.driving) return;
    this.store.addFind(toFind(place, Date.now()));
    this.emit({ finds: this.store.finds() });
  }

  /** Distance walked today, counting each walk on the day it started. */
  metresToday() {
    const midnight = new Date().setHours(0, 0, 0, 0);
    const { painter, store } = this;
    const now = painter && painter.row.startedAt >= midnight ? this.state.walk?.metres ?? 0 : 0;
    return (store?.metresSince(midnight, painter?.row.id) ?? 0) + now;
  }

  /** Painted ground near a spot, for drawing. */
  paintedAround(spot: LngLat): Painted {
    if (!this.store) return nothing;
    const { x, y } = squareAt(spot);
    const squares = this.store.squaresIn(x - VIEW_SQUARES, x + VIEW_SQUARES, y - VIEW_SQUARES, y + VIEW_SQUARES);
    return { type: 'FeatureCollection', features: squares.map(toFeature) };
  }

  async receive(points: RawPoint[]) {
    const { painter, store } = this;
    if (painter && store) {
      store.addPoints(painter.row.id, points);
      painter.add(points);
      painter.save(false);
      if (this.phone.isVisible()) this.emit({});
      return;
    }
    // The app was started in the background: save now, paint when the player opens it.
    const active = this.phone.activeWalk.get();
    if (active) this.phone.openStore(active.playerId).addPoints(active.walkId, points);
    else await this.phone.stopFeed();
  }

  private replay(store: WalkStore, row: WalkRow) {
    const painter = new Painter(store, row);
    painter.add(store.points(row.id));
    return painter;
  }

  /** Makes a finished walk's paint final. Painting ground twice adds nothing, so redoing it is safe. */
  private settle(store: WalkStore, row: WalkRow, done?: Painter) {
    const painter = done ?? this.replay(store, row);
    painter.finish();
    painter.save(true);
    if (row.endedAt === null) store.updateWalk(row.id, { endedAt: painter.lastT ?? row.startedAt });
    // The phone is usually in a pocket, so places walked past count too.
    const when = Math.max(painter.lastT ?? 0, row.startedAt); // GPS and phone clocks can differ
    for (const place of placesAlong(painter.route, this.phone.placesNear)) store.addFind(toFind(place, when));
    store.updateWalk(row.id, { painted: true });
    return painter;
  }

  private stats({ row }: Painter, { metres, areaM2 }: { metres: number; areaM2: number }, endedAt: number | null): WalkStats {
    return { startedAt: row.startedAt, endedAt, metres, areaM2, points: pointsFor(this.baseM2 + areaM2) - pointsFor(this.baseM2) };
  }

  private emit(change: Partial<WalkState>) {
    const { painter } = this;
    const shown = painter?.shown();
    this.state = {
      ...this.state,
      ...change,
      walk: painter && shown ? {
        ...this.stats(painter, shown, null),
        route: shown.route,
        driving: painter.trace.driving,
        lastReadingAt: painter.lastT,
      } : null,
      live: shown
        ? { type: 'FeatureCollection', features: shown.squares.map(toFeature) }
        : nothing,
      totalM2: shown ? this.baseM2 + shown.areaM2 : this.store ? this.store.totalAreaM2() : 0,
      totalMetres: shown ? this.baseMetres + shown.metres : this.store ? this.store.totalMetres() : 0,
    };
    this.listeners.forEach((listener) => listener());
  }
}
