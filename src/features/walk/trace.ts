import { metresBetween, type LngLat } from '@/features/map/followCamera';

/** One GPS reading, exactly as the phone reported it. */
export type RawPoint = { t: number; lng: number; lat: number; accuracy: number };

/** Ground to paint: a stroke from `from` to `to`, or a single dab when the trail was broken. */
export type Stroke = { from: LngLat | null; to: LngLat; metres: number };

// Starting values from plan.md, to be tuned on real walks.
const WORST_ACCURACY_M = 25;
const STILL_M = 3;
const STILL_SHARE = 0.5; // of the reading's own uncertainty, so vague GPS has to move further to count
const DRIVING_MPS = 20 / 3.6;
const DRIVING_CONFIRM_MS = 15_000;
const GAP_MS = 60_000;
const SHORT_HOP_M = 30; // joined however long it took: standing still sends no readings
const WANDER_MPS = 3; // how far the player may really move per second; higher trusts GPS more

/**
 * Turns raw readings into strokes: drops weak ones, smooths the rest, ignores drift while standing
 * still, and leaves out driving. The same readings always give the same strokes, so a walk can be
 * replayed after a crash.
 */
export class WalkTrace {
  driving = false;
  private lastT = -Infinity;
  private spot: LngLat | null = null;
  private variance = 0;
  private anchor: LngLat | null = null;
  private anchorT = 0;
  private fastSince: number | null = null;
  private slowSince: number | null = null;

  add(p: RawPoint): Stroke | null {
    if (p.accuracy > WORST_ACCURACY_M || p.t <= this.lastT) return null;
    const spot = this.smooth(p);
    this.lastT = p.t;

    if (!this.anchor) {
      this.anchor = spot;
      this.anchorT = p.t;
      return { from: null, to: spot, metres: 0 };
    }
    const metres = metresBetween(this.anchor, spot);
    const elapsed = p.t - this.anchorT;
    if (metres < Math.max(STILL_M, p.accuracy * STILL_SHARE)) {
      // Still here, so the clock for "how fast was that?" restarts. Creeping moves keep adding up.
      if (metres < STILL_M / 2) this.anchorT = p.t;
      return null;
    }

    const from = this.anchor;
    const fast = metres / Math.max(0.5, elapsed / 1000) > DRIVING_MPS;
    this.noteSpeed(fast, p.t);
    this.anchor = spot;
    this.anchorT = p.t;
    if (fast || this.driving) return null;
    const joined = elapsed <= GAP_MS || metres <= SHORT_HOP_M;
    return { from: joined ? from : null, to: spot, metres: joined ? metres : 0 };
  }

  private noteSpeed(fast: boolean, t: number) {
    if (fast) {
      this.slowSince = null;
      this.fastSince ??= this.anchorT;
      if (t - this.fastSince >= DRIVING_CONFIRM_MS) this.driving = true;
    } else {
      this.fastSince = null;
      if (!this.driving) return;
      this.slowSince ??= t;
      if (t - this.slowSince >= DRIVING_CONFIRM_MS) {
        this.driving = false;
        this.slowSince = null;
      }
    }
  }

  /** A one-dimensional Kalman filter: precise readings pull harder than vague ones. */
  private smooth(p: RawPoint): LngLat {
    const noise = Math.max(3, p.accuracy) ** 2;
    if (!this.spot) {
      this.variance = noise;
      return (this.spot = [p.lng, p.lat]);
    }
    this.variance += ((p.t - this.lastT) / 1000) * WANDER_MPS ** 2;
    const pull = this.variance / (this.variance + noise);
    this.variance *= 1 - pull;
    this.spot = [this.spot[0] + (p.lng - this.spot[0]) * pull, this.spot[1] + (p.lat - this.spot[1]) * pull];
    return this.spot;
  }
}
