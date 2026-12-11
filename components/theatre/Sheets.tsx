// Native Theatre sheets: timetable, weak-chapters report, batch rooms, profile editor. App design system.
import React, { useEffect, useMemo, useState } from 'react';
import { View, Text, StyleSheet, Pressable, ScrollView, TextInput, ActivityIndicator, Share } from 'react-native';
import { MotiView } from 'moti';
import { LinearGradient } from 'expo-linear-gradient';
import { X, Lock, Crown, Users, Flame, Copy, Play, Pause, LogIn, RotateCcw, Share2 } from 'lucide-react-native';
import type { Duo } from '@/services/theatre/useTheatreLive';
import type { Block } from '@/services/theatre/schedule';
import * as Haptics from 'expo-haptics';
import { NowPlaying, mins } from '@/services/theatre/schedule';
import { getReport, Report, getMyRooms, RoomsMine, createRoom, getProfile, saveProfile, Profile } from '@/services/theatre/api';

const T = { ink: '#0F172A', ink2: '#475569', muted: '#64748B', line: '#E7EEF4', bg: '#F8FAFC', teal: '#14B8A6', tealD: '#0F766E', tealSoft: '#E6FAF7', red: '#EF4444', amber: '#F59E0B' };

export function SheetFrame({ title, onClose, bottom, children, height = '62%' }: { title: string; onClose: () => void; bottom: number; children: React.ReactNode; height?: `${number}%` }) {
  return (
    <View style={S.dim}>
      <Pressable style={{ flex: 1 }} onPress={onClose} />
      <MotiView from={{ translateY: 500 }} animate={{ translateY: 0 }} transition={{ type: 'spring', damping: 20, stiffness: 180 }} style={[S.sheet, { height, paddingBottom: bottom + 14 }]}>
        <View style={S.grab} />
        <View style={S.head}><Text style={S.title}>{title}</Text><Pressable onPress={onClose} style={S.close}><X size={18} color={T.ink} /></Pressable></View>
        {children}
      </MotiView>
    </View>
  );
}

function Cta({ label, onPress, busy, disabled }: { label: string; onPress: () => void; busy?: boolean; disabled?: boolean }) {
  return (
    <Pressable disabled={busy || disabled} onPress={() => { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {}); onPress(); }} style={[S.cta, disabled && { opacity: 0.5 }]}>
      <LinearGradient colors={['#19D3C6', '#0F766E']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={S.ctaG}>
        {busy ? <ActivityIndicator color="#fff" /> : <Text style={S.ctaT}>{label}</Text>}
      </LinearGradient>
    </Pressable>
  );
}

// ---------- Timetable ----------
export function TimetableSheet({ now, onClose, bottom, isPro, onReplay }: { now: NowPlaying | null; onClose: () => void; bottom: number; isPro: boolean; onReplay: (b: Block) => void }) {
  const m = useMemo(() => { const d = new Date(Date.now() + 5.5 * 3600e3); return d.getUTCHours() * 60 + d.getUTCMinutes(); }, []);
  return (
    <SheetFrame title="Today in Orbit" onClose={onClose} bottom={bottom}>
      {now && <Text style={S.sub}>{now.subject} day · {now.hallName}</Text>}
      <ScrollView contentContainerStyle={{ gap: 8, paddingBottom: 10 }}>
        {(now?.list || []).map((b, i) => {
          const on = b === now?.block, past = !on && mins(b.from) < m, canReplay = past && !!b.videos?.length;
          return (
            <View key={`${b.from}-${i}`} style={[S.slot, on && S.slotOn, past && !canReplay && { opacity: 0.55 }]}>
              <Text style={[S.slotTime, on && { color: '#fff', backgroundColor: T.red }]}>{on ? 'NOW' : b.from}</Text>
              <Text style={[S.slotT, on && { color: T.tealD }]} numberOfLines={2}>{b.premiere ? '⭐ ' : ''}{b.block}</Text>
              {canReplay && (
                <Pressable onPress={() => onReplay(b)} style={S.replay}>
                  {isPro ? <RotateCcw size={13} color={T.tealD} /> : <Lock size={13} color={T.amber} />}
                  <Text style={[S.replayT, !isPro && { color: '#92400E' }]}>Replay</Text>
                </Pressable>
              )}
            </View>
          );
        })}
      </ScrollView>
    </SheetFrame>
  );
}

