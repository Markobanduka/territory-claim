import { useUser } from '@clerk/expo';
import { useState } from 'react';
import { Text } from 'react-native';

import { Button } from '@/features/auth/controls';
import { useSession } from '@/features/auth/session';
import { SyncCard } from '@/features/sync/SyncCard';
import { recorder } from '@/features/walk/recorder';
import { useWalk } from '@/features/walk/useWalk';
import { GlassCard, useGlass } from './glass';
import { Profile } from './Profile';
import { Row } from './Row';

/** Who is playing, what they've walked, whether their progress is safe, and the way out. */
export function AboutMe({ onPlaces }: { onPlaces: () => void }) {
  const glass = useGlass();
  const { status, playerId, leave } = useSession();
  const { user } = useUser();
  const walking = useWalk((s) => s.walk !== null);
  const [leaving, setLeaving] = useState(false);
  const [failed, setFailed] = useState(false);
  const guest = status === 'guest';

  const onLeave = async () => {
    setLeaving(true);
    setFailed(false);
    try {
      await recorder.close();
      await leave(); // the session guard then swaps this whole screen for sign-in
    } catch {
      if (playerId) await recorder.open(playerId);
      setFailed(true);
      setLeaving(false);
    }
  };

  return (
    <>
      <Profile />
      <Row label="Places I’ve found" onPress={onPlaces} />
      <GlassCard title={guest ? 'You’re playing as a guest' : 'Signed in as'}>
        <Text style={glass.body}>
          {guest
            ? 'Your progress disappears when you close the app. Sign in to keep a permanent map.'
            : user?.primaryEmailAddress?.emailAddress ?? 'Your account'}
        </Text>
      </GlassCard>
      {!guest && playerId && <SyncCard playerId={playerId} walking={walking} />}
      {walking && (
        <Text style={glass.body}>{guest ? 'Signing in ends your walk, and guest progress isn’t kept.' : 'Signing out finishes your walk and saves it.'}</Text>
      )}
      {failed && <Text role="alert" accessibilityLiveRegion="polite" style={glass.problem}>We couldn’t sign you out. Check your connection and try again.</Text>}
      <Button label={guest ? 'Sign in' : 'Sign out'} variant={guest ? 'accent' : 'solid'} onPress={onLeave} busy={leaving} />
    </>
  );
}
