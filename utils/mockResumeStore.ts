/**
 * Local resume store for MockRunner / Test Series runner.
 * Server deadline (when present) wins over local clock for remaining time.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';

export interface ResumePayload {
  key: string;
  examId?: string;
  testId?: string;
  attemptId?: string;
  versionId?: string;
  answers: Record<number, number | null | undefined>;
  marked: number[];
  current: number;
  startedAtClient: number;
  serverDeadlineAt?: string | null;
  durationMin: number;
  activeSectionIndex?: number;
  lockedSections?: number[];
  sectionDeadlineAtClient?: number | null;
  paperFingerprint?: string;
  /** Dynamic practice only. Serious Test Series papers are always reloaded via RPC. */
  paper?: unknown;
}

const prefix = 'mg:test-resume:';

export const MockResumeStore = {
  async save(payload: ResumePayload) {
    try {
      await AsyncStorage.setItem(prefix + payload.key, JSON.stringify(payload));
    } catch (e) {
      console.warn('[resume] save failed', e);
    }
  },
  async load(key: string): Promise<ResumePayload | null> {
    try {
      const raw = await AsyncStorage.getItem(prefix + key);
      if (!raw) return null;
      return JSON.parse(raw) as ResumePayload;
    } catch {
      return null;
    }
  },
  async clear(key: string) {
    try {
      await AsyncStorage.removeItem(prefix + key);
    } catch { /* ignore */ }
  },
  /** Remaining seconds from server deadline if set, else from client start + duration. */
  remainingSeconds(p: ResumePayload, now = Date.now()): number {
    if (p.serverDeadlineAt) {
      const end = new Date(p.serverDeadlineAt).getTime();
      return Math.max(0, Math.floor((end - now) / 1000));
    }
    const end = p.startedAtClient + p.durationMin * 60 * 1000;
    return Math.max(0, Math.floor((end - now) / 1000));
  },
};
