// Android draws apps edge-to-edge, so the system navigation bar is see-through and scrolling content shows
// behind it. Quiz Hub / PYQ / Test Series solved this with a solid strip under the nav bar; this applies the
// same fix to every other light, scrolling screen from one place (tab screens have the tab bar; dark and
// full-bleed screens like lessons, sprint and onboarding are left alone on purpose).
import React from 'react';
import { Platform, View } from 'react-native';
import { usePathname } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

// route pattern ('*' = one dynamic segment) -> that screen's own background, so the strip blends in
const GUARDED: [string, string][] = [
  ['/study-plan', '#FFFFFF'],
  ['/adaptive-recovery/*', '#F5F8F7'],
  ['/recovery/*', '#F6F9FC'],
  ['/mastery', '#F6F9FC'],
  ['/answer-eval', '#FFFFFF'],
  ['/daily-mission/reader', '#F8FAFC'],
  ['/knowledge-heist', '#F8FAFC'],
  ['/mock/*', '#FFFFFF'],
  ['/profile-setup', '#F8FAFC'],
  ['/pyq/paper', '#FFFFFF'],
  ['/quiz-hub/configure', '#FFFFFF'],
  ['/quiz-hub/create', '#F8FAFC'],
  ['/quiz-hub/dashboard', '#F8FAFC'],
  ['/quiz-rooms', '#FFFFFF'],
  ['/quiz-rooms/create', '#F8FAFC'],
  ['/quiz-rooms/dashboard/*', '#F8FAFC'],
  ['/quiz-rooms/*', '#F8FAFC'],
  ['/quiz/mistakes', '#F8FAFC'],
  ['/quiz/reader', '#FFFFFF'],
  ['/quiz/revise', '#F8FAFC'],
  ['/test-series/review/*', '#F7FAFC'],
  ['/test-series/runner/*', '#FFFFFF'],
];

const match = (pattern: string, path: string) => {
  const a = pattern.split('/').filter(Boolean), b = path.split('/').filter(Boolean);
  return a.length === b.length && a.every((seg, i) => seg === '*' || seg === b[i]);
};

export default function NavBarGuard() {
  const pathname = usePathname();
  const insets = useSafeAreaInsets();
  if (Platform.OS !== 'android' || insets.bottom <= 0) return null;
  const hit = GUARDED.find(([p]) => match(p, pathname || ''));
  if (!hit) return null;
  return (
    <View
      pointerEvents="none"
      style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: insets.bottom, backgroundColor: hit[1], zIndex: 9999, elevation: 9999 }}
    />
  );
}
