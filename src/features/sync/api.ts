import type { Kind } from '@/features/places/places';
import { packPaths, squareKey, unpackPaths } from '@/features/walk/paint';
import type { Api } from './syncPlayer';

const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
const key = process.env.EXPO_PUBLIC_SUPABASE_KEY;
export const syncConfigured = Boolean(url && key);

const TIMEOUT_MS = 30_000;
const PAGE = 100;

type WalkJson = { id: string; started_at: number; ended_at: number; metres: number; area_m2: number; version: number };
type FindJson = { id: string; name: string; kind: Kind; gems: number; lng: number; lat: number; found_at: number; about: string | null; page: number | null; version: number };
type SquareJson = { x: number; y: number; paths: string; area_m2: number; version: number };

/** Talks to our Supabase tables as the signed-in Clerk player. */
export function createApi(getToken: () => Promise<string | null>): Api {
  async function call<T>(path: string, body?: object): Promise<T> {
    const token = await getToken();
    if (!token) throw new Error('No sign-in token');
    const abort = new AbortController();
    const timer = setTimeout(() => abort.abort(), TIMEOUT_MS);
    try {
      const response = await fetch(`${url}/rest/v1/${path}`, {
        method: body ? 'POST' : 'GET',
        headers: { apikey: key!, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: body && JSON.stringify(body),
        signal: abort.signal,
      });
      if (!response.ok) throw new Error(`Sync failed (${response.status}): ${(await response.text()).slice(0, 300)}`);
      return (await response.json()) as T;
    } finally {
      clearTimeout(timer);
    }
  }
  const after = async <J extends { version: number }>(table: string, columns: string, player: string, version: number) => {
    const rows = await call<J[]>(
      `${table}?select=${columns},version&user_id=eq.${encodeURIComponent(player)}&version=gt.${version}&order=version&limit=${PAGE}`);
    return rows.length ? { rows, upTo: rows[rows.length - 1].version } : null;
  };

  return {
    saveWalk: (player, w, points) =>
      call<number>('rpc/save_walk', {
        p_player: player, p_id: w.id, p_started_at: w.startedAt, p_ended_at: w.endedAt, p_metres: w.metres, p_area_m2: w.areaM2,
        p_readings: points.map((p) => [p.t, p.lng, p.lat, p.accuracy]),
      }),
    async saveSquares(player, squares) {
      const saved = await call<[number, number, number][]>('rpc/save_squares', {
        p_player: player,
        p_squares: squares.map((s) => {
          const [x, y] = s.key.split('/').map(Number);
          return { x, y, paths: packPaths(s.paths), area_m2: s.areaM2, base: s.version };
        }),
      });
      return saved.map(([x, y, version]) => ({ key: squareKey(x, y), version }));
    },
    async walksAfter(player, version) {
      const page = await after<WalkJson>('walks', 'id,started_at,ended_at,metres,area_m2', player, version);
      return page && {
        upTo: page.upTo,
        items: page.rows.map((r) => ({ id: r.id, startedAt: r.started_at, endedAt: r.ended_at, metres: r.metres, areaM2: r.area_m2 })),
      };
    },
    async squaresAfter(player, version) {
      const page = await after<SquareJson>('painted_squares', 'x,y,paths,area_m2', player, version);
      return page && {
        upTo: page.upTo,
        items: page.rows.map((r) => ({ key: squareKey(r.x, r.y), paths: unpackPaths(r.paths), areaM2: r.area_m2, version: r.version })),
      };
    },
    saveFinds: (player, finds) =>
      call<number>('rpc/save_finds', {
        p_player: player,
        p_finds: finds.map(({ at: [lng, lat], foundAt, ...f }) => ({ ...f, lng, lat, found_at: foundAt })),
      }),
    async findsAfter(player, version) {
      const page = await after<FindJson>('finds', 'id,name,kind,gems,lng,lat,found_at,about,page', player, version);
      return page && {
        upTo: page.upTo,
        items: page.rows.map(({ lng, lat, found_at, version: _, ...f }) => ({ ...f, at: [lng, lat], foundAt: found_at })),
      };
    },
  };
}