// ---------- Weak chapters ----------
export function ReportSheet({ onClose, bottom, onPro }: { onClose: () => void; bottom: number; onPro: () => void }) {
  const [r, setR] = useState<Report | null>(null), [err, setErr] = useState<string | null>(null);
  useEffect(() => { getReport().then(setR).catch((e) => setErr(e.status === 401 ? 'signin' : 'error')); }, []);
  return (
    <SheetFrame title="My weak chapters" onClose={onClose} bottom={bottom}>
      {!r && !err && <ActivityIndicator color={T.teal} style={{ marginTop: 30 }} />}
      {err && <Text style={S.empty}>{err === 'signin' ? 'Sign in and every live-quiz answer is tracked by chapter.' : "Couldn't load your report. Try again in a bit."}</Text>}
      {r && (
        <ScrollView contentContainerStyle={{ gap: 10, paddingBottom: 10 }}>
          <View style={S.statRow}>
            <View style={S.stat}><Text style={S.statV}>{r.total}</Text><Text style={S.statL}>live answers</Text></View>
            <View style={S.stat}><Text style={S.statV}>{r.pct}%</Text><Text style={S.statL}>accuracy</Text></View>
          </View>
          {r.weak.length ? <Text style={S.sec}>REVISE FIRST</Text> : <Text style={S.empty}>Answer a few live questions to find your weak spots.</Text>}
          {r.weak.map((w) => (
            <View key={w.chapter} style={S.weak}>
              <View style={{ flex: 1 }}><Text style={S.weakT}>{w.chapter}</Text><Text style={S.weakS}>{w.n} answers · {w.s}s avg</Text></View>
              <Text style={[S.weakP, { color: w.pct < 50 ? T.red : T.tealD }]}>{w.pct}%</Text>
            </View>
          ))}
          {!r.pro && r.locked > 0 && (
            <Pressable onPress={onPro} style={S.locked}><Lock size={15} color={T.amber} /><Text style={S.lockedT}>{r.locked} more chapters in your full report · Go Pro</Text></Pressable>
          )}
        </ScrollView>
      )}
    </SheetFrame>
  );
}

