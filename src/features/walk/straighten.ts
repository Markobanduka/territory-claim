import { metresBetween, type LngLat } from '@/features/map/followCamera';
import type { Stroke } from './trace';

const REACH_M = 30; // how far each way a corner looks to find the straight line it belongs to
const LEAST_REACH_M = 8;
const WOBBLE_M = 4; // sideways drift that still counts as walking straight
const DIRECT = 0.8; // a stretch this much shorter than the path walked is a turn, not a wobble

type Corner = { at: LngLat; walked: number };

/**
 * GPS drifts a few metres from side to side, which makes a straight street look wavy. This moves
 * each corner of the trail onto the straight line through its neighbours, looking far along
 * straight stretches and only a little way around real turns, so turns keep their shape.
 *
 * A corner is final once the player is REACH_M past it. Until then `tail` has the best guess.
 */
export class Straightener {
  private corners: Corner[] = [];
  private next = 0; // first corner that isn't final
  private last: LngLat | null = null; // where the final trail has got to

  /** Takes the next raw stroke and returns the strokes that became final. */
  add(stroke: Stroke): Stroke[] {
    // A stroke that doesn't carry on from the last one, as after a car ride, starts a new trail.
    const joined = stroke.from !== null && stroke.from === this.corners.at(-1)?.at;
    const done = joined ? [] : this.flush();
    if (stroke.from && !joined) this.corners.push({ at: stroke.from, walked: 0 });
    const before = this.corners.at(-1);
    this.corners.push({ at: stroke.to, walked: before ? before.walked + stroke.metres : 0 });
    const reached = this.corners[this.corners.length - 1].walked - REACH_M;
    while (this.corners[this.next].walked <= reached) done.push(this.settle());
    // Keep only what later corners can still look back at.
    const useful = this.corners.findIndex((c) => c.walked >= this.corners[this.next].walked - REACH_M);
    this.corners.splice(0, useful);
    this.next -= useful;
    return done;
  }

  /** The trail stops here, so everything left is final. */
  flush(): Stroke[] {
    const done: Stroke[] = [];
    while (this.next < this.corners.length) done.push(this.settle());
    this.corners = [];
    this.next = 0;
    this.last = null;
    return done;
  }

  /** The stretch still being worked out, from the end of the final trail to the player. */
  tail(): LngLat[] {
    const open = this.corners.slice(this.next).map((_, i) => this.straightened(this.next + i));
    return this.last && open.length ? [this.last, ...open] : open;
  }

  private settle(): Stroke {
    const from = this.last;
    const to = (this.last = this.straightened(this.next++));
    return { from, to, metres: from ? metresBetween(from, to) : 0 };
  }

  private straightened(i: number): LngLat {
    const { corners } = this;
    const { at: here, walked } = corners[i];
    // The same distance both ways, or the result would be pulled towards the longer side.
    const room = Math.min(walked - corners[0].walked, corners[corners.length - 1].walked - walked);
    for (let reach = Math.min(REACH_M, room); ; reach *= 0.75) {
      let [a, b] = [i, i];
      while (a > 0 && walked - corners[a - 1].walked <= reach) a--;
      while (b < corners.length - 1 && corners[b + 1].walked - walked <= reach) b++;
      if (a === i && b === i) return here;
      const near = corners.slice(a, b + 1);
      const shorter = reach <= LEAST_REACH_M;
      if (!shorter && metresBetween(near[0].at, near[near.length - 1].at) < DIRECT * (near[near.length - 1].walked - near[0].walked)) continue;

      let [sum, lng, lat] = [0, 0, 0];
      for (const c of near) {
        const weight = 1 - ((c.walked - walked) / (reach + 1)) ** 2;
        sum += weight;
        lng += weight * c.at[0];
        lat += weight * c.at[1];
      }
      const middle: LngLat = [lng / sum, lat / sum];
      if (shorter || widest(near, middle) <= WOBBLE_M) return middle;
    }
  }
}

/** How far the farthest corner lies from the best straight line through `middle`, in metres. */
function widest(corners: Corner[], middle: LngLat) {
  const perLat = 111_319.49;
  const perLng = perLat * Math.cos((middle[1] * Math.PI) / 180);
  const points = corners.map(({ at }) => [(at[0] - middle[0]) * perLng, (at[1] - middle[1]) * perLat]);
  let [xx, yy, xy] = [0, 0, 0];
  for (const [x, y] of points) {
    xx += x * x;
    yy += y * y;
    xy += x * y;
  }
  const angle = Math.atan2(2 * xy, xx - yy) / 2;
  return Math.max(...points.map(([x, y]) => Math.abs(y * Math.cos(angle) - x * Math.sin(angle))));
}
