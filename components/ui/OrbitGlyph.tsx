// The Orbit mark ("The Seat"): a ring with one learner taking their place on it. The ring opens
// where the dot sits, so it reads cleanly on any background. Same weight as the other tab icons.
import React from 'react';
import Svg, { Circle } from 'react-native-svg';

const R = 8;
const C = 2 * Math.PI * R; // ~50.27
const GAP = 7; // ring opening around the dot
const DOT_DEG = -40; // upper right

export default function OrbitGlyph({ size = 22, color }: { size?: number; color: string }) {
  const t = (DOT_DEG * Math.PI) / 180;
  const startDeg = DOT_DEG + (GAP / 2 / C) * 360; // dash begins just after the opening
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Circle
        cx={12} cy={12} r={R} fill="none" stroke={color} strokeWidth={2.2} strokeLinecap="round"
        strokeDasharray={`${C - GAP} ${GAP}`} transform={`rotate(${startDeg} 12 12)`}
      />
      <Circle cx={12 + R * Math.cos(t)} cy={12 + R * Math.sin(t)} r={2.4} fill={color} />
    </Svg>
  );
}
