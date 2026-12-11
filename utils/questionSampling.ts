/**
 * Assessment V2 Phase 1A — capped random sampling helpers for Redis LIST pools.
 * Used by RedisService.getQuestions to avoid LRANGE 0 -1 on large banks.
 */

export const SAMPLE_FULL_THRESHOLD = 64;
export const SAMPLE_MAX_OVERSAMPLE = 200;
export const SAMPLE_MIN_OVERSAMPLE = 80;
export const SAMPLE_MAX_ROUNDS = 3;

/** oversample = min(n, max(count*10, 80), 200) */
export function computeOversample(n: number, count: number): number {
  const want = Math.max(count * 10, SAMPLE_MIN_OVERSAMPLE);
  return Math.min(n, want, SAMPLE_MAX_OVERSAMPLE);
}

/**
 * Pick up to `k` unique random indices in [0, n), excluding any in `exclude`.
 * Uses shuffle of allowed pool when exclude is dense; otherwise rejection sample.
 */
export function pickUniqueRandomIndices(
  n: number,
  k: number,
  exclude?: Set<number> | number[],
): number[] {
  if (n <= 0 || k <= 0) return [];
  const banned = exclude instanceof Set ? exclude : new Set(exclude || []);
  const available = n - banned.size;
  if (available <= 0) return [];
  const take = Math.min(k, available);

  if (banned.size > 0 && banned.size > n * 0.3) {
    const pool: number[] = [];
    for (let i = 0; i < n; i++) if (!banned.has(i)) pool.push(i);
    for (let i = pool.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const tmp = pool[i];
      pool[i] = pool[j];
      pool[j] = tmp;
    }
    return pool.slice(0, take);
  }

  const picked = new Set<number>();
  let guard = 0;
  while (picked.size < take && guard < take * 40 + 20) {
    guard += 1;
    const idx = Math.floor(Math.random() * n);
    if (banned.has(idx) || picked.has(idx)) continue;
    picked.add(idx);
  }
  return Array.from(picked);
}

export function shouldFullScan(n: number): boolean {
  return n <= SAMPLE_FULL_THRESHOLD;
}
