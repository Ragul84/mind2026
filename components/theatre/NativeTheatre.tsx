// Native MindGains Theatre: 3D hall + synced video + live room (seats, chat, reactions, MIGA quiz, top 5, free time / Pro).
// Talks to the same Cloudflare TheatreHall as the web Theatre (services/theatre/*). App design system throughout.
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { View, Text, StyleSheet, Pressable, TextInput, FlatList, KeyboardAvoidingView, Platform, Share, ActivityIndicator } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MotiView, AnimatePresence } from 'moti';
import { useRouter } from 'expo-router';
import { useIsFocused } from '@react-navigation/native';
import { LinearGradient } from 'expo-linear-gradient';
import { MessageCircle, Trophy, Armchair, Video, UserPlus, Volume2, VolumeX, X, Send, Crown, Clock, LayoutGrid, CalendarDays, BarChart3, Users, UserCog, Flame, ReceiptText, LogOut, Play, Pause, Link2 } from 'lucide-react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { TimetableSheet, ReportSheet, RoomsSheet, ProfileSheet, SheetFrame, DuoSheet, ReceiptSheet, HostVideoSheet } from './Sheets';
import * as Haptics from 'expo-haptics';
import Hall3D, { CameraView, ScreenRect } from './Hall3D';
import ScreenPlayer from './ScreenPlayer';
import { useTheatreLive, Target } from '@/services/theatre/useTheatreLive';
import { Hall, REACTIONS, reactionChar, ChatMsg } from '@/services/theatre/protocol';
import { loadSchedule, nowPlaying, NowPlaying } from '@/services/theatre/schedule';
import { useAuthContext } from '@/components/AuthProvider';
import { signInWithGoogle } from '@/utils/googleAuth';

const T = { ink: '#0F172A', ink2: '#475569', muted: '#64748B', line: '#E7EEF4', bg: '#F8FAFC', teal: '#14B8A6', tealD: '#0F766E', tealSoft: '#E6FAF7', red: '#EF4444', amber: '#F59E0B' };
const VIEW_ORDER: CameraView[] = ['hall', 'seat', 'front', 'balcony'];
const VIEW_LABEL: Record<CameraView, string> = { hall: 'Hall', seat: 'My seat', front: 'Front row', balcony: 'Balcony' };
const mmss = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

type Sheet = null | 'chat' | 'top' | 'wall' | 'more' | 'timetable' | 'report' | 'rooms' | 'profile' | 'duo' | 'receipt' | 'host';

