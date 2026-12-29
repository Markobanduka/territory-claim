import { useUser } from '@clerk/expo';
import { useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Mascot } from '@/components/Mascot';
import { Button } from '@/features/auth/controls';
import { useSession } from '@/features/auth/session';
import { colors, fonts } from '@/theme';

/** Brush's face in the corner. Opens who is playing and the way out. */
export function AccountButton({ style }: { style?: StyleProp<ViewStyle> }) {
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
      <Modal visible={open} transparent statusBarTranslucent navigationBarTranslucent animationType="slide" onRequestClose={() => setOpen(false)}>
        <AccountPanel onClose={() => setOpen(false)} />
      </Modal>
    </>
  );
}

function AccountPanel({ onClose }: { onClose: () => void }) {
  const insets = useSafeAreaInsets();
  const { status, leave } = useSession();
  const { user } = useUser();
  const [leaving, setLeaving] = useState(false);
  const [failed, setFailed] = useState(false);
  const guest = status === 'guest';

  const onLeave = async () => {
    setLeaving(true);
    setFailed(false);
    try {
      await leave(); // the session guard then swaps this whole screen for sign-in
    } catch {
      setFailed(true);
      setLeaving(false);
    }
  };

  return (
    <View style={styles.modal}>
      <Pressable accessibilityRole="button" accessibilityLabel="Dismiss" style={StyleSheet.absoluteFill} onPress={onClose} />
      <View style={[styles.panel, { paddingBottom: Math.max(insets.bottom, 16) + 8 }]}>
        <View style={styles.content}>
          <Text accessibilityRole="header" style={styles.title} maxFontSizeMultiplier={1.4}>
            {guest ? 'You’re playing as a guest' : 'Your account'}
          </Text>
          <Text style={styles.body}>
            {guest
              ? 'Your progress disappears when you close the app. Sign in to keep a permanent map.'
              : `Signed in as ${user?.primaryEmailAddress?.emailAddress ?? 'your account'}.`}
          </Text>
          {failed && (
            <Text role="alert" style={styles.error}>We couldn’t sign you out. Check your connection and try again.</Text>
          )}
          <Button label={guest ? 'Sign in' : 'Sign out'} variant={guest ? 'accent' : 'solid'} onPress={onLeave} busy={leaving} />
          <Button label="Close" variant="plain" onPress={onClose} disabled={leaving} />
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  button: {
    position: 'absolute', width: 56, height: 56, borderRadius: 28, backgroundColor: colors.white,
    borderWidth: 3, borderColor: colors.paint, overflow: 'hidden',
  },
  face: { position: 'absolute', bottom: -2, left: 0, right: 0, alignItems: 'center' },
  modal: { flex: 1, justifyContent: 'flex-end' },
  panel: { backgroundColor: colors.paint, paddingHorizontal: 24, paddingTop: 24, borderTopLeftRadius: 28, borderTopRightRadius: 28 },
  content: { width: '100%', maxWidth: 440, alignSelf: 'center', gap: 14 },
  title: { fontFamily: fonts.display, fontSize: 28, lineHeight: 33, color: colors.white },
  body: { fontSize: 17, lineHeight: 24, color: colors.onPaintMuted },
  error: { fontSize: 15, lineHeight: 21, fontWeight: '600', color: '#FFE08A' },
});
