import { StyleSheet, View, type ViewStyle } from 'react-native';
import Animated, { useReducedMotion, type CSSAnimationKeyframes } from 'react-native-reanimated';
import Svg, { Circle, ClipPath, Defs, Ellipse, G, Path } from 'react-native-svg';

import { colors as c } from '@/theme';

/**
 * Brush, the fox who paints the map with their tail. Drawn in layers so the tail, head and
 * eyelids move independently. Use `peek` where a panel edge can hide the body.
 */
export type MascotPose = 'wave' | 'peek' | 'cheer' | 'stand';
export type MascotMood = 'happy' | 'worried';

type Props = {
  pose?: MascotPose;
  mood?: MascotMood;
  /** Rendered height in points. */
  height: number;
  /** Where the eyes point, from -1 (left) to 1 (right). */
  gaze?: number;
};

type Keyframes = CSSAnimationKeyframes<ViewStyle>;

const W = 280;
const FULL_H = 288;
const PEEK_H = 172;

const sway: Keyframes = {
  from: { transform: [{ rotate: '-4deg' }] },
  to: { transform: [{ rotate: '7deg' }] },
};
const breathe: Keyframes = {
  from: { transform: [{ translateY: 0 }] },
  to: { transform: [{ translateY: '0.9%' }] },
};
const greet: Keyframes = {
  from: { transform: [{ rotate: '-7deg' }] },
  to: { transform: [{ rotate: '12deg' }] },
};
const blink: Keyframes = {
  '0%': { opacity: 0 }, '94%': { opacity: 0 }, '95%': { opacity: 1 }, '98%': { opacity: 1 }, '99%': { opacity: 0 }, '100%': { opacity: 0 },
};

const loop = (animationName: Keyframes, animationDuration: string) => ({
  animationName,
  animationDuration,
  animationIterationCount: 'infinite' as const,
  animationDirection: 'alternate' as const,
  animationTimingFunction: 'ease-in-out' as const,
});

export function Mascot({ pose = 'wave', mood = 'happy', height, gaze = 0 }: Props) {
  const still = useReducedMotion();
  const peek = pose === 'peek';
  const viewH = peek ? PEEK_H : FULL_H;
  const width = (height * W) / viewH;
  const layer = { width, height: (width * FULL_H) / W };
  const art = { ...layer, viewBox: `0 0 ${W} ${FULL_H}` };
  const look = Math.max(-1, Math.min(1, gaze)) * 4;

  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel="Brush, a fox with a paint-dipped tail"
      style={{ width, height, overflow: peek ? 'hidden' : 'visible' }}>
      {!peek && (
        <>
          <Animated.View style={[styles.layer, layer, { transformOrigin: '56% 82%' }, !still && loop(sway, '1.6s')]}>
            <Svg {...art}><Tail /></Svg>
          </Animated.View>
          <View style={[styles.layer, layer]}>
            <Svg {...art}><Body pose={pose} /></Svg>
          </View>
          {pose !== 'stand' && (
            <Animated.View style={[styles.layer, layer, { transformOrigin: '34% 70%' }, !still && loop(greet, '0.7s')]}>
              <Svg {...art}><RaisedArm /></Svg>
            </Animated.View>
          )}
        </>
      )}
      <Animated.View style={[styles.layer, layer, !still && loop(breathe, '1.8s')]}>
        <Svg {...art} style={styles.layer}><Head mood={mood} look={look} closed={pose === 'cheer'} /></Svg>
        {!still && pose !== 'cheer' && (
          <Animated.View
            style={[styles.layer, layer, { opacity: 0, animationName: blink, animationDuration: '4.2s', animationIterationCount: 'infinite' }]}>
            <Svg {...art}><Lids /></Svg>
          </Animated.View>
        )}
      </Animated.View>
      {peek && (
        <Svg {...art} style={styles.layer}>
          {[58, 198].map((x) => (
            <G key={x} transform={`translate(${x} 0)`}>
              <Path d="M-20 176 C-22 156 -14 148 2 148 C18 148 26 156 24 176 Z" fill={c.foxInk} />
              <Path d="M-5 160 V172 M9 160 V172" stroke="#6B3A33" strokeWidth={3} strokeLinecap="round" />
            </G>
          ))}
        </Svg>
      )}
    </View>
  );
}

const TAIL = 'M150 246 C190 262 238 250 257 212 C272 180 266 140 243 110 C237 102 228 105 227 115 C224 146 216 164 198 180 C180 196 160 206 148 216 Z';

function Tail() {
  return (
    <>
      <Defs><ClipPath id="tail"><Path d={TAIL} /></ClipPath></Defs>
      <Path d={TAIL} fill={c.fox} />
      <G clipPath="url(#tail)">
        <Path d="M150 262 C206 262 250 240 262 190 L280 260 Z" fill={c.foxDark} />
        <Path d="M190 90 H280 V166 C273 158 267 174 258 170 C250 166 247 180 238 174 C230 168 226 172 220 160 C214 150 204 154 190 140 Z" fill={c.paint} />
        <Path d="M238 118 C246 134 250 148 249 160" stroke={c.paintLight} strokeWidth={6} strokeLinecap="round" fill="none" />
      </G>
      <Path d="M263 180 C267 188 269 192 269 196 A6 6 0 0 1 257 196 C257 192 259 188 263 180 Z" fill={c.paint} />
    </>
  );
}

