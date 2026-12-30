import type { SQLiteDatabase } from 'expo-sqlite';

import type { Find, Kind } from '@/features/places/places';
import type { FinishedWalk, Page, Seen, SyncStore, VersionedSquare } from '@/features/sync/syncPlayer';
import { mergeSquare, packPaths, unpackPaths, type Square } from './paint';
import type { WalkRow, WalkStore } from './store';
import type { RawPoint } from './trace';

type Db = Pick<SQLiteDatabase, 'execSync' | 'runSync' | 'getAllSync' | 'getFirstSync' | 'withTransactionSync'>;
type SquareRow = { x: number; y: number; paths: string; area_m2: number; version: number };
type WalkJson = { id: string; started_at: number; ended_at: number | null; metres: number; area_m2: number };

type FindRow = { id: string; name: string; kind: string; gems: number; lng: number; lat: number; found_at: number; about: string | null; page: number | null };

const toFind = (r: FindRow): Find => ({
  id: r.id, name: r.name, kind: r.kind as Kind, gems: r.gems, at: [r.lng, r.lat], foundAt: r.found_at, about: r.about, page: r.page,
});
const toSquare = (r: SquareRow): Square => ({ key: `${r.x}/${r.y}`, paths: unpackPaths(r.paths), areaM2: r.area_m2 });

/** A signed-in player's walks, in their own file on the phone. */
export class SqliteStore implements WalkStore, SyncStore {
  constructor(private db: Db) {
    // FULL: every saved reading survives the phone losing power a moment later.
    db.execSync(`
      PRAGMA journal_mode = WAL;
      PRAGMA synchronous = FULL;
      CREATE TABLE IF NOT EXISTS walks (
        id TEXT PRIMARY KEY, started_at INTEGER NOT NULL, ended_at INTEGER, painted INTEGER NOT NULL DEFAULT 0,
        metres REAL NOT NULL DEFAULT 0, area_m2 REAL NOT NULL DEFAULT 0
      );
      CREATE TABLE IF NOT EXISTS walk_points (
        walk_id TEXT NOT NULL, t INTEGER NOT NULL, lng REAL NOT NULL, lat REAL NOT NULL, accuracy REAL NOT NULL,
        PRIMARY KEY (walk_id, t)
      ) WITHOUT ROWID;
      CREATE TABLE IF NOT EXISTS painted_squares (
        x INTEGER NOT NULL, y INTEGER NOT NULL, paths TEXT NOT NULL, area_m2 REAL NOT NULL, PRIMARY KEY (x, y)
      ) WITHOUT ROWID;
    `);
    const { user_version: made } = db.getFirstSync<{ user_version: number }>('PRAGMA user_version', [])!;
    if (made < 1) this.addSyncColumns();
    if (made < 2) this.addFindsTable();
  }

  private addFindsTable() {
    this.db.withTransactionSync(() =>
      this.db.execSync(`
        CREATE TABLE finds (
          id TEXT PRIMARY KEY, name TEXT NOT NULL, kind TEXT NOT NULL, gems INTEGER NOT NULL, lng REAL NOT NULL, lat REAL NOT NULL,
          found_at INTEGER NOT NULL, about TEXT, page INTEGER, synced INTEGER NOT NULL DEFAULT 0
        );
        PRAGMA user_version = 2;
      `));
  }

  /** Walks saved before sync existed start out as not yet online. */
  private addSyncColumns() {
    this.db.withTransactionSync(() =>
      this.db.execSync(`
        ALTER TABLE walks ADD COLUMN synced INTEGER NOT NULL DEFAULT 0;
        ALTER TABLE painted_squares ADD COLUMN dirty INTEGER NOT NULL DEFAULT 1;
        ALTER TABLE painted_squares ADD COLUMN version INTEGER NOT NULL DEFAULT 0;
        CREATE TABLE sync_seen (kind TEXT PRIMARY KEY, version INTEGER NOT NULL);
        PRAGMA user_version = 1;
      `));
  }

