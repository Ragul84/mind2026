import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { router } from 'expo-router';
import { supabase } from '@/utils/supabaseService';

const HANDLE = 'mindgains_ai';
type Status = { connected: boolean; username?: string; today?: number; limit?: number; tier?: string; trial?: boolean; trialUsed?: number | null; trialSize?: number; proLimit?: number };

// Link Instagram by public comment: the student comments "@mindgains_ai link <code>"
// on any post, the bot links their username to this account and replies.
export default function ConnectInstagramScreen() {
  const [state, setState] = useState<'loading' | 'signin' | 'code' | 'connected' | 'error'>('loading');
  const [status, setStatus] = useState<Status | null>(null);
  // Free: a lifetime trial of replies per Instagram account (linking doesn't reset it); Pro: a daily limit.
  const [plan, setPlan] = useState({ trialSize: 10, proLimit: 50 });
  const [code, setCode] = useState('');
  const [copied, setCopied] = useState(false);
  const [message, setMessage] = useState('');
  const poll = useRef<ReturnType<typeof setInterval> | null>(null);

  const checkStatus = useCallback(async () => {
    const { data } = await supabase.functions.invoke('instagram-account');
    if (data?.trialSize || data?.proLimit) setPlan({ trialSize: data.trialSize ?? 10, proLimit: data.proLimit ?? 50 });
    if (data?.connected) { setStatus(data); setState('connected'); if (poll.current) clearInterval(poll.current); return true; }
    return false;
  }, []);

  const newCode = useCallback(async () => {
    setState('loading');
    const { data, error } = await supabase.functions.invoke('instagram-account', { body: { action: 'create_code' } });
    if (error || !data?.code) { setMessage(data?.error || 'Could not create a code. Try again.'); setState('error'); return; }
    setCode(data.code); setCopied(false); setState('code');
    // Watch for the bot to link us after the comment is posted.
    if (poll.current) clearInterval(poll.current);
    poll.current = setInterval(() => { void checkStatus(); }, 5000);
  }, [checkStatus]);

  useEffect(() => {
    (async () => {
      const { data: auth } = await supabase.auth.getUser();
      if (!auth.user) { setState('signin'); return; }
      if (!(await checkStatus())) await newCode();
    })();
    return () => { if (poll.current) clearInterval(poll.current); };
  }, [checkStatus, newCode]);

  const comment = `@${HANDLE} link ${code}`;
  const copy = async () => { await Clipboard.setStringAsync(comment); setCopied(true); };
  const disconnect = async () => {
    await supabase.functions.invoke('instagram-account', { body: { action: 'disconnect' } });
    setStatus(null); await newCode();
  };

  return <View style={styles.page}>
    <View style={styles.card}>
      <Text style={styles.title}>{state === 'connected' ? 'Instagram connected ✓' : 'Connect Instagram'}</Text>
      {state === 'loading' && <ActivityIndicator size="large" color="#00D4C7" />}
      {state === 'signin' && <>
        <Text style={styles.copy}>Sign in to MindGains to link your Instagram. Everyone gets {plan.trialSize} free replies from @{HANDLE} in total; with MindGains Pro you get {plan.proLimit} a day.</Text>
        <Pressable style={styles.button} onPress={() => router.replace('/auth')}><Text style={styles.buttonText}>Sign in</Text></Pressable>
      </>}
      {state === 'code' && <>
        <Text style={styles.copy}>Comment this on any Instagram post:</Text>
        <Pressable onPress={copy} style={styles.codeBox}><Text style={styles.code}>{comment}</Text></Pressable>
        <Pressable style={styles.button} onPress={copy}><Text style={styles.buttonText}>{copied ? 'Copied ✓' : 'Copy comment'}</Text></Pressable>
        <Pressable style={styles.ghost} onPress={() => Linking.openURL(`https://www.instagram.com/${HANDLE}/`)}><Text style={styles.ghostText}>Open @{HANDLE} on Instagram</Text></Pressable>
        <Text style={styles.small}>{`Linking lets your Pro plan's ${plan.proLimit} answers a day work on Instagram. Free accounts get ${plan.trialSize} replies in total; linking doesn't reset them.`}</Text>
        <Text style={styles.small}>Your account must be public. The code works once and expires in 30 minutes. This page updates by itself when you're linked.</Text>
      </>}
      {state === 'connected' && status && <>
        <Text style={styles.copy}>@{status.username} is linked to your MindGains account.</Text>
        {status.trial
          ? <Text style={styles.stat}>{status.trialUsed ?? 0}/{status.trialSize ?? plan.trialSize} free replies used · Free plan</Text>
          : <Text style={styles.stat}>{status.today ?? 0}/{status.limit} answers today · {status.tier} plan</Text>}
        {status.trial && <Pressable style={styles.ghost} onPress={() => router.push('/subscription')}><Text style={styles.ghostText}>Go Pro for {status.proLimit ?? plan.proLimit} answers a day</Text></Pressable>}
        <Text style={styles.small}>Tag @{HANDLE} under any Reel and ask "will this come in the exam?"</Text>
        <Pressable style={styles.button} onPress={() => router.replace('/(tabs)/profile')}><Text style={styles.buttonText}>Done</Text></Pressable>
        <Pressable style={styles.ghost} onPress={disconnect}><Text style={styles.ghostText}>Disconnect</Text></Pressable>
      </>}
      {state === 'error' && <>
        <Text style={styles.copy}>{message}</Text>
        <Pressable style={styles.button} onPress={newCode}><Text style={styles.buttonText}>Try again</Text></Pressable>
      </>}
    </View>
  </View>;
}

const styles = StyleSheet.create({
  page: { flex: 1, justifyContent: 'center', padding: 24, backgroundColor: '#071A2B' },
  card: { gap: 14, padding: 26, borderRadius: 24, backgroundColor: '#102D45', alignItems: 'center' },
  title: { color: '#fff', fontSize: 24, fontWeight: '700', textAlign: 'center' },
  copy: { color: '#C7D9E8', fontSize: 16, lineHeight: 23, textAlign: 'center' },
  codeBox: { alignSelf: 'stretch', paddingVertical: 16, paddingHorizontal: 12, borderRadius: 14, borderWidth: 1.5, borderColor: '#00D4C7', borderStyle: 'dashed', backgroundColor: 'rgba(0,212,199,0.08)' },
  code: { color: '#fff', fontSize: 20, fontWeight: '700', textAlign: 'center', letterSpacing: 0.5 },
  stat: { color: '#00D4C7', fontSize: 15, fontWeight: '600', textAlign: 'center' },
  small: { color: '#8FA8BD', fontSize: 13, lineHeight: 19, textAlign: 'center' },
  button: { alignSelf: 'stretch', alignItems: 'center', paddingVertical: 14, backgroundColor: '#00BFAF', borderRadius: 12 },
  buttonText: { color: '#04202B', fontWeight: '700', fontSize: 15 },
  ghost: { paddingVertical: 8 },
  ghostText: { color: '#C7D9E8', fontWeight: '600', textDecorationLine: 'underline' },
});
