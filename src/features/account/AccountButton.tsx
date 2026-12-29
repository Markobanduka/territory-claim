import { useUser } from '@clerk/expo';
import { useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { Mascot } from '@/components/Mascot';
import { Sheet, SheetText } from '@/components/Sheet';
import { Button } from '@/features/auth/controls';
import { useSession } from '@/features/auth/session';
import { SyncCard } from '@/features/sync/SyncCard';
import { recorder } from '@/features/walk/recorder';
import { useWalk } from '@/features/walk/useWalk';
import { colors } from '@/theme';

/** Brush's face in the corner. Opens who is playing and the way out. */
export function AccountButton({ style, children }: { style?: StyleProp<ViewStyle>; children?: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Account"
        onPress={() => setOpen(true)}
        style={({ pressed }) => [styles.button, style, pressed && { transform: [{ scale: 0.94 }] }]}>
        <View pointerEvents="none" importantForAccessibility="no-hide-descendants" accessibilityElementsHidden aria-hidden style={styles.face}>
          <Mascot pose="peek" height={36} />
        </View>
      </Pressable>
      <Sheet visible={open} onClose={() => setOpen(false)}>
        <AccountPanel onClose={() => setOpen(false)}>{children}</AccountPanel>
      </Sheet>
    </>
  );
}

function AccountPanel({ onClose, children }: { onClose: () => void; children?: ReactNode }) {
  const { status, playerId, leave } = useSession();
  const walking = useWalk((s) => s.walk !== null);
  const { user } = useUser();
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
      <SheetText
        title={guest ? 'You’re playing as a guest' : 'Your account'}
        body={guest
          ? 'Your progress disappears when you close the app. Sign in to keep a permanent map.'
          : `Signed in as ${user?.primaryEmailAddress?.emailAddress ?? 'your account'}.`}
        error={failed ? 'We couldn’t sign you out. Check your connection and try again.' : null}
      />
      {!guest && playerId && <SyncCard playerId={playerId} walking={walking} />}
      {children}
      {walking && <SheetText body={guest ? 'Signing in ends your walk, and guest progress isn’t kept.' : 'Signing out finishes your walk and saves it.'} />}
      <Button label={guest ? 'Sign in' : 'Sign out'} variant={guest ? 'accent' : 'solid'} onPress={onLeave} busy={leaving} />
      <Button label="Close" variant="plain" onPress={onClose} disabled={leaving} />
    </>
  );
}

const styles = StyleSheet.create({
  button: {
    position: 'absolute', width: 56, height: 56, borderRadius: 28, backgroundColor: colors.white,
    borderWidth: 3, borderColor: colors.paint, overflow: 'hidden',
  },
  face: { position: 'absolute', bottom: -2, left: 0, right: 0, alignItems: 'center' },
});