function Body({ pose }: { pose: MascotPose }) {
  return (
    <>
      <Path d="M104 236 V262 M150 236 V262" stroke={c.foxInk} strokeWidth={20} strokeLinecap="round" />
      {['translate(0 0)', 'translate(254 0) scale(-1 1)'].map((side) => (
        <G key={side} transform={side}>
          <Path d="M91 250 H117 V268 C120 270 120 284 116 284 H84 C76 284 78 270 91 268 Z" fill={c.boot} />
          <Path d="M79 279 H118" stroke={c.bootDark} strokeWidth={5} strokeLinecap="round" />
          <Path d="M91 253 H117" stroke={c.bootDark} strokeWidth={5} strokeLinecap="round" />
        </G>
      ))}
      <Path d="M100 160 C84 184 80 218 86 240 C98 250 156 250 168 240 C174 218 170 184 154 160 Z" fill={c.fox} />
      <Path d="M127 172 C108 184 104 216 110 236 C118 242 136 242 144 236 C150 216 146 184 127 172 Z" fill={c.cream} />
      <Path d="M102 172 C98 192 98 212 100 232 M152 172 C156 192 156 212 154 232" stroke={c.ink} strokeWidth={8} strokeLinecap="round" fill="none" />
      {pose === 'cheer' ? <G transform="translate(254 0) scale(-1 1)"><RaisedArm /></G> : <RestingArm />}
      {pose === 'stand' && <G transform="translate(254 0) scale(-1 1)"><RestingArm /></G>}
    </>
  );
}

function RestingArm() {
  return (
    <>
      <Path d="M158 186 C172 196 176 208 174 220" stroke={c.foxDark} strokeWidth={18} strokeLinecap="round" fill="none" />
      <Circle cx={173} cy={223} r={11} fill={c.foxInk} />
    </>
  );
}

function RaisedArm() {
  return (
    <>
      <Path d="M97 190 C76 194 56 184 44 168" stroke={c.fox} strokeWidth={18} strokeLinecap="round" fill="none" />
      <Path d="M50 176 L41 163" stroke={c.foxInk} strokeWidth={21} strokeLinecap="round" />
    </>
  );
}

const HEAD = 'M127 38 C176 38 205 66 211 100 L226 122 L209 127 L212 143 L194 144 C176 164 152 174 127 174 C102 174 78 164 60 144 L42 143 L45 127 L28 122 L43 100 C49 66 78 38 127 38 Z';

function Head({ mood, look, closed }: { mood: MascotMood; look: number; closed: boolean }) {
  return (
    <>
      <Defs><ClipPath id="head"><Path d={HEAD} /></ClipPath></Defs>
      {[1, -1].map((side) => (
        <G key={side} transform={side === 1 ? undefined : 'translate(254 0) scale(-1 1)'}>
          <Path d="M50 92 C36 62 32 30 38 10 C40 2 49 1 55 7 C76 22 96 36 108 48 Z" fill={c.fox} />
          <Path d="M36 38 C35 27 36 17 38 10 C40 2 49 1 55 7 C64 14 73 20 81 26 C66 24 50 28 36 38 Z" fill={c.foxInk} />
          <Path d="M56 80 C48 62 46 48 48 38 C60 42 76 50 86 58 Z" fill={c.cream} />
        </G>
      ))}
      <Path d={HEAD} fill={c.fox} />
      <G clipPath="url(#head)">
        <Path d="M127 122 C112 98 66 92 20 122 V180 H234 V122 C188 92 142 98 127 122 Z" fill={c.cream} />
        <Path d="M127 34 C120 50 120 70 127 86 C134 70 134 50 127 34 Z" fill={c.foxDark} />
        <Path d="M172 133 C177 128 186 129 189 135 C193 142 186 147 180 144 C173 146 168 139 172 133 Z" fill={c.paint} />
      </G>
      {closed ? (
        <Path d="M78 112 C84 100 98 100 104 112 M150 112 C156 100 170 100 176 112" stroke={c.foxInk} strokeWidth={6} strokeLinecap="round" fill="none" />
      ) : (
        <>
          {[91, 163].map((x) => (
            <G key={x}>
              <Ellipse cx={x + look} cy={108} rx={11} ry={14} fill={c.foxInk} />
              <Circle cx={x + 4 + look * 1.3} cy={102} r={4.2} fill={c.white} />
            </G>
          ))}
        </>
      )}
      <Path
        d={mood === 'worried' ? 'M76 88 L98 80 M178 88 L156 80' : 'M78 82 C84 76 94 76 99 80 M176 82 C170 76 160 76 155 80'}
        stroke={c.foxInk} strokeWidth={6} strokeLinecap="round" fill="none"
      />
      <Path d="M114 126 C114 119 140 119 140 126 C140 134 132 140 127 140 C122 140 114 134 114 126 Z" fill={c.foxInk} />
      {mood === 'worried' ? (
        <Path d="M116 157 C120 150 134 150 138 157" stroke={c.foxInk} strokeWidth={4.5} strokeLinecap="round" fill="none" />
      ) : closed ? (
        <Path d="M108 146 C116 150 138 150 146 146 C146 162 138 168 127 168 C116 168 108 162 108 146 Z" fill={c.foxInk} />
      ) : (
        <Path d="M127 140 V147 M107 146 C110 156 122 156 127 147 C132 156 144 156 147 146" stroke={c.foxInk} strokeWidth={4.5} strokeLinecap="round" fill="none" />
      )}
    </>
  );
}

function Lids() {
  return (
    <>
      {[91, 163].map((x) => (
        <G key={x}>
          <Ellipse cx={x} cy={108} rx={17} ry={17} fill={c.fox} />
          <Path d={`M${x - 11} 110 C${x - 6} 117 ${x + 6} 117 ${x + 11} 110`} stroke={c.foxInk} strokeWidth={5} strokeLinecap="round" fill="none" />
        </G>
      ))}
    </>
  );
}

const styles = StyleSheet.create({ layer: { position: 'absolute', top: 0, left: 0 } });
