import { openDatabaseSync } from 'expo-sqlite';
import Storage from 'expo-sqlite/kv-store';

import { SqliteStore } from './sqliteStore';
import { MemoryStore, type WalkStore } from './store';
import type { ActiveWalk } from './walkRecorder';

export const GUEST = 'guest';

const open = new Map<string, WalkStore>();

export function openStore(playerId: string): WalkStore {
  if (playerId === GUEST) return new MemoryStore();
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
