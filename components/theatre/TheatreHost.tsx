// The Theatre tab's content, kept alive by the (tabs) layout so switching tabs never reloads it.
// Mounted the first time the student opens the Theatre, then only hidden/shown. While hidden the page is told it is
// "away": video muted, no free-minute ticks or duo heartbeats (see window.__mgSetAway in play/theatre/index.html).
//
// The Theatre page (mindgains.ai/play/theatre) is app-only. The app hands its Supabase session to the page so the
// student is already signed in. The app stays the ONLY token refresher; the page runs with autoRefreshToken off in app
// mode. Two refreshers on one refresh token trip Supabase's reuse detection and would sign the app out.
import React, { useEffect, useRef, useState } from 'react';
import { BackHandler, Platform, StyleSheet, Text, Pressable, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { WebView } from 'react-native-webview';
import { useRouter } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import * as Haptics from 'expo-haptics';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { supabase } from '@/utils/supabaseService';
import { signInWithGoogle } from '@/utils/googleAuth';
import UnifiedLoader from '@/components/ui/UnifiedLoader';

// Native Theatre is built but not switched on for everyone yet: set EXPO_PUBLIC_NATIVE_THEATRE=1 for a test build.
const NATIVE_THEATRE = process.env.EXPO_PUBLIC_NATIVE_THEATRE === '1';

const THEATRE_URL = 'https://mindgains.ai/play/theatre/?app=1';
const STORAGE_KEY = 'sb-yuntwerxahgmaoduxvqc-auth-token';
// The page never sees the real refresh token: it gets the short-lived access token plus this placeholder.
const APP_MANAGED = 'app-managed';
type Sess = { access_token: string; refresh_token: string; expires_at?: number; expires_in?: number; token_type?: string; user?: any } | null;
const forPage = (s: Sess) => (s ? { ...s, refresh_token: APP_MANAGED } : null);

// Runs before the page's scripts: app mode, the session, and the account name/email for the seat set-up.
function bootScript(s: Sess) {
  const p = forPage(s);
  const seed = p ? `try{localStorage.setItem(${JSON.stringify(STORAGE_KEY)},${JSON.stringify(JSON.stringify(p))})}catch(e){}` : '';
  const meta = s?.user?.user_metadata || {};
  const who = { name: meta.full_name || meta.name || '', email: s?.user?.email || '' };
  return `window.__MG_APP=1;window.__MG_WHO=${JSON.stringify(who)};${seed};true;`;
}

export default function TheatreHost({ active, dock }: { active: boolean; dock: number }) {
  if (NATIVE_THEATRE) {
    // loaded only when switched on, so three.js / expo-gl never load for the web Theatre
    const NativeTheatre = require('@/components/theatre/NativeTheatre').default;
    return <View style={[StyleSheet.absoluteFill, !active && styles.hidden]}><NativeTheatre bottomInset={dock} /></View>;
  }
  return <WebTheatre active={active} dock={dock} />;
}

function WebTheatre({ active, dock }: { active: boolean; dock: number }) {
  const web = useRef<WebView>(null);
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [session, setSession] = useState<Sess | undefined>(undefined);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const canGoBack = useRef(false);

  // current session, and push every refresh / sign-out into the page
  useEffect(() => {
    let alive = true;
    supabase.auth.getSession().then(({ data }) => { if (alive) setSession((data.session as Sess) || null); });
    const { data: sub } = supabase.auth.onAuthStateChange((_e, s) => {
      const next = (s as Sess) || null;
      web.current?.injectJavaScript(`window.__mgSetSession&&window.__mgSetSession(${JSON.stringify(next ? { access_token: next.access_token, refresh_token: APP_MANAGED } : null)});true;`);
    });
    return () => { alive = false; sub.subscription.unsubscribe(); };
  }, []);

  // one loader only: ours stays up until the page says the hall is ready (fallback 15 s)
  useEffect(() => { if (!loading) return; const id = setTimeout(() => setLoading(false), 15000); return () => clearTimeout(id); }, [loading]);

  // tell the page when the student leaves / returns to the Theatre tab
  useEffect(() => { web.current?.injectJavaScript(`window.__mgSetAway&&window.__mgSetAway(${!active});true;`); }, [active]);

  // Android back button: step back inside the theatre first (e.g. out of a batch room), only while it's on screen
  useEffect(() => {
    if (Platform.OS !== 'android' || !active) return;
    const h = BackHandler.addEventListener('hardwareBackPress', () => { if (canGoBack.current) { web.current?.goBack(); return true; } return false; });
    return () => h.remove();
  }, [active]);

  return (
    <View style={[styles.fill, { paddingTop: insets.top, paddingBottom: dock }, !active && styles.hidden]} pointerEvents={active ? 'auto' : 'none'}>
      {session !== undefined && (
        <WebView
          ref={web}
          source={{ uri: THEATRE_URL }}
          injectedJavaScriptBeforeContentLoaded={bootScript(session)}
          javaScriptEnabled
          domStorageEnabled
          allowsInlineMediaPlayback
          mediaPlaybackRequiresUserAction={false}
          allowsFullscreenVideo
          setSupportMultipleWindows={false}
          originWhitelist={['https://*']}
          onNavigationStateChange={(n) => { canGoBack.current = n.canGoBack; }}
          onMessage={async (e) => {
            let m: { type?: string; url?: string; pro?: boolean } = {};
            try { m = JSON.parse(e.nativeEvent.data); } catch { return; }
            if (m.type === 'ready') setLoading(false);
            if (m.type === 'login') { const r = await signInWithGoogle(); if (!r.ok && !r.cancelled && r.error) web.current?.injectJavaScript(`alert(${JSON.stringify('Sign-in failed: ' + r.error)});true;`); }
            if (m.type === 'logout') await supabase.auth.signOut();
            // Pro anywhere in the theatre = the app's subscription screen; other pages open in an in-app browser
            if (m.type === 'open' && m.url) { Haptics.selectionAsync().catch(() => {}); if (m.pro) router.push('/subscription' as any); else await WebBrowser.openBrowserAsync(m.url); }
          }}
          onError={() => { setFailed(true); setLoading(false); }}
          style={styles.web}
        />
      )}
      {(loading || session === undefined) && !failed && <View style={styles.cover}><UnifiedLoader context="general" message="Opening Orbit…" /></View>}
      {failed && (
        <View style={styles.cover}>
          <View style={styles.failIcon}><Text style={styles.failEmoji}>📡</Text></View>
          <Text style={styles.coverH}>Couldn't reach Orbit</Text>
          <Text style={styles.coverT}>Check your connection and try again.</Text>
          <Pressable style={({ pressed }) => [styles.retry, pressed && { transform: [{ translateY: 2 }] }]} onPress={() => { setFailed(false); setLoading(true); web.current?.reload(); }}>
            <LinearGradient colors={['#19D3C6', '#0F766E']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.retryG}><Text style={styles.retryT}>Try again</Text></LinearGradient>
          </Pressable>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { ...StyleSheet.absoluteFillObject, backgroundColor: '#F8FAFC' },
  hidden: { opacity: 0, zIndex: -1 },
  web: { flex: 1, backgroundColor: '#F8FAFC' },
  cover: { ...StyleSheet.absoluteFillObject, backgroundColor: '#F8FAFC', alignItems: 'center', justifyContent: 'center', gap: 10, padding: 24 },
  coverH: { fontFamily: 'Poppins-SemiBold', fontSize: 20, color: '#0F172A', textAlign: 'center', marginTop: 4 },
  coverT: { fontFamily: 'Inter-Medium', color: '#64748B', fontSize: 14, textAlign: 'center' },
  failIcon: { width: 72, height: 72, borderRadius: 36, backgroundColor: '#E6FAF7', alignItems: 'center', justifyContent: 'center' },
  failEmoji: { fontSize: 30 },
  retry: { marginTop: 8, borderRadius: 16, overflow: 'hidden' },
  retryG: { paddingHorizontal: 28, paddingVertical: 13 },
  retryT: { fontFamily: 'Poppins-SemiBold', color: '#FFFFFF', fontSize: 15 },
});
