// Circle lives in Home's header now (it left the tab bar): one stylish round logo button
// (teal gradient disc + the Circle "users" icon), with a red badge for unread Circle updates.
// Fails quietly so the header never breaks.
import React, { useCallback, useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { FontAwesome5 } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useFocusEffect, useRouter } from 'expo-router';
import { CircleService } from '@/utils/circleService';
import { V2026 } from '@/theme/v2026-tokens';

export default function CircleHeaderBubbles() {
  const router = useRouter();
  const [unread, setUnread] = useState(0);

  useFocusEffect(useCallback(() => {
    let live = true;
    CircleService.notifications(30)
      .then((notes) => { if (live) setUnread(notes.filter((n) => !n.read_at).length); })
      .catch(() => {});
    return () => { live = false; };
  }, []));

  const label = unread ? `Circle, ${unread} new update${unread > 1 ? 's' : ''}` : 'Circle';

  return (
    <TouchableOpacity onPress={() => router.push('/circle' as any)} activeOpacity={0.7} style={styles.glass} accessibilityRole="button" accessibilityLabel={label}>
      <LinearGradient colors={['#2DD4BF', '#0F766E']} style={styles.iconCircle}>
        <FontAwesome5 name="users" size={15} color="#FFFFFF" solid />
      </LinearGradient>
      {unread ? <View style={styles.badge}><Text style={styles.badgeText}>{unread > 9 ? '9+' : unread}</Text></View> : null}
    </TouchableOpacity>
  );
}

// Same shape language as the streak/XP bar next to it (Enhanced3DXPBar): 52px white glass, hairline border,
// milky shadow, and a 28px gradient icon disc.
const styles = StyleSheet.create({
  glass: { width: 52, height: 52, borderRadius: 26, alignItems: 'center', justifyContent: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.85)', borderWidth: 1, borderColor: 'rgba(0, 0, 0, 0.05)', ...V2026.shadows.milky },
  iconCircle: { width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center',
    elevation: 2, shadowColor: '#000', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.1, shadowRadius: 4 },
  badge: { position: 'absolute', top: 2, right: 2, minWidth: 17, height: 17, borderRadius: 9, paddingHorizontal: 3, backgroundColor: '#EF4444', borderWidth: 1.5, borderColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center' },
  badgeText: { color: '#FFFFFF', fontSize: 9, fontFamily: 'Inter-SemiBold' },
});
