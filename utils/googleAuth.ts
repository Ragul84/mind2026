// Google sign-in for MindGains (Supabase).
//
// 1) Native, fully in-app (Android/iOS dev or store builds): Android's own Google account sheet via
//    @react-native-google-signin, then `supabase.auth.signInWithIdToken`. No browser, no website.
// 2) Fallback (Expo Go / web / native module missing): the old browser flow — ask Supabase for the
//    OAuth URL, open it with expo-web-browser, turn the redirect into a session.
//
// The Google client SECRET lives only in the Supabase dashboard. The web client ID below is public.

import { Platform } from 'react-native';
import * as WebBrowser from 'expo-web-browser';
import * as Linking from 'expo-linking';
import { supabase } from '@/utils/supabaseService';

// Lets the auth session close cleanly if the app was backgrounded mid-flow.
WebBrowser.maybeCompleteAuthSession();

// OAuth "Web application" client used by Supabase's Google provider. The ID token must be issued
// for this client (its audience) so Supabase accepts it.
const GOOGLE_WEB_CLIENT_ID =
  process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID || '599557471393-fp4m54e1f5vsf53ur2j2r04sqsgk1eqj.apps.googleusercontent.com';

export type GoogleSignInResult = { ok: boolean; cancelled?: boolean; error?: string };

// Loaded lazily: in Expo Go the native module is absent and importing it would throw.
let native: any | null | undefined;
function nativeGoogle(): any | null {
  if (native !== undefined) return native;
  native = null;
  if (Platform.OS === 'web') return native;
  try {
    const mod = require('@react-native-google-signin/google-signin');
    mod.GoogleSignin.configure({ webClientId: GOOGLE_WEB_CLIENT_ID, scopes: ['email', 'profile'] });
    native = mod;
  } catch {
    native = null;
  }
  return native;
}

async function signInNative(mod: any): Promise<GoogleSignInResult> {
  const { GoogleSignin, statusCodes, isErrorWithCode } = mod;
  try {
    if (Platform.OS === 'android') await GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true });
    const res = await GoogleSignin.signIn();
    if (res?.type === 'cancelled') return { ok: false, cancelled: true };
    const idToken = res?.data?.idToken;
    if (!idToken) return { ok: false, error: 'Google did not return an ID token.' };
    const { error } = await supabase.auth.signInWithIdToken({ provider: 'google', token: idToken });
    if (error) return { ok: false, error: error.message };
    return { ok: true };
  } catch (e: any) {
    if (isErrorWithCode?.(e)) {
      if (e.code === statusCodes.SIGN_IN_CANCELLED) return { ok: false, cancelled: true };
      if (e.code === statusCodes.IN_PROGRESS) return { ok: false, error: 'Sign-in already in progress.' };
      if (e.code === statusCodes.PLAY_SERVICES_NOT_AVAILABLE) return { ok: false, error: 'Google Play services is not available on this device.' };
    }
    return { ok: false, error: e?.message || 'Google sign-in failed.' };
  }
}

function parseParams(url: string): URLSearchParams {
  // Tokens can arrive in the fragment (#access_token=...) or the query (?code=...).
  const hash = url.includes('#') ? url.split('#')[1] : '';
  const query = url.includes('?') ? url.split('?')[1].split('#')[0] : '';
  return new URLSearchParams(hash || query);
}

async function signInBrowser(): Promise<GoogleSignInResult> {
  try {
    // exp://…/--/auth-callback in Expo Go, mindgains://auth-callback in a build.
    const redirectTo = Linking.createURL('auth-callback');
    const { data, error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo, skipBrowserRedirect: true },
    });
    if (error) return { ok: false, error: error.message };
    if (!data?.url) return { ok: false, error: 'Could not start Google sign-in.' };

    const result = await WebBrowser.openAuthSessionAsync(data.url, redirectTo);
    if (result.type === 'cancel' || result.type === 'dismiss') return { ok: false, cancelled: true };
    if (result.type !== 'success' || !result.url) return { ok: false, error: 'Sign-in was not completed.' };

    const params = parseParams(result.url);
    const access_token = params.get('access_token');
    const refresh_token = params.get('refresh_token');
    const code = params.get('code');
    const oauthError = params.get('error_description') || params.get('error');
    if (oauthError) return { ok: false, error: oauthError };

    if (access_token && refresh_token) {
      const { error: sErr } = await supabase.auth.setSession({ access_token, refresh_token });
      if (sErr) return { ok: false, error: sErr.message };
      return { ok: true };
    }
    if (code) {
      const { error: cErr } = await supabase.auth.exchangeCodeForSession(code);
      if (cErr) return { ok: false, error: cErr.message };
      return { ok: true };
    }
    return { ok: false, error: 'No session was returned from Google.' };
  } catch (e: any) {
    return { ok: false, error: e?.message || 'Google sign-in failed.' };
  }
}

export async function signInWithGoogle(): Promise<GoogleSignInResult> {
  const mod = nativeGoogle();
  return mod ? signInNative(mod) : signInBrowser();
}

/** Call on app sign-out so the next "Continue with Google" shows the account picker again. */
export async function signOutGoogle(): Promise<void> {
  try { await nativeGoogle()?.GoogleSignin.signOut(); } catch {}
}
