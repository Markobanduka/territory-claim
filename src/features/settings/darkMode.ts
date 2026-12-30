import { useSyncExternalStore } from 'react';

import { day, night, type Palette } from '@/theme';
import { storage } from './storage';

const KEY = 'dark-mode';

let dark = storage.get(KEY) === 'on';
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

export function setDarkMode(on: boolean) {
  dark = on;
  listeners.forEach((listener) => listener());
  storage.set(KEY, on ? 'on' : 'off');
}

export const useDarkMode = () => useSyncExternalStore(subscribe, () => dark, () => false);
export const usePalette = (): Palette => (useDarkMode() ? night : day);

/** Styles for both modes, made once. Returns the hook that picks the right ones. */
export function themed<T>(make: (c: Palette) => T): () => T {
  const [light, darkStyles] = [make(day), make(night)];
  return () => (useDarkMode() ? darkStyles : light);
}
