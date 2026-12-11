// What the Theatre is playing right now: a port of current()/renderTT() in play/theatre/index.html.
// Every viewer computes the same video + second from the IST clock, so the native app stays in sync with the web hall.
import { Hall, THEATRE_ORIGIN } from './protocol';

export type Video = { id: string; secs?: number; title?: string; channel?: string };
export type Block = { from: string; to: string; block: string; use?: 'ep' | 'ep_prev' | 'day' | 'news' | string; videos: Video[]; premiere?: boolean; sharedWith?: Hall };
type HallTT = { name: string; week: Record<string, { subject: string }>; daily: Block[]; sunday_extra?: Block; days?: Record<string, Video[]>; news?: Video[] };
export type Timetable = { timezone: string; season_start: string; halls: Record<Hall, HallTT> };
export type Season = Partial<Record<Hall, Record<string, Video[][]>>>;
export type News = Partial<Record<Hall, Video[]>>;

const DAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
const FILL = 'jRkBF3HUlgI';   // shared filler video while a block has no videos (10-minute loop)
export const mins = (hm: string) => { const [h, m] = hm.split(':').map(Number); return h * 60 + m; };

/** Wall-clock parts in IST, independent of the phone's time zone. */
function istParts(now = Date.now()) {
  const d = new Date(now + 5.5 * 3600e3);
  return { day: DAYS[d.getUTCDay()], m: d.getUTCHours() * 60 + d.getUTCMinutes(), s: d.getUTCHours() * 3600 + d.getUTCMinutes() * 60 + d.getUTCSeconds(), istMs: d.getTime() };
}

export function blocksFor(tt: Timetable, h: Hall, day: string): Block[] {
  const H = tt.halls[h], list = H.daily.map((b) => ({ ...b }));
  if (day === 'sun' && H.sunday_extra) {
    const x = H.sunday_extra;
    for (const b of list) if (mins(b.from) < mins(x.to) && mins(b.from) >= mins(x.from)) b.from = x.to;
    list.push({ ...x });
  }
  for (const b of list) if (b.sharedWith) { const src = tt.halls[b.sharedWith].daily.find((x) => x.from === b.from); if (src && !b.videos.length) b.videos = src.videos; }
  return list.sort((a, b) => mins(a.from) - mins(b.from));
}

export type NowPlaying = {
  block: Block | null; list: Block[]; subject: string; hallName: string;
  videoId: string; startAt: number; video: Video | null; title: string;
  episode: { no: number; of: number } | null; next: Block | null; minsToNext: number | null; filler: boolean;
};

export function nowPlaying(tt: Timetable, hall: Hall, season: Season | null, news: News | null, now = Date.now()): NowPlaying {
  const { day, m, s, istMs } = istParts(now);
  const H = tt.halls[hall], list = blocksFor(tt, hall, day);
  let b: Block | null = null;
  for (const x of list) { const f = mins(x.from), t = mins(x.to); if (t > f ? m >= f && m < t : m >= f || m < t) b = x; }
  const wk = Math.max(0, Math.floor((istMs - Date.parse(tt.season_start + 'T00:00:00Z')) / 6048e5));
  const S = (season && season[hall]) || {}, chunks = S[day] || [];
  const epAt = (k: number) => (chunks.length ? chunks[Math.min(k, chunks.length - 1) % chunks.length] : null);
  const recap = day === 'sun' && hall === 'main'
    ? ['mon', 'tue', 'wed', 'thu', 'fri', 'sat'].map((d) => (S[d] || [])[Math.max(0, wk - 1)]).filter(Boolean).map((c) => c![0])
    : null;
  const vids: Video[] | null | undefined = b && (
    b.use === 'ep' ? (recap && recap.length ? recap : epAt(wk)) || (H.days || {})[day]
      : b.use === 'ep_prev' ? epAt(Math.max(0, wk - 1)) || (H.days || {})[day]
        : b.use === 'day' ? (H.days || {})[day]
          : b.use === 'news' ? (news && news[hall] && news[hall]!.length ? news[hall] : H.news)
            : b.videos);
  const epNo = b && (b.use === 'ep' || b.use === 'ep_prev') && chunks.length && !recap ? (b.use === 'ep' ? wk : Math.max(0, wk - 1)) + 1 : null;
  let vid: string | null = null, at = 0;
  if (b && vids && vids.length) {   // loop the block's playlist from its start time
    const total = vids.reduce((a, v) => a + (v.secs || 1800), 0);
    let into = ((((s - mins(b.from) * 60) % 86400) + 86400) % 86400) % total;
    for (const v of vids) { const d = v.secs || 1800; if (into < d) { vid = v.id; at = into; break; } into -= d; }
  }
  const cur = vids && vid ? vids.find((v) => v.id === vid) || null : null;
  const next = list.find((x) => mins(x.from) > m) || null;
  const nowS = Math.floor(now / 1000);
  return {
    block: b, list, subject: H.week[day]?.subject || '', hallName: H.name,
    videoId: vid || FILL, startAt: vid ? at : nowS % 600, video: cur, filler: !vid,
    title: cur?.title ? cur.title.split('|')[0].trim() : b ? b.block : 'Off air',
    episode: epNo ? { no: epNo, of: chunks.length } : null,
    next, minsToNext: next ? mins(next.from) - m : null,
  };
}

/** Timetable, season chunks and today's news picks (same files the web hall reads). */
export async function loadSchedule(): Promise<{ tt: Timetable; season: Season | null; news: News | null }> {
  const bust = (ms: number) => Math.floor(Date.now() / ms);
  const tt = (await (await fetch(`${THEATRE_ORIGIN}/play/theatre/timetable.json?v=${bust(6e5)}`)).json()) as Timetable;
  const [season, news] = await Promise.all([
    fetch(`${THEATRE_ORIGIN}/play/theatre/season.json?v=${bust(36e5)}`).then((r) => r.json()).catch(() => null),
    fetch(`${THEATRE_ORIGIN}/api/theatre/news`).then((r) => r.json()).catch(() => null),
  ]);
  return { tt, season, news };
}
