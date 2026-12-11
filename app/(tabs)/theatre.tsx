// Theatre tab route. The Theatre itself is rendered by <TheatreHost> in app/(tabs)/_layout.tsx and kept alive there,
// because the tab bar switches tabs with router.replace (which would otherwise destroy and reload the Theatre every time).
// This screen is only a transparent placeholder underneath it.
import React from 'react';
import { View } from 'react-native';

export default function TheatreTab() {
  return <View style={{ flex: 1, backgroundColor: '#F8FAFC' }} />;
}
