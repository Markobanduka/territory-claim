import Svg, { Path } from 'react-native-svg';

// assets/gem.png and gem-found.png, on the map, are this same drawing.
const NEW = { top: '#FFB3D6', left: '#FF7DB8', middle: '#F0479A', right: '#C42277', edge: '#FFFFFF' };
const FOUND = { top: '#E9E4F2', left: '#D9D2E8', middle: '#BDB4D3', right: '#A198BC', edge: '#FFFFFF' };

export function Gem({ size = 28, faded = false }: { size?: number; faded?: boolean }) {
  const c = faded ? FOUND : NEW;
  return (
    <Svg width={size} height={size} viewBox="0 0 32 32" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Path d="M9 4 H23 L30 12 L16 29 L2 12 Z" fill={c.middle} stroke={c.edge} strokeWidth={3} strokeLinejoin="round" />
      <Path d="M9 4 L2 12 H10.5 L16 4 Z M23 4 L30 12 H21.5 L16 4 Z" fill={c.left} />
      <Path d="M16 4 L21.5 12 H10.5 Z" fill={c.top} />
      <Path d="M30 12 H21.5 L16 29 Z" fill={c.right} />
      <Path d="M2 12 H10.5 L16 29 Z" fill={c.left} />
    </Svg>
  );
}
