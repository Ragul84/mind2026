// REST calls the Theatre uses (same endpoints as the web hall), authenticated with the app's Supabase session.
import { supabase } from '@/utils/supabaseService';
import { THEATRE_ORIGIN } from './protocol';

async function call<T>(path: string, init: RequestInit = {}): Promise<T> {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  const r = await fetch(THEATRE_ORIGIN + path, {
    ...init,
    headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}), ...(init.headers || {}) },
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error((j as any)?.why || (j as any)?.error || `HTTP ${r.status}`), { code: (j as any)?.error, status: r.status });
  return j as T;
}

export type Report = { pro: boolean; total: number; pct: number; weak: { chapter: string; n: number; pct: number; s: number }[]; chapters: { chapter: string; n: number; pct: number; s: number }[]; locked: number };
export const getReport = () => call<Report>('/api/pro/report');

export type Room = { code: string; name: string; mine: boolean; members: number; streak: number; rank: number };
export type RoomsMine = { rooms: Room[]; pro: boolean; teacher: boolean; limits: { rooms: number; members: number }; of: number; board: { name: string; score: number; mine: boolean }[] };
export const getMyRooms = () => call<RoomsMine>('/api/room/mine');
export const createRoom = (name: string) => call<{ code: string; name: string; invite: string }>('/api/room/create', { method: 'POST', body: JSON.stringify({ name }) });

/** Shared player profile (also used by NationLap). gender: m | f | n; look values -1 = not chosen. */
export type Profile = { name: string; gender: 'm' | 'f' | 'n'; state: string; color: number; avatar: number; skin: number; hair: number; outfit: number };
export const getProfile = () => call<{ profile?: Profile | null }>('/api/theatre/profile');
export const saveProfile = (p: Profile) => call<{ profile?: Profile }>('/api/theatre/profile', { method: 'POST', body: JSON.stringify(p) });
