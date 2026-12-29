import * as Location from 'expo-location';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Linking, Platform } from 'react-native';

/**
 * What stands between the player and their spot on the map.
 * `blocked` means the system won't show its prompt again, so only Settings can help.
 */
export type LocationAccess = 'checking' | 'ask' | 'blocked' | 'approximate' | 'servicesOff' | 'ready';

async function readAccess(): Promise<LocationAccess> {
  const permission = await Location.getForegroundPermissionsAsync();
  if (!permission.granted) return permission.canAskAgain ? 'ask' : 'blocked';
  if (permission.android?.accuracy === 'coarse' || permission.ios?.accuracy === 'reduced') return 'approximate';
  return (await Location.hasServicesEnabledAsync()) ? 'ready' : 'servicesOff';
}

/** Android can turn location on from a dialog inside the app; it rejects when the player says no. */
async function offerToTurnOnServices() {
  if (Platform.OS === 'android') await Location.enableNetworkProviderAsync().catch(() => {});
}

export function useLocationAccess() {
  const [access, setAccess] = useState<LocationAccess>('checking');
  const [asking, setAsking] = useState(false);
  const [declined, setDeclined] = useState(false);
  const busy = useRef(false);

  const recheck = useCallback(async () => {
    if (busy.current) return;
    setAccess(await readAccess().catch((): LocationAccess => 'ask'));
  }, []);

  // Coming back from Settings, or from switching location off in the quick panel.
  useEffect(() => {
    recheck();
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') recheck();
    });
    return () => subscription.remove();
  }, [recheck]);

  const turnOn = useCallback(async () => {
    if (busy.current) return;
    busy.current = true;
    setAsking(true);
    try {
      const before = await readAccess();
      if (before === 'blocked' || (before !== 'ask' && Platform.OS === 'ios')) {
        await Linking.openSettings();
        return;
      }
      if (before === 'ask' || before === 'approximate') await Location.requestForegroundPermissionsAsync();
      let after = await readAccess();
      if (after === 'servicesOff') {
        await offerToTurnOnServices();
        after = await readAccess();
      }
      // Android stops showing its "change to precise" prompt after a refusal.
      if (before === 'approximate' && after === 'approximate') await Linking.openSettings();
      setAccess(after);
      setDeclined(after !== 'ready');
    } catch {
      setDeclined(true);
    } finally {
      busy.current = false;
      setAsking(false);
    }
  }, []);

  return { access, asking, declined, turnOn, recheck };
}