export default function NativeTheatre({ bottomInset = 0 }: { bottomInset?: number }) {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const focused = useIsFocused();
  const { user } = useAuthContext() as any;
  const name = (user?.user_metadata?.full_name || user?.user_metadata?.name || '').split(' ')[0] || 'Guest';

  const [hall, setHall] = useState<Hall>('main');
  const [view, setView] = useState<CameraView>('hall');
  const [muted, setMuted] = useState(true);
  const [sheet, setSheet] = useState<Sheet>(null);
  const [rect, setRect] = useState<ScreenRect>({ x: 0, y: 0, w: 0, h: 0, visible: false });
  const [sched, setSched] = useState<Awaited<ReturnType<typeof loadSchedule>> | null>(null);
  const [now, setNow] = useState<NowPlaying | null>(null);
  const [startedAt, setStartedAt] = useState(Date.now());

  const [room, setRoom] = useState<{ code: string; name: string } | null>(null);
  const [replay, setReplay] = useState<{ videoId: string; startAt: number; startedAt: number; title: string } | null>(null);
  const [intro, setIntro] = useState(false);
  const target = useMemo<Target>(() => (room ? { kind: 'room', code: room.code } : { kind: 'hall', hall }), [room, hall]);
  const live = useTheatreLive(target, { name, pid: user?.id, active: focused });
  const s = live.state;

  // timetable -> what's on screen (recomputed every 15 s like the web hall)
  useEffect(() => { loadSchedule().then(setSched).catch(() => {}); }, []);
  useEffect(() => {
    if (!sched) return;
    const tick = () => {
      const np = nowPlaying(sched.tt, hall, sched.season, sched.news);
      setNow((prev) => { if (!prev || prev.videoId !== np.videoId) setStartedAt(Date.now() - 0); return prev && prev.videoId === np.videoId ? { ...np, startAt: prev.startAt } : np; });
    };
    tick(); const id = setInterval(tick, 15000); return () => clearInterval(id);
  }, [sched, hall]);

  useEffect(() => { AsyncStorage.getItem('theatre_intro_seen').then((v) => { if (!v) { setIntro(true); setView('balcony'); } }).catch(() => {}); }, []);
  const endIntro = () => { setIntro(false); setView('hall'); AsyncStorage.setItem('theatre_intro_seen', '1').catch(() => {}); };

  // what the screen shows: a room's shared video, a Pro replay, or the hall's live timetable
  const screen = room
    ? (s.play ? { videoId: s.play.v, startAt: s.play.pos, startedAt: s.play.receivedAt, playing: s.play.playing } : null)
    : replay ? { videoId: replay.videoId, startAt: replay.startAt, startedAt: replay.startedAt, playing: true }
      : now ? { videoId: now.videoId, startAt: now.startAt, startedAt, playing: true } : null;
  const host = !!room && (s.role === 'owner' || s.role === 'teacher');

  // the server walls us (signed out / free time used): open the sheet
  useEffect(() => { if (s.walled) setSheet('wall'); }, [s.walled]);
  useEffect(() => { if (s.notice) { const id = setTimeout(live.clearNotice, 2600); return () => clearTimeout(id); } }, [s.notice]);
  useEffect(() => { if (s.quiz) Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {}); }, [s.quiz?.qid]);

  const cycleView = () => { Haptics.selectionAsync().catch(() => {}); setView((v) => VIEW_ORDER[(VIEW_ORDER.indexOf(v) + 1) % VIEW_ORDER.length]); };
  const sit = (seat: string) => { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {}); live.sit(seat); setView('seat'); };
  const invite = () => Share.share({ message: `Study live with me in MindGains Orbit 🪐 https://mindgains.ai/play/theatre/${user?.id ? `?ref=${user.id}` : ''}` }).catch(() => {});
  const dockBottom = bottomInset + 10;

  return (
    <View style={styles.root}>
      <Hall3D view={view} seats={s.seats} pros={s.pros} looks={s.looks} mySeat={s.mySeat} onSit={sit} onTapTaken={(seat) => { if (!room) { Haptics.selectionAsync().catch(() => {}); live.duoAsk(seat); } }} onScreenRect={setRect} />
      {screen && !s.walled && !intro && <ScreenPlayer rect={rect} videoId={screen.videoId} startAt={screen.startAt} startedAtMs={screen.startedAt} playing={screen.playing} muted={muted} />}

      {/* header */}
      <View style={[styles.header, { top: insets.top + 8 }]}>
        <Pressable disabled={!!room} onPress={() => { Haptics.selectionAsync().catch(() => {}); setReplay(null); setHall((h) => (h === 'main' ? 'tnpsc' : 'main')); }} style={[styles.hallChip, !!room && { opacity: 0.4 }]}>
          <Text style={styles.hallChipT}>{hall === 'main' ? 'EN' : 'த'}</Text>
        </Pressable>
        <View style={{ flex: 1 }}>
          <Text style={styles.hTitle} numberOfLines={1}>{room ? room.name : 'Orbit'}</Text>
          <View style={styles.liveRow}><View style={[styles.liveDot, !s.connected && { backgroundColor: '#CBD5E1' }]} /><Text style={styles.liveT}>{s.connected ? `${s.count} studying live` : 'Connecting…'}</Text></View>
        </View>
        {!s.pro && s.freeLeft != null && <View style={styles.freeChip}><Clock size={12} color={T.tealD} /><Text style={styles.freeT}>{mmss(s.freeLeft)} free</Text></View>}
        {room && <Pressable onPress={() => { setRoom(null); setSheet(null); }} style={styles.iconBtn}><LogOut size={18} color={T.ink} /></Pressable>}
        <Pressable onPress={() => setMuted((m) => !m)} style={styles.iconBtn}>{muted ? <VolumeX size={18} color={T.ink} /> : <Volume2 size={18} color={T.ink} />}</Pressable>
      </View>

      {/* now showing */}
      {(room || replay || now) && (
        <View style={[styles.nowPill, { top: insets.top + 74 }]}>
          <View style={[styles.nowDot, (replay || (room && !s.play?.playing)) && { backgroundColor: T.amber }]} />
          <Text style={styles.nowT} numberOfLines={1}>{room ? (s.play ? s.play.title || 'Room video' : host ? 'Put a video on screen from More' : 'Waiting for the host to start') : replay ? `Replay · ${replay.title}` : now!.title}</Text>
          {!room && !replay && now?.episode && <Text style={styles.nowEp}>Ep {now.episode.no}</Text>}
          {replay && <Pressable onPress={() => setReplay(null)}><Text style={styles.nowEp}>Back to live</Text></Pressable>}
        </View>
      )}
      {!room && !replay && now?.next && <Text style={[styles.nextT, { top: insets.top + 110 }]}>Next · {now.next.block} at {now.next.from}</Text>}
      {room && s.locked && <Text style={[styles.nextT, { top: insets.top + 110 }]}>Quiz open · chat paused until everyone answers</Text>}

      {/* reactions floating up */}
      <AnimatePresence>
        {s.lastReact && (
          <MotiView key={s.lastReact.at} from={{ opacity: 0, translateY: 0, scale: 0.6 }} animate={{ opacity: 1, translateY: -140, scale: 1.2 }} exit={{ opacity: 0 }}
            transition={{ type: 'timing', duration: 1400 }} style={[styles.reactFloat, { bottom: dockBottom + 90 }]}>
            <Text style={{ fontSize: 30 }}>{reactionChar(s.lastReact.e)}</Text>
          </MotiView>
        )}
      </AnimatePresence>

      {/* notices */}
      <AnimatePresence>
        {s.notice && (
          <MotiView from={{ opacity: 0, translateY: -10 }} animate={{ opacity: 1, translateY: 0 }} exit={{ opacity: 0 }} style={[styles.toast, { top: insets.top + 140 }]}>
            <Text style={styles.toastT}>{s.notice}</Text>
          </MotiView>
        )}
      </AnimatePresence>

      {/* Sunday Rank Mock: the hall quiz pauses until it ends */}
      {s.pausedUntil && s.pausedUntil > Date.now() && !s.quiz && (
        <View style={[styles.pauseBanner, { top: insets.top + 132 }]}>
          <Text style={styles.pauseT}>Rank Mock in progress · live quiz resumes at {new Date(s.pausedUntil).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</Text>
        </View>
      )}

      {/* live quiz */}
      {s.quiz && <QuizCard quiz={s.quiz} reveal={s.reveal} myRank={s.myRank} onAnswer={live.answer} bottom={dockBottom + 78} />}

      {/* dock */}
      {!sheet && !s.quiz && (
        <View style={[styles.dock, { bottom: dockBottom }]}>
          <DockBtn icon={<MessageCircle size={21} color={T.tealD} />} label="Chat" badge={0} onPress={() => setSheet('chat')} />
          <DockBtn icon={<Trophy size={21} color={T.tealD} />} label="Top 5" onPress={() => setSheet('top')} />
          <DockBtn icon={<Armchair size={21} color={T.tealD} />} label={s.mySeat ? s.mySeat : 'Seat'} onPress={() => setView('seat')} />
          <DockBtn icon={<Video size={21} color={T.tealD} />} label={VIEW_LABEL[view]} onPress={cycleView} />
          <DockBtn icon={<LayoutGrid size={21} color={T.tealD} />} label="More" onPress={() => setSheet('more')} />
        </View>
      )}

      {sheet === 'chat' && <ChatSheet chat={s.chat} onSend={live.chat} onReact={live.react} onClose={() => setSheet(null)} bottom={bottomInset} />}
      {sheet === 'top' && <TopSheet top={s.top} myRank={s.myRank} nextQuizAt={s.nextQuizAt} onClose={() => setSheet(null)} bottom={bottomInset} />}
      {sheet === 'more' && (
        <SheetFrame title="More" onClose={() => setSheet(null)} bottom={bottomInset} height="44%">
          <View style={styles.moreGrid}>
            {([
              ['timetable', 'Timetable', <CalendarDays size={22} color={T.tealD} />],
              ['report', 'Weak chapters', <BarChart3 size={22} color={T.tealD} />],
              ['rooms', 'Batch rooms', <Users size={22} color={T.tealD} />],
              ['profile', 'Edit my seat', <UserCog size={22} color={T.tealD} />],
              ...(room ? [] : [['duo', 'Duo streak', <Flame size={22} color={T.amber} />]] as const),
              ['receipt', 'Study receipt', <ReceiptText size={22} color={T.tealD} />],
              ...(host ? [['host', 'Screen video', <Link2 size={22} color={T.tealD} />]] as const : []),
            ] as const).map(([k, l, ic]) => (
              <Pressable key={k} onPress={() => { Haptics.selectionAsync().catch(() => {}); setSheet(k); }} style={styles.moreTile}>{ic}<Text style={styles.moreT}>{l}</Text></Pressable>
            ))}
            <Pressable onPress={() => { setSheet(null); invite(); }} style={styles.moreTile}><UserPlus size={22} color={T.tealD} /><Text style={styles.moreT}>Invite a friend</Text></Pressable>
          </View>
        </SheetFrame>
      )}
      {sheet === 'timetable' && <TimetableSheet now={now} onClose={() => setSheet(null)} bottom={bottomInset} isPro={s.pro}
        onReplay={(b) => { if (!s.pro) { router.push('/subscription' as any); return; } const v = b.videos[0]; if (!v) return; setReplay({ videoId: v.id, startAt: 0, startedAt: Date.now(), title: b.block }); setSheet(null); }} />}
      {sheet === 'duo' && <DuoSheet duo={s.duo} code={s.duoCode} seated={!!s.mySeat} onInvite={live.duoInvite} onLeave={live.duoLeave} onClose={() => setSheet(null)} bottom={bottomInset} />}
      {sheet === 'receipt' && <ReceiptSheet name={name} stats={s.stats} rank={s.myRank} subject={room ? room.name : now?.subject || ''} onClose={() => setSheet(null)} bottom={bottomInset} />}
      {sheet === 'host' && <HostVideoSheet playing={!!s.play?.playing} hasVideo={!!s.play} onSet={(v, t) => live.roomVideo(v, t)} onPlay={live.roomPlay}
        onPause={() => live.roomPause(s.play ? s.play.pos + (s.play.playing ? (Date.now() - s.play.receivedAt) / 1000 : 0) : 0)} onClose={() => setSheet(null)} bottom={bottomInset} />}
      {sheet === 'report' && <ReportSheet onClose={() => setSheet(null)} bottom={bottomInset} onPro={() => router.push('/subscription' as any)} />}
      {sheet === 'rooms' && <RoomsSheet onClose={() => setSheet(null)} bottom={bottomInset} onPro={() => router.push('/subscription' as any)} onEnter={(code, nm) => { setRoom({ code, name: nm }); setReplay(null); setSheet(null); }} />}
      {sheet === 'profile' && <ProfileSheet onClose={() => setSheet(null)} bottom={bottomInset} isPro={s.pro} onSaved={() => {}} />}
      {s.duoAsk && (
        <View style={styles.dimC}>
          <MotiView from={{ scale: 0.9, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} style={styles.askCard}>
            <Flame size={28} color={T.amber} />
            <Text style={styles.askT}>{s.duoAsk.name}{s.duoAsk.seat ? ` (seat ${s.duoAsk.seat})` : ''} wants to start a Duo streak with you</Text>
            <Text style={styles.askS}>Study 20 minutes each, every day, to keep the flame alive.</Text>
            <View style={{ flexDirection: 'row', gap: 10, alignSelf: 'stretch' }}>
              <Pressable onPress={() => live.duoAnswer(s.duoAsk!.rid, false)} style={[styles.askBtn, { backgroundColor: '#F1F5F9' }]}><Text style={[styles.askBtnT, { color: T.ink }]}>Not now</Text></Pressable>
              <Pressable onPress={() => live.duoAnswer(s.duoAsk!.rid, true)} style={[styles.askBtn, { backgroundColor: T.tealD }]}><Text style={styles.askBtnT}>Let's go</Text></Pressable>
            </View>
          </MotiView>
        </View>
      )}
      {intro && (
        <MotiView from={{ opacity: 0 }} animate={{ opacity: 1 }} style={[styles.intro, { paddingBottom: bottomInset + 24 }]}>
          <View style={styles.introCard}>
            <Text style={styles.introK}>WELCOME TO ORBIT</Text>
            <Text style={styles.introH}>Study live with students across India</Text>
            {[['🎬', 'Real classes play on the big screen, all day, in sync for everyone.'], ['🪑', 'Tap any teal seat to sit. Your seat is your spot in the hall.'], ['⚡', 'Every 4 minutes MIGA asks a question. Fastest right answers top the board.']].map(([e, t]) => (
              <View key={t} style={styles.introRow}><Text style={{ fontSize: 20 }}>{e}</Text><Text style={styles.introT}>{t}</Text></View>
            ))}
            <Pressable onPress={endIntro} style={styles.introBtn}><LinearGradient colors={['#19D3C6', '#0F766E']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.introBtnG}><Text style={styles.introBtnT}>Walk in</Text></LinearGradient></Pressable>
          </View>
        </MotiView>
      )}
      {sheet === 'wall' && (
        <WallSheet kind={s.walled || 'signin'} bottom={bottomInset}
          onSignIn={async () => { const r = await signInWithGoogle(); if (r.ok) setSheet(null); }}
          onPro={() => router.push('/subscription' as any)} />
      )}
    </View>
  );
}

function DockBtn({ icon, label, onPress, badge }: { icon: React.ReactNode; label: string; onPress: () => void; badge?: number }) {
  return (
    <Pressable onPress={() => { Haptics.selectionAsync().catch(() => {}); onPress(); }} style={({ pressed }) => [styles.dockBtn, pressed && { backgroundColor: '#F1F5F9' }]}>
      {icon}
      <Text style={styles.dockT} numberOfLines={1}>{label}</Text>
      {!!badge && <View style={styles.badge}><Text style={styles.badgeT}>{badge}</Text></View>}
    </Pressable>
  );
}

function Sheet({ title, onClose, bottom, children, tall }: { title: string; onClose?: () => void; bottom: number; children: React.ReactNode; tall?: boolean }) {
  return (
    <MotiView from={{ translateY: 400 }} animate={{ translateY: 0 }} transition={{ type: 'spring', damping: 20, stiffness: 180 }} style={[styles.sheet, { paddingBottom: bottom + 14 }, tall && { height: '58%' }]}>
      <View style={styles.grab} />
      <View style={styles.sheetHead}>
        <Text style={styles.sheetTitle}>{title}</Text>
        {onClose && <Pressable onPress={onClose} style={styles.closeBtn}><X size={18} color={T.ink} /></Pressable>}
      </View>
      {children}
    </MotiView>
  );
}

function ChatSheet({ chat, onSend, onReact, onClose, bottom }: { chat: ChatMsg[]; onSend: (t: string) => void; onReact: (e: string) => void; onClose: () => void; bottom: number }) {
  const [text, setText] = useState('');
  const list = useRef<FlatList<ChatMsg>>(null);
  useEffect(() => { setTimeout(() => list.current?.scrollToEnd({ animated: true }), 50); }, [chat.length]);
  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={StyleSheet.absoluteFill} pointerEvents="box-none">
      <View style={{ flex: 1 }} pointerEvents="box-none" />
      <Sheet title="Live chat" onClose={onClose} bottom={bottom} tall>
        <FlatList ref={list} data={chat} keyExtractor={(m, i) => `${m.at}-${i}`} style={{ flex: 1 }} contentContainerStyle={{ gap: 6, paddingBottom: 8 }}
          renderItem={({ item }) => (
            <View style={[styles.msg, item.sys && styles.msgSys]}>
              <Text style={styles.msgName}>{item.host ? 'MindGains' : item.name}{item.seat ? ` · ${item.seat}` : ''}{item.pro ? '  ' : ''}{item.pro ? <Crown size={11} color={T.amber} /> : null}</Text>
              {item.re && <Text style={styles.msgRe} numberOfLines={1}>↪ {item.re.name}: {item.re.text}</Text>}
              <Text style={styles.msgT}>{item.text}</Text>
            </View>
          )}
          ListEmptyComponent={<Text style={styles.empty}>Say hi to the hall 👋</Text>} />
        <View style={styles.reactRow}>
          {REACTIONS.slice(0, 6).map((e) => (
            <Pressable key={e} onPress={() => { Haptics.selectionAsync().catch(() => {}); onReact(e); }} style={styles.reactBtn}><Text style={{ fontSize: 22 }}>{reactionChar(e)}</Text></Pressable>
          ))}
        </View>
        <View style={styles.inputRow}>
          <TextInput value={text} onChangeText={setText} placeholder="Say something…" placeholderTextColor="#94A3B8" maxLength={140} style={styles.input} onSubmitEditing={() => { onSend(text); setText(''); }} returnKeyType="send" />
          <Pressable onPress={() => { onSend(text); setText(''); }} style={styles.sendBtn}><Send size={18} color="#fff" /></Pressable>
        </View>
      </Sheet>
    </KeyboardAvoidingView>
  );
}

