import type { SQLiteDatabase } from 'expo-sqlite';

import type { FinishedWalk, Page, SyncStore, VersionedSquare } from '@/features/sync/syncPlayer';
import { mergeSquare, packPaths, unpackPaths, type Square } from './paint';
import type { WalkRow, WalkStore } from './store';
import type { RawPoint } from './trace';

type Db = Pick<SQLiteDatabase, 'execSync' | 'runSync' | 'getAllSync' | 'getFirstSync' | 'withTransactionSync'>;
type SquareRow = { x: number; y: number; paths: string; area_m2: number; version: number };
type WalkJson = { id: string; started_at: number; ended_at: number | null; metres: number; area_m2: number };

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
    this.addSyncColumns();
  }

  /** Walks saved before sync existed start out as not yet online. */
  private addSyncColumns() {
    if (this.db.getFirstSync<{ user_version: number }>('PRAGMA user_version', [])!.user_version >= 1) return;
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
  seen(kind: 'walks' | 'squares') {
    return this.db.getFirstSync<{ version: number }>('SELECT version FROM sync_seen WHERE kind = ?', [kind])?.version ?? 0;
  }
  private setSeen(kind: 'walks' | 'squares', version: number) {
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
