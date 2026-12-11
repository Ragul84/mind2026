// One live connection to a Theatre hall or a Batch room: reconnects, says hello with the Supabase session,
// sends the 30 s "watching" tick (free minutes) and the duo heartbeat while the tab is focused, and folds
// server messages into state. Halls: worker/theatre.js (+ theatre-hooks duo). Rooms: worker/room.js.
import { useCallback, useEffect, useReducer, useRef } from 'react';
import { AppState } from 'react-native';
import { supabase } from '@/utils/supabaseService';
import { ChatMsg, ClientMsg, Hall, Look, ServerMsg, TopEntry, wsUrl } from './protocol';

export type Target = { kind: 'hall'; hall: Hall } | { kind: 'room'; code: string };
const urlFor = (t: Target) => (t.kind === 'hall' ? wsUrl(t.hall) : `wss://mindgains.ai/api/room/${t.code}/ws`);

export type Duo = { n: number; st: string; done: boolean; pn: string; my: number; pm: number; need: number; left: number; best: number } | null;
export type RoomPlay = { v: string; title: string; pos: number; playing: boolean; receivedAt: number; by: string };
export type LiveQuiz = { qid: string; q: string; opts: string[]; ends: number; from: string; answeredBy: number; total?: number; picked: number | null };

export type LiveState = {
  connected: boolean; me: string | null; count: number;
  seats: Record<string, string>; looks: Record<string, Look>; pros: string[]; mySeat: string | null;
  top: TopEntry[]; chat: ChatMsg[];
  quiz: LiveQuiz | null;
  reveal: { qid: string; correct: number; pct: number; n: number; fastest: { name: string; s: number } | null } | null;
  myRank: { rank: number; of: number; pts: number } | null;
  nextQuizAt: number | null; pausedUntil: number | null;
  pro: boolean; signedIn: boolean; freeLeft: number | null; walled: false | 'signin' | 'free';
  lastReact: { e: string; seat: string | null; at: number } | null; notice: string | null;
  // duo streak (halls)
  duo: Duo; duoCode: string | null; duoAsk: { rid: string; name: string; seat: string | null } | null;
  // batch rooms
  room: { code: string; name: string; cap: number } | null; role: 'guest' | 'member' | 'teacher' | 'owner' | null;
  play: RoomPlay | null; locked: boolean; members: { uid: string; name: string; role?: string }[]; roomStreak: number;
  // study receipt (this session)
  stats: { answered: number; right: number; startedAt: number };
};

const initial = (): LiveState => ({
  connected: false, me: null, count: 0, seats: {}, looks: {}, pros: [], mySeat: null, top: [], chat: [],
  quiz: null, reveal: null, myRank: null, nextQuizAt: null, pausedUntil: null,
  pro: false, signedIn: false, freeLeft: null, walled: false, lastReact: null, notice: null,
  duo: null, duoCode: null, duoAsk: null,
  room: null, role: null, play: null, locked: false, members: [], roomStreak: 0,
  stats: { answered: 0, right: 0, startedAt: Date.now() },
});

type Action = { type: 'open' } | { type: 'close' } | { type: 'reset' } | { type: 'msg'; m: any } | { type: 'pick'; i: number } | { type: 'sitLocal'; seat: string } | { type: 'clearNotice' } | { type: 'clearAsk' };