  createWalk(id: string, startedAt: number) {
    this.db.runSync('INSERT INTO walks (id, started_at) VALUES (?, ?)', [id, startedAt]);
  }
  updateWalk(id: string, { endedAt, painted }: Partial<WalkRow>) {
    if (endedAt !== undefined) this.db.runSync('UPDATE walks SET ended_at = ? WHERE id = ?', [endedAt, id]);
    if (painted !== undefined) this.db.runSync('UPDATE walks SET painted = ? WHERE id = ?', [painted ? 1 : 0, id]);
  }
  deleteWalk(id: string) {
    this.db.withTransactionSync(() => {
      this.db.runSync('DELETE FROM walk_points WHERE walk_id = ?', [id]);
      this.db.runSync('DELETE FROM walks WHERE id = ?', [id]);
    });
  }
  unfinishedWalks() {
    return this.db
      .getAllSync<WalkJson>(
        'SELECT * FROM walks WHERE painted = 0 ORDER BY started_at', [])
      .map((r) => ({ id: r.id, startedAt: r.started_at, endedAt: r.ended_at, painted: false, metres: r.metres, areaM2: r.area_m2 }));
  }
  addPoints(walkId: string, points: RawPoint[]) {
    this.db.withTransactionSync(() => {
      for (const p of points) {
        this.db.runSync('INSERT OR IGNORE INTO walk_points (walk_id, t, lng, lat, accuracy) VALUES (?, ?, ?, ?, ?)', [walkId, p.t, p.lng, p.lat, p.accuracy]);
      }
    });
  }
  points(walkId: string) {
    return this.db.getAllSync<RawPoint>('SELECT t, lng, lat, accuracy FROM walk_points WHERE walk_id = ? ORDER BY t', [walkId]);
  }
  square(key: string) {
    const [x, y] = key.split('/').map(Number);
    const found = this.db.getFirstSync<SquareRow>('SELECT * FROM painted_squares WHERE x = ? AND y = ?', [x, y]);
    return found ? toSquare(found) : null;
  }
  squaresIn(x0: number, x1: number, y0: number, y1: number) {
    return this.db
      .getAllSync<SquareRow>('SELECT * FROM painted_squares WHERE x BETWEEN ? AND ? AND y BETWEEN ? AND ?', [x0, x1, y0, y1])
      .map(toSquare);
  }
  saveProgress(walkId: string, totals: { metres: number; areaM2: number }, squares: Square[]) {
    this.db.withTransactionSync(() => {
      for (const s of squares) {
        const [x, y] = s.key.split('/').map(Number);
        this.db.runSync(
          `INSERT INTO painted_squares (x, y, paths, area_m2) VALUES (?, ?, ?, ?)
           ON CONFLICT (x, y) DO UPDATE SET paths = excluded.paths, area_m2 = excluded.area_m2, dirty = 1`,
          [x, y, packPaths(s.paths), s.areaM2]);
      }
      this.db.runSync('UPDATE walks SET metres = ?, area_m2 = ? WHERE id = ?', [totals.metres, totals.areaM2, walkId]);
    });
  }
  totalAreaM2() {
    return this.db.getFirstSync<{ sum: number | null }>('SELECT SUM(area_m2) AS sum FROM painted_squares', [])?.sum ?? 0;
  }
  totalMetres() {
    return this.db.getFirstSync<{ sum: number | null }>('SELECT SUM(metres) AS sum FROM walks', [])?.sum ?? 0;
  }
  metresSince(t: number, except = '') {
    return this.db.getFirstSync<{ sum: number | null }>('SELECT SUM(metres) AS sum FROM walks WHERE started_at >= ? AND id <> ?', [t, except])?.sum ?? 0;
  }

  finds() {
    return this.db.getAllSync<FindRow>('SELECT * FROM finds ORDER BY found_at DESC, rowid DESC', []).map(toFind);
  }
  addFind(find: Find) {
    this.insertFind(find, false);
  }
  private insertFind(f: Find, synced: boolean) {
    this.db.runSync(
      'INSERT OR IGNORE INTO finds (id, name, kind, gems, lng, lat, found_at, about, page, synced) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
      [f.id, f.name, f.kind, f.gems, f.at[0], f.at[1], f.foundAt, f.about, f.page, synced ? 1 : 0]);
  }

