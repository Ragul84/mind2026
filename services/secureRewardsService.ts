import { supabase } from '@/utils/supabaseService';

export type SecureRewardResult = {
  success: boolean;
  totalXP?: number;
  xpGained?: number;
  duplicate?: boolean;
  error?: string;
};

/**
 * Client gateway to supabase/functions/secure-rewards.
 * For reason=quiz_completion the edge function IGNORES client `amount` and
 * recomputes XP as score*10 (capped) from metadata.score / metadata.totalQuestions.
 * claimKey is durably deduped server-side (secure_reward_claims).
 * Mock exams must not call this with quiz_completion (mocks award no XP).
 */
export class SecureRewardsService {
  static async adjustBalance(params: {
    amount: number;
    reason: string;
    claimKey: string;
    metadata?: Record<string, any>;
  }): Promise<SecureRewardResult> {
    try {
      const { data, error } = await supabase.functions.invoke('secure-rewards', {
        body: {
          amount: params.amount,
          reason: params.reason,
          claimKey: params.claimKey,
          metadata: params.metadata || {},
        },
      });

      if (error || !data?.success) {
        return { success: false, error: error?.message || data?.error || 'Reward failed' };
      }

      return {
        success: true,
        totalXP: Number(data.reward?.total_xp || 0),
        xpGained: Number(data.reward?.amount ?? params.amount),
        duplicate: Boolean(data.reward?.duplicate),
      };
    } catch (error: any) {
      return { success: false, error: error?.message || 'Reward failed' };
    }
  }

  static claimKey(parts: Array<string | number | null | undefined>) {
    return parts
      .map((part) => String(part ?? 'none').replace(/[^a-zA-Z0-9:_-]/g, '-'))
      .join(':')
      .slice(0, 160);
  }
}
