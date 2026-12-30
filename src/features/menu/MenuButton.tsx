import { useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import Animated from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';

import { themed, usePalette } from '@/features/settings/darkMode';
import { Settings } from '@/features/settings/Settings';
import { fonts } from '@/theme';
import { AboutMe } from './AboutMe';
import { Face } from './Profile';
import { SidePanel } from './SidePanel';

type Page = 'menu' | 'settings' | 'about' | 'map';
const TITLES: Record<Exclude<Page, 'menu'>, string> = { settings: 'Settings', about: 'About me', map: 'Map without internet' };

type Props = { style?: StyleProp<ViewStyle>; offlineMap?: ReactNode; /** So things under the panel can step out of its way. */ onToggle?: (open: boolean) => void };

/** Brush's face in the corner. Opens the menu. */
export function MenuButton({ style, offlineMap, onToggle }: Props) {
  const styles = useStyles();
  const [open, setOpenState] = useState(false);
  const setOpen = (next: boolean) => {
    setOpenState(next);
    onToggle?.(next);
  };
  const [page, setPage] = useState<Page>('menu');
  return (
    <>
      <Hideable hidden={open} style={[styles.corner, style]}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Menu"
          onPress={() => {
            setPage('menu');
            setOpen(true);
          }}
          style={({ pressed }) => [styles.button, pressed && { transform: [{ scale: 0.94 }] }]}>
          <Face height={36} style={styles.buttonFace} />
        </Pressable>
      </Hideable>
      <SidePanel visible={open} onClose={() => setOpen(false)} onBack={page === 'menu' ? undefined : () => setPage('menu')}>
        {page === 'menu' ? (
          <>
            <Text accessibilityRole="header" style={styles.menuTitle} maxFontSizeMultiplier={1.4}>Menu</Text>
            <View style={styles.rows}>
              <Row label={TITLES.settings} onPress={() => setPage('settings')} />
              <Row label={TITLES.about} onPress={() => setPage('about')} />
              {offlineMap && <Row label={TITLES.map} onPress={() => setPage('map')} />}
            </View>
          </>
        ) : (
          <>
            <Pressable accessibilityRole="button" accessibilityLabel="Back to menu" onPress={() => setPage('menu')} style={({ pressed }) => [styles.back, pressed && styles.pressed]}>
              <Chevron back />
              <Text accessibilityRole="header" style={styles.title} maxFontSizeMultiplier={1.4}>{TITLES[page]}</Text>
            </Pressable>
            {page === 'settings' ? <Settings /> : page === 'about' ? <AboutMe /> : offlineMap}
          </>
        )}
      </SidePanel>
    </>
  );
}

/** Fades out while the menu is open, so nothing shows through behind its text. */
export function Hideable({ hidden, style, children }: { hidden: boolean; style?: StyleProp<ViewStyle>; children: ReactNode }) {
  return (
    <Animated.View pointerEvents={hidden ? 'none' : 'box-none'} style={[style, { opacity: hidden ? 0 : 1, transitionProperty: 'opacity', transitionDuration: '180ms', transitionTimingFunction: 'ease-out' }]}>
      {children}
    </Animated.View>
  );
}

function Row({ label, onPress }: { label: string; onPress: () => void }) {
  const styles = useStyles();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
      <Text style={styles.rowText}>{label}</Text>
      <Chevron />
    </Pressable>
  );
}

const Chevron = ({ back = false }: { back?: boolean }) => (
  <Svg width={22} height={22} viewBox="0 0 24 24">
    <Path d={back ? 'M15 5 L8 12 L15 19' : 'M9 5 L16 12 L9 19'} fill="none" stroke={usePalette().text} strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round" />
  </Svg>
);

const useStyles = themed((c) => StyleSheet.create({
  corner: { position: 'absolute' },
  button: {
    width: 56, height: 56, borderRadius: 28, backgroundColor: c.surface,
    borderWidth: 3, borderColor: c.paint, overflow: 'hidden',
  },
  buttonFace: { position: 'absolute', bottom: -2, left: 0, right: 0, alignItems: 'center' },
  menuTitle: { minHeight: 48, textAlignVertical: 'center', fontFamily: fonts.display, fontSize: 24, lineHeight: 48, color: c.text },
  rows: { gap: 8 },
  row: {
    minHeight: 54, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12,
    paddingHorizontal: 16, paddingVertical: 12, borderRadius: 18, backgroundColor: c.glassCard,
  },
  rowText: { flexShrink: 1, fontSize: 17, lineHeight: 22, fontWeight: '600', color: c.text },
  pressed: { opacity: 0.6 },
  back: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 48 },
  title: { flex: 1, fontFamily: fonts.display, fontSize: 24, lineHeight: 30, color: c.text },
}));
