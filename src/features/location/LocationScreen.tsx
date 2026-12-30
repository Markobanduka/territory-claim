import { useMemo, useState } from 'react';
import { Platform, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Mascot } from '@/components/Mascot';
import { MenuButton } from '@/features/menu/MenuButton';
import { themed } from '@/features/settings/darkMode';
import { buildCity } from '@/features/auth/cityProjection';
import { Button } from '@/features/auth/controls';
import { PaintedCity, PaintEdge } from '@/features/auth/PaintedCity';
import { colors, fonts } from '@/theme';
import type { LocationAccess } from './useLocationAccess';

type Props = {
  access: Exclude<LocationAccess, 'checking' | 'ready'>;
  asking: boolean;
  declined: boolean;
  onTurnOn: () => void;
};

const COPY: Record<Props['access'], { title: string; body: string; action: string }> = {
  ask: {
    title: 'Where are you walking?',
    body: 'Brush needs your location to show you on the map and paint the streets you walk.',
    action: 'Turn on location',
  },
  blocked: {
    title: 'Location is blocked',
    body: Platform.OS === 'ios'
      ? 'Open Settings, tap Location, then choose While Using the App.'
      : 'Open settings, tap Permissions, then Location, and choose Allow only while using the app.',
    action: 'Open settings',
  },
  approximate: {
    title: 'Exact spot needed',
    body: Platform.OS === 'ios'
      ? 'Your approximate location can be kilometres off. Open Settings, tap Location, and turn on Precise Location.'
      : 'Your approximate location can be kilometres off. Change it to precise so you land on the right street.',
    action: Platform.OS === 'ios' ? 'Open settings' : 'Use precise location',
  },
  servicesOff: {
    title: 'Location is off',
    body: Platform.OS === 'ios'
      ? 'Your phone’s location is switched off. Open Settings, tap Privacy & Security, then Location Services, and turn it on.'
      : 'Your phone’s location is switched off. Turn it on and Brush will find you on the map.',
    action: Platform.OS === 'ios' ? 'Open settings' : 'Turn on location',
  },
};

export function LocationScreen({ access, asking, declined, onTurnOn }: Props) {
  const styles = useStyles();
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const [stage, setStage] = useState(height * 0.65);
  const sceneHeight = Math.round(Math.min(height * 0.56, 620)); // same scene as sign-in, so the two screens join up
  const city = useMemo(() => buildCity(width, sceneHeight), [width, sceneHeight]);
  const { title, body, action } = COPY[access];
  const foxHeight = Math.min(sceneHeight * 0.56, (stage - insets.top) * 0.66);

  return (
    <View style={styles.screen}>
      <View style={styles.stage} onLayout={(e) => setStage(e.nativeEvent.layout.height)}>
        <PaintedCity city={city} width={width} height={sceneHeight} />
        {foxHeight > 60 && (
          <View style={{ marginBottom: sceneHeight - city.foxY - 6 }}>
            <Mascot pose="wave" mood={declined || access !== 'ask' ? 'worried' : 'happy'} height={foxHeight} />
          </View>
        )}
        <PaintEdge width={width} />
      </View>
      <ScrollView
        style={styles.panel}
        bounces={false}
        contentContainerStyle={{ paddingHorizontal: 24, paddingTop: 10, paddingBottom: Math.max(insets.bottom, 16) + 8 }}>
        <View style={styles.content}>
          <Text accessibilityRole="header" style={styles.title} maxFontSizeMultiplier={1.4}>{title}</Text>
          <Text style={styles.body}>{body}</Text>
          {access === 'ask' && declined && (
            <Text role="alert" accessibilityLiveRegion="polite" style={styles.note}>
              The map can’t open without your location. You can try again whenever you’re ready.
            </Text>
          )}
          <Button label={action} variant="accent" onPress={onTurnOn} busy={asking} />
        </View>
      </ScrollView>
      <MenuButton style={{ top: insets.top + 12, left: 16 }} />
    </View>
  );
}

const useStyles = themed((c) => StyleSheet.create({
  screen: { flex: 1, backgroundColor: c.panel },
  stage: { flex: 1, minHeight: 120, alignItems: 'center', justifyContent: 'flex-end', overflow: 'hidden', backgroundColor: c.sky },
  panel: { marginTop: -1, flexGrow: 0, flexShrink: 1, backgroundColor: c.panel },
  content: { width: '100%', maxWidth: 440, alignSelf: 'center', gap: 16 },
  title: { fontFamily: fonts.display, fontSize: 32, lineHeight: 37, color: colors.white },
  body: { fontSize: 17, lineHeight: 24, color: colors.onPaintMuted },
  note: { fontSize: 15, lineHeight: 21, fontWeight: '600', color: '#FFE08A' },
}));