  walksToUpload(): FinishedWalk[] {
    return this.db
      .getAllSync<WalkJson>('SELECT * FROM walks WHERE painted = 1 AND synced = 0 AND ended_at IS NOT NULL ORDER BY started_at', [])
      .map((r) => ({ id: r.id, startedAt: r.started_at, endedAt: r.ended_at!, metres: r.metres, areaM2: r.area_m2 }));
  }
  walkUploaded(walkId: string) {
    this.db.withTransactionSync(() => {
      this.db.runSync('UPDATE walks SET synced = 1 WHERE id = ?', [walkId]);
      this.db.runSync('DELETE FROM walk_points WHERE walk_id = ?', [walkId]);
    });
  }
  squaresToUpload(limit: number): VersionedSquare[] {
    return this.db
      .getAllSync<SquareRow>('SELECT * FROM painted_squares WHERE dirty = 1 LIMIT ?', [limit])
      .map((r) => ({ ...toSquare(r), version: r.version }));
  }
  squareUploaded(sent: Square, version: number) {
    const [x, y] = sent.key.split('/').map(Number);
    this.db.runSync('UPDATE painted_squares SET version = ?, dirty = (paths <> ?) WHERE x = ? AND y = ?', [version, packPaths(sent.paths), x, y]);
  }
  findsToUpload(limit: number) {
    return this.db.getAllSync<FindRow>('SELECT * FROM finds WHERE synced = 0 LIMIT ?', [limit]).map(toFind);
  }
  findsUploaded(sent: Find[]) {
    this.db.withTransactionSync(() => sent.forEach((f) => this.db.runSync('UPDATE finds SET synced = 1 WHERE id = ?', [f.id])));
  }
  /** Two phones can collect the same place before they meet. It still counts once. */
  addFinds({ items, upTo }: Page<Find>) {
    this.db.withTransactionSync(() => {
      for (const find of items) this.insertFind(find, true);
      this.setSeen('finds', upTo);
    });
  }
  seen(kind: Seen) {
    return this.db.getFirstSync<{ version: number }>('SELECT version FROM sync_seen WHERE kind = ?', [kind])?.version ?? 0;
  }
  private setSeen(kind: Seen, version: number) {
    this.db.runSync('INSERT OR REPLACE INTO sync_seen (kind, version) VALUES (?, ?)', [kind, version]);
  }
  addWalks({ items, upTo }: Page<FinishedWalk>) {
    this.db.withTransactionSync(() => {
      for (const w of items) {
        this.db.runSync(
          'INSERT OR IGNORE INTO walks (id, started_at, ended_at, painted, metres, area_m2, synced) VALUES (?, ?, ?, 1, ?, ?, 1)',
          [w.id, w.startedAt, w.endedAt, w.metres, w.areaM2]);
      }
      this.setSeen('walks', upTo);
    });
  }
  mergeSquares({ items, upTo }: Page<VersionedSquare>) {
    this.db.withTransactionSync(() => {
      for (const online of items) {
        const [x, y] = online.key.split('/').map(Number);
        const here = this.db.getFirstSync<SquareRow>('SELECT * FROM painted_squares WHERE x = ? AND y = ?', [x, y]);
        if (here?.version === online.version) continue; // our own upload coming back
        const both = here ? mergeSquare(toSquare(here), online) : online;
        const more = both.areaM2 - online.areaM2 >= 0.01; // ground only this phone has
        const { paths, areaM2 } = more ? both : online;
        this.db.runSync(
          'INSERT OR REPLACE INTO painted_squares (x, y, paths, area_m2, dirty, version) VALUES (?, ?, ?, ?, ?, ?)',
          [x, y, packPaths(paths), areaM2, more ? 1 : 0, online.version]);
      }
      this.setSeen('squares', upTo);
    });
  }
  compact() {
    this.db.execSync('VACUUM');
    this.db.execSync('PRAGMA wal_checkpoint(TRUNCATE)');
  }
}
