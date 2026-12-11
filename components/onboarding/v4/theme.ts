// First-run v4 tokens — derived strictly from DESIGN.md / theme/v2026-tokens.ts.
// Milky-white surfaces, one teal accent, soft milky shadows, Poppins + Inter.
import { Platform } from 'react-native';
import { V2026 } from '@/theme/v2026-tokens';

const C = V2026.colors;

export const NX = {
  bg: C.background,
  surface: C.surface,
  text: C.text,
  muted: C.textMuted,
  faint: C.textFaint,
  primary: C.primary,
  primaryDeep: C.primaryDeep,
  primaryInk: '#087F78', // small teal text on white, AA
  ctaTo: '#22B8F0', // accepted gradient variant (DESIGN.md › Primary button)
  tint: '#EAFBFA', // pale teal wash for hero tiles
  tint2: '#D3F3F1',
  error: C.error,
  success: '#16A34A',
  border: C.border,
  line: '#EEF2F6',
} as const;

export const R = V2026.radius; // sm 12 · md 20 · lg 28 · xl 36 · full

export const FONT = {
  display: 'Poppins-Bold',
  semi: 'Poppins-SemiBold',
  body: 'Inter-Regular',
  bodyMed: 'Inter-Medium',
  bodySemi: 'Inter-SemiBold',
} as const;

// Android elevation draws hard boxes during transforms; keep shadows iOS/web,
// give Android a whisper of elevation only on static surfaces.
export const SHADOW = Platform.OS === 'android' ? { elevation: 2 } : V2026.shadows.milky;
export const SHADOW_PRIMARY = Platform.OS === 'android' ? {} : V2026.shadows.primary;
