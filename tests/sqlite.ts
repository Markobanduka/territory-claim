import { DatabaseSync } from 'node:sqlite';

import { SqliteStore } from '@/features/walk/sqliteStore';

/** The same calls expo-sqlite offers, backed by Node's own SQLite. */
export function sqlite(db = new DatabaseSync(':memory:')) {
  const args = (p: unknown) => p as never[];
  return new SqliteStore({
    execSync: (sql: string) => db.exec(sql),
    runSync: (sql: string, p: unknown) => db.prepare(sql).run(...args(p)),
    getAllSync: (sql: string, p: unknown) => db.prepare(sql).all(...args(p)),
    getFirstSync: (sql: string, p: unknown) => db.prepare(sql).get(...args(p)) ?? null,
    withTransactionSync: (task: () => void) => {
      db.exec('BEGIN');
      try { task(); db.exec('COMMIT'); } catch (e) { db.exec('ROLLBACK'); throw e; }
    },
  } as never);
}
