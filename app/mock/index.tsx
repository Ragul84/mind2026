import { useEffect } from 'react';
import { View, ActivityIndicator } from 'react-native';
import { useRouter } from 'expo-router';

/** Legacy /mock entry — students now use Test Series as the single name. */
export default function MockListRedirect() {
  const router = useRouter();
  useEffect(() => {
    router.replace('/test-series');
  }, [router]);
  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: '#FFFFFF' }}>
      <ActivityIndicator color="#0F766E" />
    </View>
  );
}
