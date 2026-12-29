import { useAuth } from '@clerk/expo';
import { NetworkStateType, useNetworkState } from 'expo-network';
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { AppState } from 'react-native';

import { syncStore } from '@/features/walk/openStore';
import { recorder } from '@/features/walk/recorder';
import { useWalk } from '@/features/walk/useWalk';
import { createApi, syncConfigured } from './api';
import { syncPlayer } from './syncPlayer';

type Status = { phase: 'idle' | 'saving' | 'failed'; savedAt: number | null };

const RETRY_MS = 2 * 60_000;

let status: Status = { phase: 'idle', savedAt: null };
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};
function set(change: Partial<Status>) {
  status = { ...status, ...change };
  listeners.forEach((listener) => listener());
}

let running = false;
let next: (() => void) | null = null; // asked for while another was running

async function run(playerId: string, getToken: () => Promise<string | null>) {
  if (running) {
    next = () => run(playerId, getToken);
    return;
  }
  const store = syncStore(playerId);
  if (!store || !recorder.isFree(playerId)) return;
  running = true;
  set({ phase: 'saving' });
  try {
    const { done, merged } = await syncPlayer(playerId, store, createApi(getToken), () => recorder.isFree(playerId));
    if (merged && recorder.isFree(playerId)) recorder.refresh();
    set(done ? { phase: 'idle', savedAt: Date.now() } : { phase: 'idle' });
  } catch (error) {
    console.warn(error);
    set({ phase: 'failed' });
  } finally {
    running = false;
    const waiting = next;
    next = null;
    waiting?.();
  }
}

/** Saves the player's progress online whenever the app is running on Wi-Fi and no walk is going. */
export function useAutoSync(playerId: string | null) {
  const { getToken, userId } = useAuth();
  const token = useRef(getToken);
  useEffect(() => {
    token.current = getToken;
  }, [getToken]);
  const onWifi = useOnWifi();
  const idle = useWalk((s) => s.phase === 'idle');
  const walks = useWalk((s) => s.version);
  const failed = useSyncExternalStore(subscribe, () => status.phase === 'failed', () => false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    set({ phase: 'idle', savedAt: null });
  }, [playerId]);

  useEffect(() => {
    const opened = AppState.addEventListener('change', (state) => {
      if (state === 'active') setAttempt((n) => n + 1);
    });
    return () => opened.remove();
  }, []);

  useEffect(() => {
    if (!failed) return;
    const timer = setInterval(() => setAttempt((n) => n + 1), RETRY_MS);
    return () => clearInterval(timer);
  }, [failed]);

  useEffect(() => {
    if (syncConfigured && playerId && playerId === userId && onWifi && idle) run(playerId, () => token.current());
  }, [playerId, userId, onWifi, idle, walks, attempt]);
}

export function useOnWifi() {
  const { type, isConnected, isInternetReachable } = useNetworkState();
  return type === NetworkStateType.WIFI && isConnected !== false && isInternetReachable !== false;
}

export const useSyncStatus = () => useSyncExternalStore(subscribe, () => status, () => status);
/** Walks that exist only on this phone. */
export const walksWaiting = (playerId: string) => syncStore(playerId)?.walksToUpload().length ?? 0;
