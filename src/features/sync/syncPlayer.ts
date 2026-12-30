import type { Find } from '@/features/places/places';
import type { Square } from '@/features/walk/paint';
import type { WalkRow } from '@/features/walk/store';
import type { RawPoint } from '@/features/walk/trace';

/** A painted square with the online version it was last matched to. 0 means never online. */
export type VersionedSquare = Square & { version: number };
export type FinishedWalk = Pick<WalkRow, 'id' | 'startedAt' | 'metres' | 'areaM2'> & { endedAt: number };
export type Page<T> = { items: T[]; upTo: number };

export type Seen = 'walks' | 'squares' | 'finds';

/** The phone's side: what still has to go online, and what came back. */
export interface SyncStore {
  walksToUpload(): FinishedWalk[];
  points(walkId: string): RawPoint[];
  /** The walk is safely online, so its GPS readings leave the phone. */
  walkUploaded(walkId: string): void;
  squaresToUpload(limit: number): VersionedSquare[];
  /** Leaves a square waiting if more was painted while it was being sent. */
  squareUploaded(sent: Square, version: number): void;
  seen(kind: Seen): number;
  addWalks(page: Page<FinishedWalk>): void;
  mergeSquares(page: Page<VersionedSquare>): void;
  findsToUpload(limit: number): Find[];
  findsUploaded(sent: Find[]): void;
  addFinds(page: Page<Find>): void;
  /** Hands freed space back to the phone. */
  compact(): void;
}

/** The online side. Every call names the player, and the server refuses if someone else is signed in. */
export interface Api {
  /** Returns how many readings are stored online for this walk. */
  saveWalk(player: string, walk: FinishedWalk, points: RawPoint[]): Promise<number>;
  /** Returns the ones it accepted. Others were changed by another phone and need merging first. */
  saveSquares(player: string, squares: VersionedSquare[]): Promise<{ key: string; version: number }[]>;
  /** The next batch after a version, or null when there is nothing newer. */
  walksAfter(player: string, version: number): Promise<Page<FinishedWalk> | null>;
  squaresAfter(player: string, version: number): Promise<Page<VersionedSquare> | null>;
  /** Returns how many of these are stored online. */
  saveFinds(player: string, finds: Find[]): Promise<number>;
  findsAfter(player: string, version: number): Promise<Page<Find> | null>;
}

const BATCH = 25;
const ROUNDS = 5; // only another phone uploading at the same moment needs more than one

export type SyncResult = { done: boolean; merged: boolean };

/**
 * Sends finished walks and painted ground online and brings back what other phones added. Every
 * step can stop halfway and be repeated. Nothing leaves the phone until it is confirmed online.
 *
 * `free` says whether nobody is painting: a walk in progress holds its squares in memory, so
 * merging under it would lose ground.
 */
export async function syncPlayer(player: string, store: SyncStore, api: Api, free: () => boolean): Promise<SyncResult> {
  let merged = false;
  let uploaded = false;

  for (const walk of store.walksToUpload()) {
    const points = store.points(walk.id);
    const stored = await api.saveWalk(player, walk, points);
    if (stored !== points.length) throw new Error(`Walk stored ${stored} of ${points.length} readings`);
    store.walkUploaded(walk.id);
    uploaded = true;
  }

  for (let round = 0; round < ROUNDS; round++) {
    for (let page; (page = await api.walksAfter(player, store.seen('walks'))); merged = true) {
      if (!free()) return { done: false, merged };
      store.addWalks(page);
    }
    for (let page; (page = await api.squaresAfter(player, store.seen('squares'))); merged = true) {
      if (!free()) return { done: false, merged };
      store.mergeSquares(page);
    }

    let refused = false;
    for (let batch; !refused && (batch = store.squaresToUpload(BATCH)).length; ) {
      const saved = new Map((await api.saveSquares(player, batch)).map((s) => [s.key, s.version]));
      for (const square of batch) {
        const version = saved.get(square.key);
        if (version === undefined) refused = true;
        else store.squareUploaded(square, version);
      }
    }
    if (!refused) {
      if (uploaded && free()) store.compact();
      if (await syncFinds(player, store, api)) merged = true;
      return { done: true, merged };
    }
  }
  return { done: false, merged };
}

/** Collected places. Last, so trouble here never holds up walks and painted ground. */
async function syncFinds(player: string, store: SyncStore, api: Api) {
  for (let batch; (batch = store.findsToUpload(BATCH)).length; store.findsUploaded(batch)) {
    const stored = await api.saveFinds(player, batch);
    if (stored !== batch.length) throw new Error(`Stored ${stored} of ${batch.length} places`);
  }
  let merged = false;
  for (let page; (page = await api.findsAfter(player, store.seen('finds'))); merged = true) store.addFinds(page);
  return merged;
}