function reducer(s: LiveState, a: Action): LiveState {
  if (a.type === 'open') return { ...s, connected: true };
  if (a.type === 'close') return { ...s, connected: false };
  if (a.type === 'reset') return { ...initial(), stats: s.stats, duo: s.duo };
  if (a.type === 'pick') return s.quiz ? { ...s, quiz: { ...s.quiz, picked: a.i }, stats: { ...s.stats, answered: s.stats.answered + 1 } } : s;
  if (a.type === 'sitLocal') return { ...s, mySeat: a.seat };
  if (a.type === 'clearNotice') return { ...s, notice: null };
  if (a.type === 'clearAsk') return { ...s, duoAsk: null };
  const m = a.m;
  const offset = typeof m.serverNow === 'number' ? Date.now() - m.serverNow : 0;   // rooms: server clock -> phone clock
  switch (m.t) {
    case 'state': {
      const q = m.quiz ? { qid: m.quiz.qid, q: m.quiz.q, opts: m.quiz.opts, ends: m.quiz.ends ?? (m.quiz.deadline ? m.quiz.deadline + offset : Date.now() + 15000), from: m.quiz.from || m.quiz.chapter || '', answeredBy: m.quiz.answered || 0, total: m.quiz.total, picked: null } : null;
      return { ...s, me: m.me, count: m.count, seats: m.seats || {}, looks: m.looks || {}, pros: m.pros || [], top: m.top || s.top, chat: m.chat || [],
        nextQuizAt: m.next ?? s.nextQuizAt, pausedUntil: m.paused ? m.until ?? null : null, quiz: q,
        room: m.room ? { code: m.room.code, name: m.room.name, cap: m.room.cap } : s.room, role: m.role ?? s.role, locked: !!m.locked, roomStreak: m.streak ?? s.roomStreak };
    }
    case 'seats': return { ...s, count: m.count, seats: m.seats || s.seats, looks: m.looks || s.looks, pros: m.pros || s.pros };
    case 'quiz': return { ...s, reveal: null, locked: m.deadline ? true : s.locked,
      quiz: { qid: m.qid, q: m.q, opts: m.opts, ends: m.ends ?? (m.deadline ? m.deadline + offset : Date.now() + 15000), from: m.from || m.chapter || '', answeredBy: m.answered || 0, total: m.total, picked: null } };
    case 'answered': return s.quiz && s.quiz.qid === m.qid ? { ...s, quiz: { ...s.quiz, answeredBy: m.n } } : s;
    case 'qprog': return s.quiz && s.quiz.qid === m.qid ? { ...s, quiz: { ...s.quiz, answeredBy: m.answered, total: m.total } } : s;
    case 'reveal': {
      const right = s.quiz && s.quiz.qid === m.qid && s.quiz.picked === m.correct;
      return { ...s, reveal: { qid: m.qid, correct: m.correct, pct: m.pct ?? m.pctRight ?? 0, n: m.n ?? 0, fastest: m.fastest ?? null }, top: m.top || s.top,
        stats: right ? { ...s.stats, right: s.stats.right + 1 } : s.stats };
    }
    case 'me': return { ...s, myRank: { rank: m.rank, of: m.of, pts: m.pts } };
    case 'next': return { ...s, nextQuizAt: m.at, pausedUntil: m.paused ? m.until ?? null : null, quiz: null };
    case 'board': return { ...s, top: m.top };
    case 'chat': return { ...s, chat: [...s.chat, m.m].slice(-80) };
    case 'react': return { ...s, lastReact: { e: m.e, seat: m.seat, at: Date.now() } };
    case 'pro': return { ...s, pro: m.pro, signedIn: m.signedIn, freeLeft: m.freeLeft, walled: m.pro ? false : s.walled };
    case 'free': return { ...s, freeLeft: m.left };
    case 'wall': return { ...s, walled: m.why === 'signin' ? 'signin' : 'free' };
    case 'taken': return { ...s, mySeat: s.mySeat === m.seat ? null : s.mySeat, notice: m.pro ? 'That seat is for Pro members.' : 'Someone just took that seat.' };
    case 'slow': return { ...s, notice: m.why || 'Slow down a little.' };
    case 'refok': return { ...s, notice: `${m.name} joined on your invite · +${m.pts} pts` };
    // duo streak
    case 'duo': {
      const note = m.err === 'signin' ? 'Sign in to start a Duo streak.' : m.err === 'expired' ? 'That Duo request expired.' : m.note === 'nobody' ? 'Nobody is in that seat.'
        : m.note === 'busy' ? `${m.name} already has a Duo partner.` : m.note === 'asked' ? `Duo request sent to ${m.name}.` : m.note === 'wait' ? 'Wait for your earlier requests.'
          : m.paired ? 'Duo streak started! Study 20 minutes each, every day.' : m.lit ? `🔥 Duo streak lit${m.ms ? ` · ${m.ms} days!` : '!'}` : m.ended ? 'Your Duo partner left the streak.' : null;
      return { ...s, duo: 'duo' in m ? m.duo : s.duo, duoCode: m.code ?? s.duoCode, notice: note ?? s.notice };
    }
    case 'duoask': return { ...s, duoAsk: { rid: m.rid, name: m.name, seat: m.seat ?? null } };
    // batch rooms
    case 'play': case 'sync':
      return { ...s, play: m.v ? { v: m.v, title: m.title || '', pos: m.pos || 0, playing: !!m.playing, receivedAt: Date.now(), by: m.by || '' } : null };
    case 'lock': return { ...s, locked: true };
    case 'unlock': return { ...s, locked: false };
    case 'role': return { ...s, role: m.role };
    case 'members': return { ...s, members: m.list || [] };
    case 'kicked': return { ...s, notice: 'You were removed from this room.', room: null };
    case 'err': return { ...s, notice: m.why === 'full' ? `This room is full (${m.cap} members).` : m.why === 'signin' ? 'Sign in to join this room.' : m.why === 'link' ? 'That room link is not valid.' : 'Something went wrong.' };
    default: return s;
  }
}

