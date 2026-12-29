/**
 * The camera is always centred on the player: walking moves the city under them, dragging turns
 * the city around them, pinching moves closer or further away. Plain maths, no React or map code.
 */
export type LngLat = [longitude: number, latitude: number];
export type CameraView = { center: LngLat; zoom: number; bearing: number; pitch: number };

export const MIN_ZOOM = 14.5; // about 3 km across, to look over painted ground
export const MAX_ZOOM = 19;
const START_ZOOM = 17.8;
const FLAT_PITCH = 35; // furthest out, more of a map
const LOW_PITCH = 60; // close up, more of a street view; the native map's limit
const TELEPORT_M = 150;
const SPIN_DECAY = 5; // per second
const METRES_PER_DEGREE = 111_320;

export function metresBetween([lng1, lat1]: LngLat, [lng2, lat2]: LngLat) {
  const east = (lng2 - lng1) * METRES_PER_DEGREE * Math.cos((lat1 * Math.PI) / 180);
  return Math.hypot(east, (lat2 - lat1) * METRES_PER_DEGREE);
}

/** Ground metres covered by one screen point at the centre of the map. */
export function metresPerPoint(latitude: number, zoom: number) {
  'worklet';
  return (40_075_016.7 * Math.cos((latitude * Math.PI) / 180)) / (512 * 2 ** zoom);
}

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));
const pitchFor = (zoom: number) => FLAT_PITCH + (LOW_PITCH - FLAT_PITCH) * clamp((zoom - MIN_ZOOM) / 3, 0, 1);
/** Signed shortest turn, in degrees. */
const wrap = (deg: number) => ((((deg + 180) % 360) + 360) % 360) - 180;

export class FollowCamera {
  private from: LngLat;
  private to: LngLat;
  private progress = 1;
  private glide = 1; // seconds to reach `to`
  private zoom = START_ZOOM;
  private bearing = 0;
  private spin = 0; // degrees per second after the finger lifts
  private facingNorth = false;

  constructor(start: LngLat) {
    this.from = start;
    this.to = start;
  }

  get view(): CameraView {
    const t = this.progress;
    return {
      center: [this.from[0] + (this.to[0] - this.from[0]) * t, this.from[1] + (this.to[1] - this.from[1]) * t],
      zoom: this.zoom,
      bearing: this.bearing,
      pitch: pitchFor(this.zoom),
    };
  }

  /** Glide at a steady pace over the gap between two GPS updates, so walking looks continuous. */
  moveTo(target: LngLat, seconds: number) {
    const here = this.view.center;
    const far = metresBetween(here, target) > TELEPORT_M;
    this.from = far ? target : here;
    this.to = target;
    this.progress = far ? 1 : 0;
    this.glide = clamp(seconds, 0.3, 1.5);
  }

  hold() {
    this.spin = 0;
    this.facingNorth = false;
  }

  turnBy(degrees: number) {
    this.bearing = wrap(this.bearing + degrees);
  }

  release(degreesPerSecond: number) {
    this.spin = clamp(degreesPerSecond, -540, 540);
  }

  zoomBy(levels: number) {
    this.zoom = clamp(this.zoom + levels, MIN_ZOOM, MAX_ZOOM);
  }

  faceNorth(instant: boolean) {
    this.spin = 0;
    if (instant) this.bearing = 0;
    else this.facingNorth = true;
  }

  /** Advances by `dt` seconds. Returns false once everything has settled. */
  step(dt: number) {
    if (this.progress < 1) this.progress = Math.min(1, this.progress + dt / this.glide);
    if (this.spin) {
      this.turnBy(this.spin * dt);
      this.spin *= Math.exp(-SPIN_DECAY * dt);
      if (Math.abs(this.spin) < 2) this.spin = 0;
    }
    if (this.facingNorth) {
      this.bearing *= Math.exp(-9 * dt);
      if (Math.abs(this.bearing) < 0.1) {
        this.bearing = 0;
        this.facingNorth = false;
      }
    }
    return this.progress < 1 || this.spin !== 0 || this.facingNorth;
  }
}
