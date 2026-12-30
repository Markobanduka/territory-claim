import { useEffect, useRef, useState, type ReactNode } from 'react';
import { BackHandler, Pressable, ScrollView, StyleSheet, useWindowDimensions, View, type GestureResponderEvent } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { scheduleOnRN } from 'react-native-worklets';

import { themed } from '@/features/settings/darkMode';

const EASE_OUT = Easing.bezier(0.23, 1, 0.32, 1);
const OPEN_MS = 280;
const CLOSE_MS = 200;
const FLICK = 0.5; // points per ms

type Props = { visible: boolean; onClose: () => void; /** The back button. Closes unless given. */ onBack?: () => void; children: ReactNode };

/**
 * A see-through panel on the left edge of a full-screen parent. Not a Modal: Android gives those a
 * window of their own, with its own size and status bar colours. Slides away on a swipe, a tap beside it, or back.
 */
export function SidePanel({ visible, onClose, onBack = onClose, children }: Props) {
  const styles = useStyles();
  const insets = useSafeAreaInsets();
  const width = Math.min(useWindowDimensions().width * 0.84, 360);
  const still = useReducedMotion();
  const [mounted, setMounted] = useState(visible);
  if (visible && !mounted) setMounted(true); // stays mounted after closing until it has slid away
  const shown = useSharedValue(0); // 0 hidden, 1 open

  useEffect(() => {
    if (visible) shown.set(withTiming(1, { duration: OPEN_MS, easing: EASE_OUT }));
    else {
      shown.set(withTiming(0, { duration: CLOSE_MS, easing: EASE_OUT }, (finished) => {
        if (finished) scheduleOnRN(setMounted, false);
      }));
    }
  }, [visible, shown]);

  const back = useRef(onBack);
  useEffect(() => {
    back.current = onBack;
  }, [onBack]);
  useEffect(() => {
    if (!visible) return;
    const pressed = BackHandler.addEventListener('hardwareBackPress', () => {
      back.current();
      return true;
    });
    return () => pressed.remove();
  }, [visible]);

  const start = useRef({ x: 0, y: 0, t: 0 });
  const begin = ({ nativeEvent: e }: GestureResponderEvent) => {
    start.current = { x: e.pageX, y: e.pageY, t: e.timestamp };
    return false;
  };
  const isSwipe = ({ nativeEvent: e }: GestureResponderEvent) => {
    const [dx, dy] = [e.pageX - start.current.x, e.pageY - start.current.y];
    return dx < -10 && -dx > 2 * Math.abs(dy);
  };
  const drag = ({ nativeEvent: e }: GestureResponderEvent) => shown.set(Math.min(1, 1 + (e.pageX - start.current.x) / width));
  const release = ({ nativeEvent: e }: GestureResponderEvent) => {
    const moved = e.pageX - start.current.x;
    if (moved < -width * 0.35 || moved / Math.max(1, e.timestamp - start.current.t) < -FLICK) onClose();
    else settle();
  };
  const settle = () => shown.set(withSpring(1, { duration: 300, dampingRatio: 1 }));

  const slide = useAnimatedStyle(() =>
    still ? { opacity: shown.get() } : { transform: [{ translateX: (shown.get() - 1) * width }] });
  const dim = useAnimatedStyle(() => ({ opacity: shown.get() }));

  if (!mounted) return null;
  return (
    <View pointerEvents={visible ? 'auto' : 'none'} style={styles.over}>
      <Animated.View style={[StyleSheet.absoluteFill, styles.dim, dim]}>
        <Pressable accessibilityRole="button" accessibilityLabel="Close menu" style={StyleSheet.absoluteFill} onPress={onClose} />
      </Animated.View>
      <Animated.View
        style={[styles.panel, { width }, slide]}
        accessibilityViewIsModal
        onStartShouldSetResponderCapture={begin}
        onMoveShouldSetResponderCapture={isSwipe}
        onResponderMove={drag}
        onResponderRelease={release}
        onResponderTerminate={settle}>
        <ScrollView
          bounces={false}
          contentContainerStyle={{ gap: 20, paddingHorizontal: 20, paddingTop: insets.top + 20, paddingBottom: insets.bottom + 24 }}>
          {children}
        </ScrollView>
      </Animated.View>
    </View>
  );
}

const useStyles = themed((c) => StyleSheet.create({
  over: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, zIndex: 10 },
  dim: { backgroundColor: c.dim },
  panel: {
    position: 'absolute', top: 0, bottom: 0, left: 0, overflow: 'hidden',
    backgroundColor: c.glass,
    borderTopRightRadius: 28, borderBottomRightRadius: 28,
    borderRightWidth: 1.5, borderColor: c.glassEdge,
  },
}));