function TopSheet({ top, myRank, nextQuizAt, onClose, bottom }: { top: { name: string; seat: string | null; pts: number }[]; myRank: { rank: number; of: number; pts: number } | null; nextQuizAt: number | null; onClose: () => void; bottom: number }) {
  const [, force] = useState(0);
  useEffect(() => { const id = setInterval(() => force((x) => x + 1), 1000); return () => clearInterval(id); }, []);
  const left = nextQuizAt ? Math.max(0, (nextQuizAt - Date.now()) / 1000) : null;
  return (
    <Sheet title="Tonight's top 5" onClose={onClose} bottom={bottom}>
      {left != null && <View style={styles.nextQuiz}><Clock size={14} color={T.tealD} /><Text style={styles.nextQuizT}>MIGA's next question in {mmss(left)}</Text></View>}
      {top.length ? top.map((t, i) => (
        <View key={`${t.name}-${i}`} style={styles.topRow}>
          <View style={[styles.rank, i === 0 && { backgroundColor: '#FEF3C7' }]}><Text style={[styles.rankT, i === 0 && { color: '#B45309' }]}>{i + 1}</Text></View>
          <Text style={styles.topName} numberOfLines={1}>{t.name}{t.seat ? `  ·  ${t.seat}` : ''}</Text>
          <Text style={styles.topPts}>{t.pts}</Text>
        </View>
      )) : <Text style={styles.empty}>No points yet tonight. Answer MIGA's next question to get on the board.</Text>}
      {myRank && myRank.rank > 0 && <Text style={styles.myRank}>You: #{myRank.rank} of {myRank.of} · {myRank.pts} pts</Text>}
    </Sheet>
  );
}

function QuizCard({ quiz, reveal, myRank, onAnswer, bottom }: {
  quiz: { qid: string; q: string; opts: string[]; ends: number; from: string; answeredBy: number; picked: number | null };
  reveal: { qid: string; correct: number; pct: number; n: number; fastest: { name: string; s: number } | null } | null;
  myRank: { rank: number; pts: number } | null; onAnswer: (i: number) => void; bottom: number;
}) {
  const [, force] = useState(0);
  useEffect(() => { const id = setInterval(() => force((x) => x + 1), 200); return () => clearInterval(id); }, []);
  const left = Math.max(0, (quiz.ends - Date.now()) / 1000);
  const rv = reveal && reveal.qid === quiz.qid ? reveal : null;
  return (
    <MotiView from={{ translateY: 300, opacity: 0 }} animate={{ translateY: 0, opacity: 1 }} transition={{ type: 'spring', damping: 18 }} style={[styles.quiz, { bottom }]}>
      <View style={styles.quizHead}>
        <Text style={styles.quizK}>MIGA ASKS{quiz.from ? ` · ${quiz.from.toUpperCase()}` : ''}</Text>
        <Text style={styles.quizTime}>{rv ? 'RESULT' : `${Math.ceil(left)}s`}</Text>
      </View>
      {!rv && <View style={styles.quizBar}><View style={[styles.quizFill, { width: `${(left / 15) * 100}%` }]} /></View>}
      <Text style={styles.quizQ}>{quiz.q}</Text>
      <View style={{ gap: 8 }}>
        {quiz.opts.map((o, i) => {
          const picked = quiz.picked === i, right = rv && rv.correct === i, wrong = rv && picked && rv.correct !== i;
          return (
            <Pressable key={i} disabled={quiz.picked !== null || !!rv || left <= 0} onPress={() => { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {}); onAnswer(i); }}
              style={[styles.opt, picked && styles.optPicked, right && styles.optRight, wrong && styles.optWrong]}>
              <Text style={styles.optL}>{String.fromCharCode(65 + i)}</Text>
              <Text style={[styles.optT, right && { color: T.tealD }, wrong && { color: '#DC2626' }]}>{o}</Text>
            </Pressable>
          );
        })}
      </View>
      <Text style={styles.quizFoot}>
        {rv ? `${rv.pct}% got it right${rv.fastest ? ` · fastest: ${rv.fastest.name} (${rv.fastest.s}s)` : ''}${myRank && myRank.rank ? ` · you're #${myRank.rank}` : ''}`
          : `${quiz.answeredBy} answered`}
      </Text>
    </MotiView>
  );
}

function WallSheet({ kind, onSignIn, onPro, bottom }: { kind: 'signin' | 'free'; onSignIn: () => void; onPro: () => void; bottom: number }) {
  const [busy, setBusy] = useState(false);
  return (
    <View style={styles.dim}>
      <Sheet title={kind === 'signin' ? 'Take your seat' : 'Your free 30 minutes are up'} bottom={bottom}>
        <Text style={styles.wallT}>{kind === 'signin'
          ? 'Sign in free with Google: 30 minutes of live class every day, the live quiz and your own seat.'
          : 'Nice work today. Go Pro for unlimited Orbit time, front-row seats and replays.'}</Text>
        <Pressable disabled={busy} onPress={async () => { if (kind === 'signin') { setBusy(true); await onSignIn(); setBusy(false); } else onPro(); }} style={styles.cta}>
          <LinearGradient colors={['#19D3C6', '#0F766E']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.ctaG}>
            {busy ? <ActivityIndicator color="#fff" /> : <Text style={styles.ctaT}>{kind === 'signin' ? 'Continue with Google' : 'Go Pro'}</Text>}
          </LinearGradient>
        </Pressable>
      </Sheet>
    </View>
  );
}

const shadow = { shadowColor: '#0F172A', shadowOpacity: 0.1, shadowRadius: 16, shadowOffset: { width: 0, height: 8 }, elevation: 5 };
const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: T.bg },
  dimC: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(15,23,42,0.35)', alignItems: 'center', justifyContent: 'center', padding: 24 },
  askCard: { width: '100%', backgroundColor: '#FFFFFF', borderRadius: 24, padding: 20, alignItems: 'center', gap: 10 },
  askT: { fontFamily: 'Poppins-SemiBold', fontSize: 16, color: T.ink, textAlign: 'center' },
  askS: { fontFamily: 'Inter-Medium', fontSize: 13, color: T.muted, textAlign: 'center' },
  askBtn: { flex: 1, height: 48, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  askBtnT: { fontFamily: 'Poppins-SemiBold', fontSize: 14, color: '#FFFFFF' },
  intro: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(248,250,252,0.55)', justifyContent: 'flex-end', paddingHorizontal: 14 },
  introCard: { backgroundColor: '#FFFFFF', borderRadius: 26, padding: 20, gap: 12, borderWidth: 1, borderColor: T.line, shadowColor: '#0F172A', shadowOpacity: 0.12, shadowRadius: 20, shadowOffset: { width: 0, height: 10 }, elevation: 6 },
  introK: { fontFamily: 'Inter-SemiBold', fontSize: 11, letterSpacing: 1, color: T.tealD },
  introH: { fontFamily: 'Poppins-SemiBold', fontSize: 21, lineHeight: 28, color: T.ink },
  introRow: { flexDirection: 'row', gap: 12, alignItems: 'flex-start' },
  introT: { flex: 1, fontFamily: 'Inter-Medium', fontSize: 14, lineHeight: 20, color: T.ink2 },
  introBtn: { borderRadius: 16, overflow: 'hidden', marginTop: 4 },
  introBtnG: { height: 52, alignItems: 'center', justifyContent: 'center' },
  introBtnT: { fontFamily: 'Poppins-SemiBold', fontSize: 15, color: '#FFFFFF' },
  pauseBanner: { position: 'absolute', left: 12, right: 12, backgroundColor: '#FFFBEB', borderRadius: 14, borderWidth: 1, borderColor: '#FDE68A', paddingHorizontal: 12, paddingVertical: 8 },
  pauseT: { fontFamily: 'Inter-SemiBold', fontSize: 12, color: '#92400E', textAlign: 'center' },
  moreGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  moreTile: { width: '31%', aspectRatio: 1, borderRadius: 18, backgroundColor: T.bg, borderWidth: 1, borderColor: T.line, alignItems: 'center', justifyContent: 'center', gap: 8, padding: 6 },
  moreT: { fontFamily: 'Inter-SemiBold', fontSize: 12, color: T.ink, textAlign: 'center' },
  header: { position: 'absolute', left: 12, right: 12, height: 58, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 8, backgroundColor: '#FFFFFF', borderRadius: 20, borderWidth: 1, borderColor: T.line, ...shadow },
  hallChip: { width: 40, height: 40, borderRadius: 14, backgroundColor: T.tealSoft, alignItems: 'center', justifyContent: 'center' },
  hallChipT: { fontFamily: 'Poppins-SemiBold', fontSize: 14, color: T.tealD },
  hTitle: { fontFamily: 'Poppins-SemiBold', fontSize: 16, color: T.ink },
  liveRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  liveDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: T.red },
  liveT: { fontFamily: 'Inter-Medium', fontSize: 11.5, color: T.muted },
  freeChip: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: T.tealSoft, borderRadius: 999, paddingHorizontal: 9, paddingVertical: 5 },
  freeT: { fontFamily: 'Inter-SemiBold', fontSize: 11, color: T.tealD },
  iconBtn: { width: 40, height: 40, borderRadius: 14, backgroundColor: '#F1F5F9', alignItems: 'center', justifyContent: 'center' },
  nowPill: { position: 'absolute', left: 12, maxWidth: '80%', flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: '#FFFFFF', borderRadius: 999, borderWidth: 1, borderColor: T.line, paddingHorizontal: 12, paddingVertical: 7, ...shadow },
  nowDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: T.red },
  nowT: { flexShrink: 1, fontFamily: 'Inter-SemiBold', fontSize: 12.5, color: T.ink },
  nowEp: { fontFamily: 'Inter-SemiBold', fontSize: 11, color: T.tealD, backgroundColor: T.tealSoft, borderRadius: 999, paddingHorizontal: 7, paddingVertical: 2 },
  nextT: { position: 'absolute', left: 18, fontFamily: 'Inter-Medium', fontSize: 11, color: T.muted },
  reactFloat: { position: 'absolute', right: 26 },
  toast: { position: 'absolute', alignSelf: 'center', backgroundColor: T.ink, borderRadius: 999, paddingHorizontal: 14, paddingVertical: 8 },
  toastT: { fontFamily: 'Inter-SemiBold', fontSize: 12.5, color: '#FFFFFF' },
  dock: { position: 'absolute', left: 12, right: 12, flexDirection: 'row', justifyContent: 'space-around', paddingVertical: 8, paddingHorizontal: 4, backgroundColor: '#FFFFFF', borderRadius: 24, borderWidth: 1, borderColor: T.line, ...shadow },
  dockBtn: { minWidth: 58, height: 54, borderRadius: 16, alignItems: 'center', justifyContent: 'center', gap: 3, paddingHorizontal: 4 },
  dockT: { fontFamily: 'Inter-SemiBold', fontSize: 10.5, color: T.ink2 },
  badge: { position: 'absolute', top: 4, right: 8, minWidth: 16, height: 16, borderRadius: 8, backgroundColor: T.red, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 3 },
  badgeT: { fontFamily: 'Inter-SemiBold', fontSize: 9, color: '#FFFFFF' },
  dim: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(15,23,42,0.35)' },
  sheet: { position: 'absolute', left: 0, right: 0, bottom: 0, backgroundColor: '#FFFFFF', borderTopLeftRadius: 26, borderTopRightRadius: 26, paddingHorizontal: 16, paddingTop: 8, ...shadow, shadowOffset: { width: 0, height: -8 } },
  grab: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: '#E2E8F0', marginBottom: 8 },
  sheetHead: { flexDirection: 'row', alignItems: 'center', marginBottom: 10 },
  sheetTitle: { flex: 1, fontFamily: 'Poppins-SemiBold', fontSize: 19, color: T.ink },
  closeBtn: { width: 34, height: 34, borderRadius: 17, backgroundColor: '#F1F5F9', alignItems: 'center', justifyContent: 'center' },
  msg: { backgroundColor: T.bg, borderRadius: 14, paddingHorizontal: 12, paddingVertical: 8 },
  msgSys: { backgroundColor: T.tealSoft },
  msgName: { fontFamily: 'Inter-SemiBold', fontSize: 11.5, color: T.tealD },
  msgRe: { fontFamily: 'Inter-Medium', fontSize: 11, color: T.muted },
  msgT: { fontFamily: 'Inter-Medium', fontSize: 14, color: T.ink, marginTop: 1 },
  empty: { fontFamily: 'Inter-Medium', fontSize: 13, color: T.muted, textAlign: 'center', paddingVertical: 18 },
  reactRow: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 8 },
  reactBtn: { width: 44, height: 44, borderRadius: 22, backgroundColor: T.bg, alignItems: 'center', justifyContent: 'center' },
  inputRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  input: { flex: 1, height: 46, borderRadius: 999, backgroundColor: T.bg, borderWidth: 1, borderColor: '#E2E8F0', paddingHorizontal: 16, fontFamily: 'Inter-Medium', fontSize: 14, color: T.ink },
  sendBtn: { width: 46, height: 46, borderRadius: 23, backgroundColor: T.tealD, alignItems: 'center', justifyContent: 'center' },
  nextQuiz: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: T.tealSoft, borderRadius: 12, padding: 10, marginBottom: 10 },
  nextQuizT: { fontFamily: 'Inter-SemiBold', fontSize: 12.5, color: T.tealD },
  topRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 9, borderBottomWidth: 1, borderBottomColor: '#F1F5F9' },
  rank: { width: 30, height: 30, borderRadius: 15, backgroundColor: '#F1F5F9', alignItems: 'center', justifyContent: 'center' },
  rankT: { fontFamily: 'Poppins-SemiBold', fontSize: 13, color: T.ink2 },
  topName: { flex: 1, fontFamily: 'Inter-SemiBold', fontSize: 14, color: T.ink },
  topPts: { fontFamily: 'Poppins-SemiBold', fontSize: 14, color: T.tealD },
  myRank: { fontFamily: 'Inter-SemiBold', fontSize: 12.5, color: T.muted, textAlign: 'center', marginTop: 10 },
  quiz: { position: 'absolute', left: 12, right: 12, backgroundColor: '#FFFFFF', borderRadius: 24, padding: 16, borderWidth: 1, borderColor: T.line, ...shadow },
  quizHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  quizK: { flex: 1, fontFamily: 'Inter-SemiBold', fontSize: 10.5, letterSpacing: 0.8, color: T.tealD },
  quizTime: { fontFamily: 'Poppins-SemiBold', fontSize: 14, color: T.ink },
  quizBar: { height: 5, borderRadius: 3, backgroundColor: '#E2E8F0', marginTop: 8, overflow: 'hidden' },
  quizFill: { height: '100%', backgroundColor: T.teal },
  quizQ: { fontFamily: 'Poppins-SemiBold', fontSize: 16, lineHeight: 22, color: T.ink, marginVertical: 10 },
  opt: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 46, borderRadius: 14, borderWidth: 1.5, borderColor: '#E2E8F0', backgroundColor: T.bg, paddingHorizontal: 12, paddingVertical: 8 },
  optPicked: { borderColor: T.teal, backgroundColor: T.tealSoft },
  optRight: { borderColor: T.teal, backgroundColor: T.tealSoft },
  optWrong: { borderColor: '#FCA5A5', backgroundColor: '#FEF2F2' },
  optL: { width: 20, fontFamily: 'Poppins-SemiBold', fontSize: 13, color: T.muted },
  optT: { flex: 1, fontFamily: 'Inter-SemiBold', fontSize: 14, color: T.ink },
  quizFoot: { fontFamily: 'Inter-Medium', fontSize: 12, color: T.muted, marginTop: 10, textAlign: 'center' },
  wallT: { fontFamily: 'Inter-Medium', fontSize: 14, lineHeight: 21, color: T.ink2, marginBottom: 14 },
  cta: { borderRadius: 16, overflow: 'hidden' },
  ctaG: { height: 52, alignItems: 'center', justifyContent: 'center' },
  ctaT: { fontFamily: 'Poppins-SemiBold', fontSize: 15, color: '#FFFFFF' },
});
