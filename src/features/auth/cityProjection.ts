/**
 * A small pinhole camera over a street grid. Ground units are metres, so the painted
 * trail here is the real mechanic: 10 m circles swept along a walked path.
 */
type Ground = { x: number; z: number };

export type Building = { key: string; walls: { d: string; dark: boolean }[]; roof: string };
export type City = {
  horizon: number;
  foxY: number;
  blocks: string;
  trail: string;
  ring: { rx: number; ry: number };
  buildings: Building[];
};

const BLOCK_U = 64;
const BLOCK_V = 46;
const STREET = 16;
const ANGLE = 0.42;
const NEAR = 60; // ground distance at the bottom edge of the scene
const CLIP = 34;
const FAR = 1100;
const FOX_Z = 67;
const BRUSH_RADIUS = 10;

// Street corners, as [column, row]. Starts behind the viewer, passes under the fox.
const WALK: [number, number][] = [
  [0, -1], [0, 1], [-1, 1], [-1, 5], [-2, 5], [-2, 9], [-3, 9], [-3, 13],
];
// An earlier walk, kept clear of the space behind the fox's blue tail.
const SIDE_WALK: [number, number][] = [[3, 5], [0, 5], [0, 12]];

const cos = Math.cos(ANGLE);
const sin = Math.sin(ANGLE);

const toGround = (u: number, v: number): Ground => ({
  x: u * cos + v * sin,
  z: FOX_Z - u * sin + v * cos,
});

/** Stable pseudo-random value in 0..1, so the city never reshuffles between renders. */
const noise = (i: number, j: number) => {
  const n = Math.sin(i * 127.1 + j * 311.7) * 43758.5453;
  return n - Math.floor(n);
};

function clipNear(poly: Ground[]): Ground[] {
  const out: Ground[] = [];
  poly.forEach((a, i) => {
    const b = poly[(i + 1) % poly.length];
    if (a.z >= CLIP) out.push(a);
    if (a.z >= CLIP !== b.z >= CLIP) {
      const t = (CLIP - a.z) / (b.z - a.z);
      out.push({ x: a.x + (b.x - a.x) * t, z: CLIP });
    }
  });
  return out;
}

/** Consistent winding lets overlapping shapes union under the nonzero fill rule. */
function sameWinding(poly: Ground[]): Ground[] {
  const area = poly.reduce((sum, a, i) => {
    const b = poly[(i + 1) % poly.length];
    return sum + a.x * b.z - b.x * a.z;
  }, 0);
  return area < 0 ? [...poly].reverse() : poly;
}

export function buildCity(width: number, height: number): City {
  const horizon = height * 0.3;
  const focal = Math.max(width, 340);
  const drop = (height - horizon) * NEAR; // focal * camera height
  const cameraHeight = drop / focal;

  const point = (g: Ground, h = 0) =>
    `${(width / 2 + (focal * g.x) / g.z).toFixed(1)} ${(horizon + (focal * (cameraHeight - h)) / g.z).toFixed(1)}`;
  const path = (poly: Ground[], h = 0) =>
    poly.length < 3 ? '' : `M${poly.map((g) => point(g, h)).join('L')}Z`;
  const ground = (poly: Ground[]) => path(clipNear(sameWinding(poly)));
  const quad = (u0: number, v0: number, u1: number, v1: number) => [
    toGround(u0, v0), toGround(u1, v0), toGround(u1, v1), toGround(u0, v1),
  ];

  let blocks = '';
  const buildings: (Building & { z: number })[] = [];

  for (let i = -14; i < 14; i++) {
    for (let j = -8; j < 22; j++) {
      const u = i * (BLOCK_U + STREET) + STREET / 2;
      const v = j * (BLOCK_V + STREET) + STREET / 2;
      const middle = toGround(u + BLOCK_U / 2, v + BLOCK_V / 2);
      const reach = (middle.z * width) / focal / 2 + 70;
      if (middle.z < 0 || middle.z > FAR || Math.abs(middle.x) > reach) continue;
      blocks += ground(quad(u, v, u + BLOCK_U, v + BLOCK_V));

      // Keep the foreground open around the fox; leave some blocks as squares.
      if (middle.z < 105 || middle.z > 760) continue;
      const lots = noise(i, j) > 0.45 ? 2 : 1;
      for (let lot = 0; lot < lots; lot++) {
        const seed = noise(i * 3 + lot, j * 5 + 1);
        if (seed < 0.16) continue;
        const lotWidth = (BLOCK_U - 12) / lots;
        const u0 = u + 6 + lot * lotWidth;
        const depth = (BLOCK_V - 12) * (0.62 + seed * 0.38);
        const base = quad(u0, v + 6, u0 + lotWidth - (lots > 1 ? 4 : 0), v + 6 + depth);
        if (base.some((g) => g.z < CLIP)) continue;
        const tall = 4 + seed * (middle.z > 260 ? 22 : 9);
        const centre = {
          x: base.reduce((s, g) => s + g.x, 0) / 4,
          z: base.reduce((s, g) => s + g.z, 0) / 4,
        };
        const walls = base.flatMap((a, k) => {
          const b = base[(k + 1) % 4];
          const mid = { x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 };
          const facesCamera =
            (mid.x - centre.x) * -mid.x + (mid.z - centre.z) * -mid.z > 0;
          if (!facesCamera) return [];
          return [{ d: `M${point(a)}L${point(b)}L${point(b, tall)}L${point(a, tall)}Z`, dark: k % 2 === 1 }];
        });
        buildings.push({ key: `${i}.${j}.${lot}`, z: centre.z, walls, roof: path(base, tall) });
      }
    }
  }
  buildings.sort((a, b) => b.z - a.z);

  const sweep = (corners: [number, number][]) => {
    const pts = corners.map(([c, r]) => ({ u: c * (BLOCK_U + STREET), v: r * (BLOCK_V + STREET) }));
    return pts
      .map((p, i) => {
        const circle = Array.from({ length: 28 }, (_, k) => {
          const a = (k / 28) * Math.PI * 2;
          return toGround(p.u + Math.cos(a) * BRUSH_RADIUS, p.v + Math.sin(a) * BRUSH_RADIUS);
        });
        const next = pts[i + 1];
        if (!next) return ground(circle);
        const alongU = next.v === p.v;
        const du = alongU ? 0 : BRUSH_RADIUS;
        const dv = alongU ? BRUSH_RADIUS : 0;
        const band = quad(
          Math.min(p.u, next.u) - du, Math.min(p.v, next.v) - dv,
          Math.max(p.u, next.u) + du, Math.max(p.v, next.v) + dv,
        );
        return ground(circle) + ground(band);
      })
      .join('');
  };

  const foxY = horizon + drop / FOX_Z;
  return {
    horizon,
    foxY,
    blocks,
    trail: sweep(WALK) + sweep(SIDE_WALK),
    ring: { rx: (focal * BRUSH_RADIUS) / FOX_Z, ry: (drop / FOX_Z ** 2) * BRUSH_RADIUS },
    buildings,
  };
}
