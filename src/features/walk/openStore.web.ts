import { MemoryStore, type WalkStore } from './store';
import type { ActiveWalk } from './walkRecorder';

// Browser preview: nothing is saved.
export const GUEST = 'guest';
export const openStore = (_playerId: string): WalkStore => new MemoryStore();
export const activeWalk = { get: (): ActiveWalk | null => null, set: (_walk: ActiveWalk | null) => {} };