// ---------- Batch rooms ----------
export function RoomsSheet({ onClose, bottom, onPro, onEnter }: { onClose: () => void; bottom: number; onPro: () => void; onEnter: (code: string, name: string) => void }) {
  const [d, setD] = useState<RoomsMine | null>(null), [err, setErr] = useState<string | null>(null);
  const [name, setName] = useState(''), [busy, setBusy] = useState(false);
  const load = () => getMyRooms().then(setD).catch((e) => setErr(e.status === 401 ? 'signin' : 'error'));
  useEffect(() => { load(); }, []);
  const share = (code: string, nm: string) => Share.share({ message: `Join my study batch "${nm}" in MindGains Orbit: https://mindgains.ai/play/theatre/?room=${code}` }).catch(() => {});
  return (
    <SheetFrame title="Batch rooms" onClose={onClose} bottom={bottom} height="68%">
      <Text style={S.sub}>Your own private Orbit for friends, classmates or a tuition class.</Text>
      {!d && !err && <ActivityIndicator color={T.teal} style={{ marginTop: 30 }} />}
      {err === 'signin' && <Text style={S.empty}>Sign in to create or join a batch room.</Text>}
      {err === 'error' && <Text style={S.empty}>Couldn't load your rooms.</Text>}
      {d && (
        <ScrollView contentContainerStyle={{ gap: 10, paddingBottom: 10 }}>
          {d.rooms.map((r) => (
            <View key={r.code} style={S.room}>
              <View style={S.roomIcon}><Users size={18} color={T.tealD} /></View>
              <View style={{ flex: 1 }}>
                <Text style={S.roomT}>{r.name}{r.mine ? '' : ' · member'}</Text>
                <Text style={S.roomS}>{r.members} members · <Flame size={11} color={T.amber} /> {r.streak}-day streak{r.rank ? ` · #${r.rank} this week` : ''}</Text>
              </View>
              <Pressable onPress={() => share(r.code, r.name)} style={S.iconBtn}><Share2 size={16} color={T.tealD} /></Pressable>
              <Pressable onPress={() => onEnter(r.code, r.name)} style={[S.iconBtn, { backgroundColor: T.tealD }]}><LogIn size={16} color="#fff" /></Pressable>
            </View>
          ))}
          {!d.rooms.length && <Text style={S.empty}>No rooms yet.</Text>}
          {d.pro ? (
            <View style={{ gap: 8, marginTop: 6 }}>
              <TextInput value={name} onChangeText={setName} placeholder="Name your batch (e.g. Group 2 Warriors)" placeholderTextColor="#94A3B8" maxLength={40} style={S.input} />
              <Cta label="Create a room" busy={busy} disabled={!name.trim()} onPress={async () => { setBusy(true); try { const r = await createRoom(name.trim()); setName(''); await load(); share(r.code, r.name); } catch (e: any) { setErr(null); alert(e.message); } setBusy(false); }} />
              <Text style={S.hint}>Pro includes {d.limits.rooms} rooms with up to {d.limits.members} members each.</Text>
            </View>
          ) : (
            <Pressable onPress={onPro} style={S.locked}><Crown size={15} color={T.amber} /><Text style={S.lockedT}>Creating batch rooms is a Pro feature · Go Pro</Text></Pressable>
          )}
        </ScrollView>
      )}
    </SheetFrame>
  );
}

// ---------- Profile / character ----------
const GENDERS: { k: Profile['gender']; l: string }[] = [{ k: 'm', l: 'Male' }, { k: 'f', l: 'Female' }, { k: 'n', l: 'Prefer not to say' }];
const OUTFITS = ['Casual', 'Topper', 'Swag', 'Sporty', 'Traditional', 'Pro'];
const HAIRS = ['Short', 'Side', 'Curly', 'Styled'];
const SKINS = ['#FCE3CC', '#F5CBA7', '#E8B48A', '#D49A6A', '#B07A4F', '#8A5A3B'];
const COLORS = ['#E53935', '#FB8C00', '#FDD835', '#43A047', '#00ACC1', '#1E88E5', '#8E24AA', '#EC407A', '#14B8A6'];

export function ProfileSheet({ onClose, bottom, isPro, onSaved }: { onClose: () => void; bottom: number; isPro: boolean; onSaved: (p: Profile) => void }) {
  const [p, setP] = useState<Profile>({ name: '', gender: 'n', state: '', color: 5, avatar: 0, skin: 1, hair: 0, outfit: 0 });
  const [loaded, setLoaded] = useState(false), [busy, setBusy] = useState(false), [msg, setMsg] = useState<string | null>(null);
  useEffect(() => { getProfile().then((r) => { if (r.profile) setP({ ...p, ...r.profile }); }).catch(() => {}).finally(() => setLoaded(true)); }, []);
  const set = (k: keyof Profile, v: any) => { Haptics.selectionAsync().catch(() => {}); setP((x) => ({ ...x, [k]: v })); };
  const ok = p.name.trim().length >= 2;
  return (
    <SheetFrame title="Set up your seat" onClose={onClose} bottom={bottom} height="58%">
      {!loaded ? <ActivityIndicator color={T.teal} style={{ marginTop: 30 }} /> : (
        <ScrollView contentContainerStyle={{ gap: 14, paddingBottom: 12 }} keyboardShouldPersistTaps="handled">
          <Field label="NAME"><TextInput value={p.name} onChangeText={(v) => set('name', v)} maxLength={20} placeholder="Your name" placeholderTextColor="#94A3B8" style={S.input} /></Field>
          <Field label="I AM"><Chips items={GENDERS.map((g) => g.l)} on={GENDERS.findIndex((g) => g.k === p.gender)} onPick={(i) => set('gender', GENDERS[i].k)} /></Field>
          <Field label="COLOUR"><Dots colors={COLORS} on={p.color} onPick={(i) => set('color', i)} /></Field>
          {msg && <Text style={S.hint}>{msg}</Text>}
          <Cta label="Save" busy={busy} disabled={!ok} onPress={async () => { setBusy(true); try { const r = await saveProfile({ ...p, name: p.name.trim() }); if (r.profile) { onSaved(r.profile); onClose(); } else setMsg('Check your name and try again.'); } catch (e: any) { setMsg(e.status === 401 ? 'Sign in to save your seat.' : "Couldn't save. Try again."); } setBusy(false); }} />
        </ScrollView>
      )}
    </SheetFrame>
  );
}

// ---------- Duo streak ----------
export function DuoSheet({ duo, code, seated, onInvite, onLeave, onClose, bottom }: { duo: Duo; code: string | null; seated: boolean; onInvite: () => void; onLeave: () => void; onClose: () => void; bottom: number }) {
  return (
    <SheetFrame title="Duo streak" onClose={onClose} bottom={bottom} height="58%">
      {duo ? (
        <View style={{ gap: 12 }}>
          <View style={S.duoHero}>
            <Flame size={34} color={duo.done ? T.amber : '#CBD5E1'} />
            <Text style={S.duoN}>{duo.n} day{duo.n === 1 ? '' : 's'}</Text>
            <Text style={S.duoS}>with {duo.pn || 'your partner'} · best {duo.best}</Text>
          </View>
          <Text style={S.sec}>TODAY · {duo.need} MIN EACH</Text>
          {[['You', duo.my], [duo.pn || 'Partner', duo.pm]].map(([who, mn]) => (
            <View key={String(who)} style={{ gap: 6 }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}><Text style={S.weakT}>{who}</Text><Text style={S.weakS}>{Math.min(Number(mn), duo.need)} / {duo.need} min</Text></View>
              <View style={S.bar}><View style={[S.barFill, { width: `${Math.min(100, (Number(mn) / Math.max(1, duo.need)) * 100)}%` }]} /></View>
            </View>
          ))}
          <Text style={S.hint}>{duo.done ? 'Both done today. The flame is lit 🔥' : `${Math.max(0, Math.round(duo.left / 3600))}h left today. Sit in the hall to add minutes.`}</Text>
          <Pressable onPress={onLeave} style={S.ghost}><Text style={S.ghostT}>Leave this streak</Text></Pressable>
        </View>
      ) : (
        <View style={{ gap: 12 }}>
          <Text style={S.sub}>Study 20 minutes each, every day, with one friend. Miss a day and the flame goes out.</Text>
          <View style={S.duoStep}><Text style={S.duoStepN}>1</Text><Text style={S.duoStepT}>{seated ? 'You are seated.' : 'Take a seat in the hall first.'} Tap the seat of someone you know to send them a Duo request.</Text></View>
          <View style={S.duoStep}><Text style={S.duoStepN}>2</Text><Text style={S.duoStepT}>Or get an invite code to share with a friend.</Text></View>
          {code && <View style={S.codeBox}><Text style={S.codeT}>{code}</Text></View>}
          <Cta label={code ? 'Share invite code' : 'Get my invite code'} onPress={() => (code ? Share.share({ message: `Start a Duo study streak with me in MindGains Orbit. Code: ${code}` }).catch(() => {}) : onInvite())} />
        </View>
      )}
    </SheetFrame>
  );
}

// ---------- Study receipt ----------
export function ReceiptSheet({ name, stats, rank, subject, onClose, bottom }: { name: string; stats: { answered: number; right: number; startedAt: number }; rank: { rank: number; of: number; pts: number } | null; subject: string; onClose: () => void; bottom: number }) {
  const minsIn = Math.max(1, Math.round((Date.now() - stats.startedAt) / 60000));
  const acc = stats.answered ? Math.round((stats.right / stats.answered) * 100) : 0;
  const date = new Date().toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
  const rows: [string, string][] = [['Studied', `${minsIn} min`], ['Subject', subject || 'Live class'], ['Live questions', `${stats.answered}`], ['Right answers', `${stats.right} (${acc}%)`], ...(rank && rank.rank ? [['Tonight\u2019s rank', `#${rank.rank} of ${rank.of}`] as [string, string]] : [])];
  const text = `🧾 My MindGains Orbit study receipt · ${date}\n${rows.map(([k, v]) => `${k}: ${v}`).join('\n')}\nStudy live with me: https://mindgains.ai/play/theatre/`;
  return (
    <SheetFrame title="Study receipt" onClose={onClose} bottom={bottom} height="64%">
      <View style={S.receipt}>
        <Text style={S.rcK}>MINDGAINS ORBIT</Text>
        <Text style={S.rcName}>{name}</Text>
        <Text style={S.rcDate}>{date}</Text>
        <View style={S.rcRule} />
        {rows.map(([k, v]) => (<View key={k} style={S.rcRow}><Text style={S.rcL}>{k}</Text><Text style={S.rcV}>{v}</Text></View>))}
        <View style={S.rcRule} />
        <Text style={S.rcFoot}>Thank you for studying today ✦</Text>
      </View>
      <Cta label="Share my receipt" onPress={() => Share.share({ message: text }).catch(() => {})} />
    </SheetFrame>
  );
}

// ---------- Batch room host: screen video ----------
const ytId = (s: string) => { const m = s.trim().match(/(?:youtu\.be\/|v=|\/shorts\/|\/live\/|\/embed\/)([\w-]{11})/) || s.trim().match(/^([\w-]{11})$/); return m ? m[1] : null; };
export function HostVideoSheet({ playing, hasVideo, onSet, onPlay, onPause, onClose, bottom }: { playing: boolean; hasVideo: boolean; onSet: (v: string, title: string) => void; onPlay: () => void; onPause: () => void; onClose: () => void; bottom: number }) {
  const [link, setLink] = useState(''), [title, setTitle] = useState('');
  const id = ytId(link);
  return (
    <SheetFrame title="Screen video" onClose={onClose} bottom={bottom} height="56%">
      <Text style={S.sub}>Put any YouTube class on the room's screen. Everyone in the room watches it in sync.</Text>
      <View style={{ gap: 10 }}>
        <TextInput value={link} onChangeText={setLink} placeholder="Paste a YouTube link" placeholderTextColor="#94A3B8" autoCapitalize="none" style={S.input} />
        <TextInput value={title} onChangeText={setTitle} placeholder="Title (optional)" placeholderTextColor="#94A3B8" maxLength={80} style={S.input} />
        <Cta label="Put it on screen" disabled={!id} onPress={() => { if (id) { onSet(id, title.trim()); setLink(''); setTitle(''); } }} />
        {hasVideo && (
          <Pressable onPress={playing ? onPause : onPlay} style={S.ghost}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>{playing ? <Pause size={16} color={T.tealD} /> : <Play size={16} color={T.tealD} />}<Text style={S.ghostT}>{playing ? 'Pause for everyone' : 'Play for everyone'}</Text></View>
          </Pressable>
        )}
      </View>
    </SheetFrame>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) { return <View style={{ gap: 7 }}><Text style={S.sec}>{label}</Text>{children}</View>; }
function Chips({ items, on, onPick }: { items: string[]; on: number; onPick: (i: number) => void }) {
  return <View style={S.chips}>{items.map((t, i) => <Pressable key={t} onPress={() => onPick(i)} style={[S.chip, i === on && S.chipOn]}><Text style={[S.chipT, i === on && { color: '#fff' }]}>{t}</Text></Pressable>)}</View>;
}
function Dots({ colors, on, onPick }: { colors: string[]; on: number; onPick: (i: number) => void }) {
  return <View style={S.chips}>{colors.map((c, i) => <Pressable key={c} onPress={() => onPick(i)} style={[S.dot, { backgroundColor: c }, i === on && S.dotOn]} />)}</View>;
}

const S = StyleSheet.create({
  dim: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(15,23,42,0.35)', justifyContent: 'flex-end' },
  replay: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 10, height: 30, borderRadius: 999, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: T.line },
  replayT: { fontFamily: 'Inter-SemiBold', fontSize: 12, color: T.tealD },
  duoHero: { alignItems: 'center', gap: 4, padding: 16, borderRadius: 20, backgroundColor: '#FFFBEB', borderWidth: 1, borderColor: '#FDE68A' },
  duoN: { fontFamily: 'Poppins-SemiBold', fontSize: 26, color: T.ink },
  duoS: { fontFamily: 'Inter-Medium', fontSize: 13, color: T.ink2 },
  bar: { height: 8, borderRadius: 4, backgroundColor: '#E2E8F0', overflow: 'hidden' },
  barFill: { height: '100%', backgroundColor: T.amber, borderRadius: 4 },
  ghost: { height: 48, borderRadius: 14, borderWidth: 1.5, borderColor: '#E2E8F0', alignItems: 'center', justifyContent: 'center' },
  ghostT: { fontFamily: 'Poppins-SemiBold', fontSize: 14, color: T.tealD },
  duoStep: { flexDirection: 'row', gap: 10, alignItems: 'flex-start', padding: 12, borderRadius: 14, backgroundColor: T.bg, borderWidth: 1, borderColor: T.line },
  duoStepN: { width: 24, height: 24, borderRadius: 12, backgroundColor: T.tealSoft, textAlign: 'center', lineHeight: 24, fontFamily: 'Poppins-SemiBold', fontSize: 12, color: T.tealD, overflow: 'hidden' },
  duoStepT: { flex: 1, fontFamily: 'Inter-Medium', fontSize: 13.5, lineHeight: 19, color: T.ink2 },
  codeBox: { alignSelf: 'center', paddingHorizontal: 22, paddingVertical: 10, borderRadius: 14, backgroundColor: T.tealSoft },
  codeT: { fontFamily: 'Poppins-SemiBold', fontSize: 22, letterSpacing: 4, color: T.tealD },
  receipt: { backgroundColor: '#FFFFFF', borderRadius: 18, borderWidth: 1, borderColor: T.line, borderStyle: 'dashed', padding: 16, marginBottom: 14 },
  rcK: { fontFamily: 'Inter-SemiBold', fontSize: 11, letterSpacing: 1.4, color: T.tealD, textAlign: 'center' },
  rcName: { fontFamily: 'Poppins-SemiBold', fontSize: 18, color: T.ink, textAlign: 'center', marginTop: 6 },
  rcDate: { fontFamily: 'Inter-Medium', fontSize: 12, color: T.muted, textAlign: 'center' },
  rcRule: { height: 1, borderTopWidth: 1, borderColor: '#CBD5E1', borderStyle: 'dashed', marginVertical: 12 },
  rcRow: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 4 },
  rcL: { fontFamily: 'Inter-Medium', fontSize: 13.5, color: T.ink2 },
  rcV: { fontFamily: 'Poppins-SemiBold', fontSize: 13.5, color: T.ink },
  rcFoot: { fontFamily: 'Inter-Medium', fontSize: 12, color: T.muted, textAlign: 'center' },
  sheet: { backgroundColor: '#FFFFFF', borderTopLeftRadius: 26, borderTopRightRadius: 26, paddingHorizontal: 16, paddingTop: 8 },
  grab: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: '#E2E8F0', marginBottom: 8 },
  head: { flexDirection: 'row', alignItems: 'center', marginBottom: 6 },
  title: { flex: 1, fontFamily: 'Poppins-SemiBold', fontSize: 19, color: T.ink },
  close: { width: 34, height: 34, borderRadius: 17, backgroundColor: '#F1F5F9', alignItems: 'center', justifyContent: 'center' },
  sub: { fontFamily: 'Inter-Medium', fontSize: 13, color: T.muted, marginBottom: 12 },
  empty: { fontFamily: 'Inter-Medium', fontSize: 13.5, color: T.muted, textAlign: 'center', paddingVertical: 20 },
  hint: { fontFamily: 'Inter-Medium', fontSize: 12, color: T.muted, textAlign: 'center' },
  sec: { fontFamily: 'Inter-SemiBold', fontSize: 11, letterSpacing: 0.8, color: T.muted },
  slot: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, borderRadius: 14, backgroundColor: T.bg, borderWidth: 1, borderColor: T.line },
  slotOn: { backgroundColor: T.tealSoft, borderColor: '#99F6E4' },
  slotTime: { minWidth: 48, textAlign: 'center', fontFamily: 'Poppins-SemiBold', fontSize: 12.5, color: T.ink2, borderRadius: 8, paddingVertical: 3, overflow: 'hidden' },
  slotT: { flex: 1, fontFamily: 'Inter-SemiBold', fontSize: 14, color: T.ink },
  statRow: { flexDirection: 'row', gap: 10 },
  stat: { flex: 1, backgroundColor: T.tealSoft, borderRadius: 16, padding: 14, alignItems: 'center' },
  statV: { fontFamily: 'Poppins-SemiBold', fontSize: 22, color: T.tealD },
  statL: { fontFamily: 'Inter-Medium', fontSize: 12, color: T.ink2 },
  weak: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, borderRadius: 14, backgroundColor: T.bg, borderWidth: 1, borderColor: T.line },
  weakT: { fontFamily: 'Inter-SemiBold', fontSize: 14, color: T.ink },
  weakS: { fontFamily: 'Inter-Medium', fontSize: 11.5, color: T.muted, marginTop: 2 },
  weakP: { fontFamily: 'Poppins-SemiBold', fontSize: 16 },
  locked: { flexDirection: 'row', alignItems: 'center', gap: 8, padding: 12, borderRadius: 14, backgroundColor: '#FFFBEB', borderWidth: 1, borderColor: '#FDE68A' },
  lockedT: { flex: 1, fontFamily: 'Inter-SemiBold', fontSize: 13, color: '#92400E' },
  room: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, borderRadius: 16, backgroundColor: T.bg, borderWidth: 1, borderColor: T.line },
  roomIcon: { width: 40, height: 40, borderRadius: 12, backgroundColor: T.tealSoft, alignItems: 'center', justifyContent: 'center' },
  roomT: { fontFamily: 'Inter-SemiBold', fontSize: 14.5, color: T.ink },
  roomS: { fontFamily: 'Inter-Medium', fontSize: 12, color: T.muted, marginTop: 2 },
  iconBtn: { width: 38, height: 38, borderRadius: 12, backgroundColor: T.tealSoft, alignItems: 'center', justifyContent: 'center' },
  input: { height: 48, borderRadius: 14, borderWidth: 1.5, borderColor: '#E2E8F0', backgroundColor: '#FFFFFF', paddingHorizontal: 14, fontFamily: 'Inter-Medium', fontSize: 15, color: T.ink },
  cta: { borderRadius: 16, overflow: 'hidden' },
  ctaG: { height: 52, alignItems: 'center', justifyContent: 'center' },
  ctaT: { fontFamily: 'Poppins-SemiBold', fontSize: 15, color: '#FFFFFF' },
  avatarCard: { height: 130, borderRadius: 18, backgroundColor: T.tealSoft, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: T.line },
  avatarHead: { width: 44, height: 44, borderRadius: 22, borderWidth: 3, borderColor: '#fff' },
  avatarBody: { width: 64, height: 34, borderTopLeftRadius: 24, borderTopRightRadius: 24, marginTop: -4 },
  avatarName: { fontFamily: 'Poppins-SemiBold', fontSize: 13, color: T.tealD, marginTop: 6 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { paddingHorizontal: 14, height: 38, borderRadius: 12, backgroundColor: '#F1F5F9', borderWidth: 1, borderColor: '#E2E8F0', justifyContent: 'center' },
  chipOn: { backgroundColor: T.tealD, borderColor: T.tealD },
  chipT: { fontFamily: 'Inter-SemiBold', fontSize: 13, color: T.ink },
  dot: { width: 34, height: 34, borderRadius: 17, borderWidth: 3, borderColor: '#fff' },
  dotOn: { borderColor: T.teal, transform: [{ scale: 1.1 }] },
});
