import { useSyncExternalStore } from 'react';

import { recorder } from './recorder';
import type { WalkState } from './walkRecorder';

/** Reads the recorder. Pick only what a component shows, so it redraws only when that changes. */
export function useWalk<T>(pick: (state: WalkState) => T): T {
  return useSyncExternalStore(recorder.subscribe, () => pick(recorder.getState()), () => pick(recorder.getState()));
}
