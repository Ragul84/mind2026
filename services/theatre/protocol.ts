// MindGains Theatre live protocol (mirrors worker/theatre.js in the website repo; keep in sync).

export type Hall = 'main' | 'tnpsc';
export const THEATRE_ORIGIN = 'https://mindgains.ai';
export const wsUrl = (hall: Hall) => `wss://mindgains.ai/api/theatre/${hall}/ws`;

/** [avatar 0-9, colour 0-9, gender 0-3, style 0-216] */
export type Look = [number, number, number, number];

export type TopEntry = { name: string; seat: string | null; pts: number };
export type ChatMsg = { name: string; seat?: string | null; text: string; at: number; pro?: 1; host?: 1; sys?: 1; rank?: number; re?: { name: string; text: string } };

export type SeatsMsg = { t: 'seats'; count: number; seats: Record<string, string>; looks?: Record<string, Look>; pros?: string[] };
export type StateMsg = Omit<SeatsMsg, 't'> & {
  t: 'state'; me: string; top: TopEntry[]; chat: ChatMsg[]; next: number | null;
  quiz?: QuizMsg | null; paused?: 'rankmock'; until?: number;
};
export type QuizMsg = { t: 'quiz'; qid: string; from: string; q: string; opts: string[]; ends: number };
export type ServerMsg =
  | StateMsg
  | SeatsMsg
  | QuizMsg
  | { t: 'pro'; pro: boolean; signedIn: boolean; freeLeft: number | null }
  | { t: 'free'; left: number }
  | { t: 'wall'; why?: 'signin' }
  | { t: 'taken'; seat: string; pro?: 1 }
  | { t: 'answered'; qid: string; n: number }
  | { t: 'reveal'; qid: string; correct: number; pct: number; n: number; top: TopEntry[]; fastest: { name: string; s: number } | null }
  | { t: 'me'; rank: number; of: number; pts: number }
  | { t: 'next'; at: number; paused?: 'rankmock'; until?: number }
  | { t: 'board'; top: TopEntry[] }
  | { t: 'chat'; m: ChatMsg }
  | { t: 'react'; e: string; seat: string | null }
  | { t: 'slow'; wait?: number; why?: string }
  | { t: 'refok'; name: string; pts: number };

export type ClientMsg =
  | { t: 'hello'; name: string; token?: string; pid?: string; look?: Look; ref?: string }
  | { t: 'tick' }
  | { t: 'sit'; seat: string }
  | { t: 'ans'; qid: string; i: number }
  | { t: 'react'; e: string }
  | { t: 'chat'; text: string; re?: { name: string; text: string } };

/** Reactions the server accepts (Noto emoji codepoints). */
export const REACTIONS = ['1f525', '1f602', '1f92f', '1f44f', '2764_fe0f', '1f4af', '1f389', '1f9e0', '1f64f', '1f62e', '1f680', '1f4a1'] as const;
export const reactionChar = (code: string) => String.fromCodePoint(...code.split('_').filter((x) => x !== 'fe0f').map((h) => parseInt(h, 16)));

/** Seats: rows A–L × 18 (same grid as the web hall). */
export const ROWS = 'ABCDEFGHIJKL'.split('');
export const PER_ROW = 18;
export const seatKey = (row: string, n: number) => `${row}${n}`;
