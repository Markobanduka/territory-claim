import { useAuth } from '@clerk/expo';
import { createContext, use, useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';

/**
 * Who is playing. Guests exist only in memory, so closing the app ends the guest session and
 * everything keyed to it. Guest data must never be written to disk or synced.
 */
export type SessionStatus = 'loading' | 'signedOut' | 'guest' | 'signedIn';

type Session = {
  status: SessionStatus;
  /** Whose map to open: the account's id, or 'guest'. */
  playerId: string | null;
  playAsGuest: () => void;
  /** Ends a guest session or signs the player out. */
  leave: () => Promise<void>;
};

/** With no signal and nothing cached Clerk may never finish loading; guests can still play. */
const LOAD_TIMEOUT_MS = 4000;

const SessionContext = createContext<Session | null>(null);

export function SessionProvider({ children }: { children: ReactNode }) {
  const { isLoaded, isSignedIn, userId, signOut } = useAuth();
  const [guest, setGuest] = useState(false);
  const [timedOut, setTimedOut] = useState(false);

  useEffect(() => {
    if (isLoaded) return;
    const timer = setTimeout(() => setTimedOut(true), LOAD_TIMEOUT_MS);
    return () => clearTimeout(timer);
  }, [isLoaded]);

  const status: SessionStatus = isSignedIn
    ? 'signedIn'
    : guest
      ? 'guest'
      : isLoaded || timedOut
        ? 'signedOut'
        : 'loading';

  const playerId = isSignedIn ? userId : guest ? 'guest' : null;

  const playAsGuest = useCallback(() => setGuest(true), []);
  const leave = useCallback(async () => {
    if (isSignedIn) await signOut();
    setGuest(false);
  }, [isSignedIn, signOut]);

  const value = useMemo(() => ({ status, playerId, playAsGuest, leave }), [status, playerId, playAsGuest, leave]);
  return <SessionContext value={value}>{children}</SessionContext>;
}

export function useSession() {
  const session = use(SessionContext);
  if (!session) throw new Error('useSession must be used inside SessionProvider');
  return session;
}
