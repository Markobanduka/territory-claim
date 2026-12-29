import { openDatabaseSync } from 'expo-sqlite';
import Storage from 'expo-sqlite/kv-store';

import { SqliteStore } from './sqliteStore';
import { MemoryStore, type WalkStore } from './store';
import type { ActiveWalk } from './walkRecorder';

export const GUEST = 'guest';

const open = new Map<string, SqliteStore>();

export function openStore(playerId: string): WalkStore {
  return syncStore(playerId) ?? new MemoryStore();
}

/** The player's file on the phone. Guests have none, so nothing of theirs can go online. */
export function syncStore(playerId: string): SqliteStore | null {
  if (playerId === GUEST) return null;
  let store = open.get(playerId);
  if (!store) {
    store = new SqliteStore(openDatabaseSync(`territory-${playerId.replace(/\W/g, '')}.db`));
    open.set(playerId, store);
  }
  return store;
}

const ACTIVE = 'active-walk';

export const activeWalk = {
  get(): ActiveWalk | null {
    const text = Storage.getItemSync(ACTIVE);
    return text ? (JSON.parse(text) as ActiveWalk) : null;
  },
  set(walk: ActiveWalk | null) {
    if (walk) Storage.setItemSync(ACTIVE, JSON.stringify(walk));
    else Storage.removeItemSync(ACTIVE);
  },
};
