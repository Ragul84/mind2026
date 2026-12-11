import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

const MAX_ABS_AMOUNT_BY_REASON: Record<string, number> = {
  neural_focus_reward: 500,
  blueprint_completion: 500,
  lesson_reward: 300,
  quiz_completion: 2000,
  study: 1000,
  daily: 1000,
  topic: 2000,
  subject: 2000,
  mission: 3000,
  adaptive: 2000,
  battle: 5000,
  clash_entry: 1000,
  clash_win: 5000,
  clash_win_local: 5000,
  store_purchase: 50000,
  vault_unlock: 50000,
  iap_purchase: 100000,
  general: 1000,
};

/** Server-side XP for quiz_completion: score * 10, capped. Never trust client amount. */
const QUIZ_XP_PER_CORRECT = 10;
const QUIZ_XP_HARD_CAP = 2000;

function computeQuizCompletionXp(metadata: Record<string, unknown>): { amount: number; error?: string } {
  const scoreRaw = metadata.score ?? metadata.correctCount ?? metadata.correct;
  const totalRaw = metadata.totalQuestions ?? metadata.total ?? metadata.questionCount;
  const score = Number(scoreRaw);
  const totalQuestions = Number(totalRaw);

  if (!Number.isFinite(score) || score < 0 || !Number.isInteger(score)) {
    return { amount: 0, error: "Invalid quiz score for XP award." };
  }
  if (!Number.isFinite(totalQuestions) || totalQuestions <= 0 || !Number.isInteger(totalQuestions)) {
    return { amount: 0, error: "Invalid quiz totalQuestions for XP award." };
  }
  if (score > totalQuestions) {
    return { amount: 0, error: "Quiz score exceeds totalQuestions." };
  }
  if (totalQuestions > 200) {
    return { amount: 0, error: "Quiz totalQuestions exceeds allowed limit." };
  }

  const amount = Math.min(score * QUIZ_XP_PER_CORRECT, QUIZ_XP_HARD_CAP);
  if (amount <= 0) {
    // Zero-score quizzes earn nothing — reject so claimKey is not burned with amount=0 path issues.
    // Caller may treat as success:no-op; we return a soft zero via special handling below.
    return { amount: 0 };
  }
  return { amount };
}

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const supabaseAnonKey = Deno.env.get("SUPABASE_ANON_KEY");
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");

    if (!supabaseUrl || !supabaseAnonKey || !serviceRoleKey) {
      return json({ success: false, error: "Secure rewards are not configured." }, 500);
    }

    const authHeader = req.headers.get("Authorization") ?? "";
    const token = authHeader.replace(/^Bearer\s+/i, "").trim();
    if (!token) {
      return json({ success: false, error: "Authentication required." }, 401);
    }

    const authClient = createClient(supabaseUrl, supabaseAnonKey, {
      global: { headers: { Authorization: authHeader } },
    });
    const { data: authData, error: authError } = await authClient.auth.getUser(token);
    if (authError || !authData.user) {
      return json({ success: false, error: "Invalid session." }, 401);
    }

    const body = await req.json().catch(() => ({}));
    let amount = Number(body.amount);
    const reason = String(body.reason ?? "general");
    const claimKey = String(body.claimKey ?? "");
    const metadata = body.metadata && typeof body.metadata === "object" ? body.metadata as Record<string, unknown> : {};

    // Mocks never award XP through this reason — reject any mock-flagged claim.
    if (metadata.mock === true || metadata.isMock === true || String(metadata.quizType || "").toLowerCase() === "mock") {
      return json({ success: false, error: "Mock exams do not award XP." }, 400);
    }

    if (!claimKey || claimKey.length < 8 || claimKey.length > 160) {
      return json({ success: false, error: "Invalid reward claim key." }, 400);
    }

    if (reason === "quiz_completion") {
      const computed = computeQuizCompletionXp(metadata);
      if (computed.error) {
        return json({ success: false, error: computed.error }, 400);
      }
      // Ignore client amount entirely for quiz_completion.
      amount = computed.amount;
      metadata.serverComputedXp = amount;
      metadata.clientAmountIgnored = Number(body.amount);
      if (amount === 0) {
        // Durable no-op claim so replays of a zero-score finish still dedupe.
        const adminClient = createClient(supabaseUrl, serviceRoleKey);
        // Record claim with amount 0 via insert-only path is not supported by RPC (rejects 0).
        // Return success without mutating balance; client should treat as awarded 0.
        const { data: existing } = await adminClient
          .from("secure_reward_claims")
          .select("claim_key, amount")
          .eq("user_id", authData.user.id)
          .eq("claim_key", claimKey)
          .maybeSingle();
        if (existing) {
          return json({
            success: true,
            reward: { success: true, duplicate: true, total_xp: null, amount: existing.amount, reason },
          });
        }
        await adminClient.from("secure_reward_claims").insert({
          user_id: authData.user.id,
          claim_key: claimKey,
          amount: 0,
          reason,
          metadata,
        });
        const { data: profile } = await adminClient
          .from("user_profiles")
          .select("total_xp")
          .eq("id", authData.user.id)
          .maybeSingle();
        return json({
          success: true,
          reward: {
            success: true,
            duplicate: false,
            total_xp: Number(profile?.total_xp || 0),
            amount: 0,
            reason,
          },
        });
      }
    } else {
      if (!Number.isInteger(amount) || amount === 0) {
        return json({ success: false, error: "Invalid reward amount." }, 400);
      }
    }

    if (!Number.isInteger(amount)) {
      return json({ success: false, error: "Invalid reward amount." }, 400);
    }

    const maxAbsAmount = MAX_ABS_AMOUNT_BY_REASON[reason] ?? MAX_ABS_AMOUNT_BY_REASON.general;
    if (Math.abs(amount) > maxAbsAmount) {
      return json({ success: false, error: "Reward amount exceeds allowed limit." }, 400);
    }

    const adminClient = createClient(supabaseUrl, serviceRoleKey);
    const { data, error } = await adminClient.rpc("secure_adjust_user_balance", {
      p_user_id: authData.user.id,
      p_amount: amount,
      p_reason: reason,
      p_claim_key: claimKey,
      p_metadata: metadata,
    });

    if (error) {
      return json({ success: false, error: error.message }, 400);
    }

    return json({ success: true, reward: data });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown error";
    return json({ success: false, error: message }, 500);
  }
});

function json(payload: unknown, status = 200) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}