export function useTheatreLive(target: Target, opts: { name: string; look?: Look; pid?: string; active: boolean }) {
  const [state, dispatch] = useReducer(reducer, undefined, initial);
  const ws = useRef<WebSocket | null>(null);
  const optsRef = useRef(opts); optsRef.current = opts;
  const stateRef = useRef(state); stateRef.current = state;
  const key = target.kind === 'hall' ? `h:${target.hall}` : `r:${target.code}`;

  const send = useCallback((m: ClientMsg | Record<string, unknown>) => { const w = ws.current; if (w && w.readyState === 1) w.send(JSON.stringify(m)); }, []);

  useEffect(() => {
    let alive = true, retry: ReturnType<typeof setTimeout> | null = null;
    dispatch({ type: 'reset' });
    const connect = async () => {
      if (!alive) return;
      const { data } = await supabase.auth.getSession();
      const token = data.session?.access_token;
      const w = new WebSocket(urlFor(target));
      ws.current = w;
      w.onopen = () => {
        dispatch({ type: 'open' });
        const o = optsRef.current;
        w.send(JSON.stringify({ t: 'hello', name: o.name || 'Guest', token, pid: o.pid, look: o.look }));
        if (target.kind === 'hall') w.send(JSON.stringify({ t: 'duo', op: 'get' }));
        if (stateRef.current.mySeat) w.send(JSON.stringify({ t: 'sit', seat: stateRef.current.mySeat }));
      };
      w.onmessage = (e) => { try { dispatch({ type: 'msg', m: JSON.parse(String(e.data)) as ServerMsg }); } catch {} };
      w.onclose = () => { dispatch({ type: 'close' }); if (ws.current === w && alive) retry = setTimeout(connect, 3000); };
      w.onerror = () => { try { w.close(); } catch {} };
    };
    connect();
    return () => { alive = false; if (retry) clearTimeout(retry); try { ws.current?.close(); } catch {} ws.current = null; };
  }, [key]);

  // free-minutes tick + duo heartbeat, only while focused and in the foreground
  useEffect(() => {
    if (!opts.active) return;
    let fg = AppState.currentState === 'active';
    const sub = AppState.addEventListener('change', (st) => { fg = st === 'active'; });
    const id = setInterval(() => {
      if (!fg) return;
      send({ t: 'tick' });
      if (target.kind === 'hall' && stateRef.current.mySeat) send({ t: 'hb' });
    }, 30000);
    return () => { clearInterval(id); sub.remove(); };
  }, [opts.active, send, key]);

  return {
    state,
    sit: (seat: string) => { dispatch({ type: 'sitLocal', seat }); send({ t: 'sit', seat }); },
    answer: (i: number) => { const q = stateRef.current.quiz; if (!q || q.picked !== null || Date.now() > q.ends) return; dispatch({ type: 'pick', i }); send({ t: 'ans', qid: q.qid, i }); },
    react: (e: string) => send({ t: 'react', e }),
    chat: (text: string, re?: { name: string; text: string }) => { const t = text.trim(); if (t) send({ t: 'chat', text: t.slice(0, 140), ...(re ? { re } : {}) }); },
    clearNotice: () => dispatch({ type: 'clearNotice' }),
    // duo
    duoInvite: () => send({ t: 'duo', op: 'invite' }),
    duoLeave: () => send({ t: 'duo', op: 'leave' }),
    duoAsk: (seat: string) => send({ t: 'duo', op: 'ask', seat }),
    duoAnswer: (rid: string, yes: boolean) => { send({ t: 'duo', op: yes ? 'yes' : 'no', rid }); dispatch({ type: 'clearAsk' }); },
    // room host controls
    roomVideo: (v: string, title = '') => send({ t: 'video', v, title }),
    roomPlay: () => send({ t: 'play' }),
    roomPause: (pos: number) => send({ t: 'pause', pos }),
    roomMembers: () => send({ t: 'members' }),
  };
}
