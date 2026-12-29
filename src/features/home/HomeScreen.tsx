import { useUser } from '@clerk/expo';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Mascot } from '@/components/Mascot';
import { Button } from '@/features/auth/controls';
import { useSession } from '@/features/auth/session';
import { colors, fonts } from '@/theme';

/** Stand-in until the map is built: proves who is playing and lets them leave. */
export function HomeScreen() {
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
      await leave();
    } catch {
      setFailed(true);
    } finally {
      setLeaving(false);
    }
  };

  return (
    <View style={styles.screen}>
      <View style={[styles.stage, { paddingTop: insets.top }]}>
        <Mascot pose="cheer" height={240} />
      </View>
      <View style={[styles.panel, { paddingBottom: Math.max(insets.bottom, 16) + 8 }]}>
        <View style={styles.content}>
          <Text accessibilityRole="header" style={styles.title} maxFontSizeMultiplier={1.4}>
            {guest ? 'You’re playing as a guest' : 'You’re in!'}
          </Text>
          <Text style={styles.body}>
            {guest
              ? 'Your progress disappears when you close the app. Sign in to keep a permanent map.'
              : `Signed in as ${user?.primaryEmailAddress?.emailAddress ?? 'your account'}. The map is the next screen we’re building.`}
          </Text>
          <Button
            label={guest ? 'Sign in' : 'Sign out'}
            variant={guest ? 'accent' : 'solid'}
            onPress={onLeave}
            busy={leaving}
          />
          {failed && (
            <Text role="alert" style={styles.error}>We couldn’t sign you out. Check your connection and try again.</Text>
          )}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.skyLow },
  stage: { flex: 1, alignItems: 'center', justifyContent: 'flex-end' },
  panel: { backgroundColor: colors.paint, paddingHorizontal: 24, paddingTop: 24 },
  content: { width: '100%', maxWidth: 440, alignSelf: 'center', gap: 16 },
  title: { fontFamily: fonts.display, fontSize: 32, lineHeight: 37, color: colors.white },
  body: { fontSize: 17, lineHeight: 24, color: colors.onPaintMuted },
  error: { fontSize: 15, lineHeight: 21, fontWeight: '600', color: '#FFE08A' },
});
