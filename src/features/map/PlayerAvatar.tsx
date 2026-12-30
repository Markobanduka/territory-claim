import { StyleSheet, View, type ViewStyle } from 'react-native';
import Animated, { useAnimatedStyle, useReducedMotion, type CSSAnimationKeyframes, type SharedValue } from 'react-native-reanimated';
import Svg, { Circle, Defs, Ellipse, LinearGradient, Path, Stop } from 'react-native-svg';

import { Mascot } from '@/components/Mascot';
import { BRUSH_RADIUS_M } from '@/features/walk/paint';
import { usePalette } from '@/features/settings/darkMode';
import { colors } from '@/theme';
import { metresPerPoint, type CameraView } from './followCamera';

const DISC = 200; // drawn size; scaled to true ground size below
const FOX = 104;

const step: CSSAnimationKeyframes<ViewStyle> = {
  '0%': { transform: [{ translateY: 0 }, { rotate: '-3deg' }] },
  '50%': { transform: [{ translateY: -7 }, { rotate: '0deg' }] },
  '100%': { transform: [{ translateY: 0 }, { rotate: '3deg' }] },
};
const ripple: CSSAnimationKeyframes<ViewStyle> = {
  '0%': { opacity: 0.7, transform: [{ scale: 0.35 }] },
  '70%': { opacity: 0, transform: [{ scale: 1 }] },
  '100%': { opacity: 0, transform: [{ scale: 1 }] },
};

type Props = {
  view: SharedValue<CameraView>;
  /** Compass direction the phone points, or null while unknown. */
  facing: SharedValue<number | null>;
  walking: boolean;
};

/**
 * Brush standing in their 20 m circle. The camera is always centred on the player, so this is
 * drawn at a fixed screen point over the map instead of being a map marker that could lag.
 */
export function PlayerAvatar({ view, facing, walking }: Props) {
  const still = useReducedMotion();
  const { paint } = usePalette();

  const ground = useAnimatedStyle(() => {
    const { center, zoom, pitch } = view.get();
    const scale = (2 * BRUSH_RADIUS_M) / metresPerPoint(center[1], zoom) / DISC;
    return { transform: [{ scaleX: scale }, { scaleY: scale * Math.cos((pitch * Math.PI) / 180) }] };
  });
  const beam = useAnimatedStyle(() => {
    const direction = facing.get();
    return { opacity: direction === null ? 0 : 1, transform: [{ rotate: `${(direction ?? 0) - view.get().bearing}deg` }] };
  });
  const fox = useAnimatedStyle(() => ({ transform: [{ scale: Math.min(1.25, Math.max(0.6, 1 + (view.get().zoom - 17.8) * 0.28)) }] }));

  return (
    <View pointerEvents="none" style={styles.spot}>
      <Animated.View style={[styles.disc, ground]}>
        <Svg width={DISC} height={DISC} style={styles.fill}>
          <Circle cx={DISC / 2} cy={DISC / 2} r={DISC / 2 - 3} fill={paint} fillOpacity={0.2} stroke={paint} strokeWidth={5} />
        </Svg>
        {!still && (
          <Animated.View style={[styles.fill, { animationName: ripple, animationDuration: '2.8s', animationIterationCount: 'infinite', animationTimingFunction: 'ease-out' }]}>
            <Svg width={DISC} height={DISC}><Circle cx={DISC / 2} cy={DISC / 2} r={DISC / 2 - 4} fill="none" stroke={colors.paintLight} strokeWidth={5} /></Svg>
          </Animated.View>
        )}
        <Animated.View style={[styles.fill, beam]}>
          <Svg width={DISC} height={DISC}>
            <Defs>
              <LinearGradient id="beam" x1="0" y1="1" x2="0" y2="0">
                <Stop offset="0" stopColor={paint} stopOpacity={0.75} />
                <Stop offset="1" stopColor={paint} stopOpacity={0} />
              </LinearGradient>
            </Defs>
            <Path d="M100 100 L62 8 A100 100 0 0 1 138 8 Z" fill="url(#beam)" />
          </Svg>
        </Animated.View>
      </Animated.View>
      <Animated.View style={[styles.fox, fox]}>
        <Svg width={FOX} height={24} style={styles.shadow}><Ellipse cx={FOX * 0.47} cy={12} rx={30} ry={8} fill={colors.ink} fillOpacity={0.28} /></Svg>
        <Animated.View
          style={walking && !still && {
            transformOrigin: '50% 100%', animationName: step, animationDuration: '0.32s',
            animationIterationCount: 'infinite', animationDirection: 'alternate', animationTimingFunction: 'ease-in-out',
          }}>
          <Mascot pose="stand" height={FOX} />
        </Animated.View>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  // Zero-sized: everything hangs off the exact ground point.
  spot: { position: 'absolute', left: '50%', width: 0, height: 0 },
  fill: { position: 'absolute', top: 0, left: 0 },
  disc: { position: 'absolute', left: -DISC / 2, top: -DISC / 2, width: DISC, height: DISC },
  fox: { position: 'absolute', left: -FOX * 0.45, bottom: -4, transformOrigin: '46% 97%' },
  shadow: { position: 'absolute', bottom: -9, left: -4 },
});
