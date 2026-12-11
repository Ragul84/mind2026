/**
 * miga_orchestrate — voice / WhatsApp intent router (LEGACY SURFACE).
 *
 * Product chat/tutor path is miga_stream + private_resolve_progressive_context
 * (Phase-4 brain, same claims as Home NBA). This function keeps WhatsApp
 * delivery intents (PDF / quiz burst / study plan confirmations) but must NOT
 * invent weak areas or mastery from user_progress keyword guesses.
 *
 * Learner personalization here reuses private_resolve_progressive_context
 * (service_role) — the same resolver miga_stream uses.
 */
import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

interface OrchestrateRequest {
  user_id: string;
  transcript: string;
  context?: any;
}

type ProgressiveClaim = {
  evidence_tier?: number;
  scope?: string;
  reason?: string;
  state?: string;
  concept?: string;
  topic?: string;
  subject?: string;
  node_id?: string;
};

type ProgressiveContext = {
  claims?: ProgressiveClaim[];
  primary_action?: { title?: string; reason?: string; type?: string; target?: Record<string, unknown> };
  identity?: { exam?: string; curriculum?: string };
};

const MASTERISH = new Set(['MASTERED', 'PROFICIENT']);

function clean(value: unknown, max = 160): string {
  return String(value || '')
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);
}

function topicFromProgressive(ctx: ProgressiveContext | null): string {
  const claim = (ctx?.claims || []).find((c) => {
    const tier = Number(c.evidence_tier) || 0;
    const state = String(c.state || '').toUpperCase();
    return tier >= 1 && !MASTERISH.has(state) && (c.concept || c.topic || c.subject);
  });
  if (claim?.concept) return clean(claim.concept, 80);
  if (claim?.topic) return clean(claim.topic, 80);
  if (claim?.subject) return clean(claim.subject, 80);
  const actionTitle = clean(ctx?.primary_action?.title, 80);
  if (actionTitle) return actionTitle;
  return 'General Knowledge';
}

function weakAreasSpeak(ctx: ProgressiveContext | null): string {
  const lines = (ctx?.claims || [])
    .filter((c) => {
      const tier = Number(c.evidence_tier) || 0;
      const state = String(c.state || '').toUpperCase();
      return tier >= 1 && !MASTERISH.has(state) && clean(c.reason, 200);
    })
    .slice(0, 3)
    .map((c) => clean(c.reason, 160));
  if (!lines.length) {
    return "I don't have a verified weak-area signal yet. Keep practicing and I'll personalize from scored checks — I won't invent mastery or weaknesses.";
  }
  return `From your verified practice signals: ${lines.join(' ')} I won't call anything mastered from thin evidence. Want a focused check on WhatsApp?`;
}

function boundedSystemContext(ctx: ProgressiveContext | null): string {
  if (!ctx) {
    return 'No progressive learner claims available. Do not invent weak areas, scores, or mastery.';
  }
  const claimBits = (ctx.claims || [])
    .filter((c) => (Number(c.evidence_tier) || 0) >= 1 && !MASTERISH.has(String(c.state || '').toUpperCase()))
    .slice(0, 4)
    .map((c) => `Tier ${Number(c.evidence_tier) || 0}: ${clean(c.reason, 140)}`);
  const primary = ctx.primary_action
    ? `Next action: ${clean(ctx.primary_action.title, 80)}. ${clean(ctx.primary_action.reason, 120)}`
    : 'No validated next action.';
  return [
    `Exam/curriculum: ${clean(ctx.identity?.exam, 40) || 'not set'} / ${clean(ctx.identity?.curriculum, 40) || 'not set'}.`,
    primary,
    claimBits.length ? `Claims: ${claimBits.join(' | ')}` : 'Claims: none',
    'Never claim MASTERED or invent learner history beyond these lines.',
  ].join(' ');
}

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const { user_id, transcript, context } = await req.json() as OrchestrateRequest;

    const supabaseClient = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
    );

    // Parallel: profile / pending / chat history + Phase-4 progressive brain
    // (same resolver as miga_stream). Do not read user_progress for learner claims.
    const [userProfile, pendingAction, chatHistory, progressiveResult] = await Promise.all([
      supabaseClient.from('user_profiles').select('*').eq('id', user_id).maybeSingle(),
      supabaseClient.from('miga_pending_actions').select('*').eq('user_id', user_id).gt('expires_at', new Date().toISOString()).maybeSingle(),
      supabaseClient.from('chat_history').select('user_message, ai_response').eq('user_id', user_id).order('created_at', { ascending: false }).limit(5),
      supabaseClient.rpc('private_resolve_progressive_context', {
        p_user: user_id,
        p_surface: 'live2d',
        p_limit: 5,
      }),
    ]);

    const user = userProfile.data;
    const pending = pendingAction.data;
    const history = chatHistory.data || [];
    const progressiveContext = (progressiveResult.error ? null : progressiveResult.data) as ProgressiveContext | null;
    if (progressiveResult.error) {
      console.warn('[miga_orchestrate] progressive context unavailable', progressiveResult.error.message || progressiveResult.error);
    }

    const formattedHistory = history.reverse().flatMap((h: any) => [
      { role: 'user', content: h.user_message },
      { role: 'assistant', content: h.ai_response || "..." }
    ]);

    let intent = "GENERAL_CHAT";
    const lowerText = transcript.toLowerCase();

    if (pending && (lowerText.includes("yes") || lowerText.includes("send") || lowerText.includes("do it") || lowerText.includes("sure"))) {
      intent = "CONFIRM_ACTION";
    } else if (lowerText.includes("pdf") || lowerText.includes("notes") || lowerText.includes("material")) {
      intent = "REQUEST_PDF";
    } else if (lowerText.includes("quiz") || lowerText.includes("test") || lowerText.includes("burst")) {
      intent = "REQUEST_QUIZ_BURST";
    } else if (lowerText.includes("plan") || lowerText.includes("schedule")) {
      intent = "REQUEST_STUDY_PLAN";
    } else if (lowerText.includes("weak") || lowerText.includes("bad at") || lowerText.includes("mistake")) {
      intent = "ASK_WEAK_AREAS";
    }

    let responsePayload = {
      intent,
      speak: "",
      needs_confirmation: false,
      proposed_action: null as any,
      ui_state: { status: "idle", hint_text: "" },
      learner_context_source: progressiveContext ? 'private_resolve_progressive_context' : 'none',
    };

    if (intent === "CONFIRM_ACTION") {
      const actionType = pending.action_type;

      await supabaseClient.functions.invoke('miga_whatsapp_send', {
        body: {
          user_id,
          delivery_type: actionType === 'SEND_PDF' ? 'pdf' : (actionType === 'SEND_STUDY_PLAN' ? 'study_plan' : 'quiz_burst'),
          payload: pending.params
        }
      });

      await supabaseClient.from('miga_pending_actions').delete().eq('id', pending.id);

      responsePayload.speak = "On it! Sent to your WhatsApp. Check it out now!";
      responsePayload.ui_state = { status: "sent", hint_text: "Sent to WhatsApp." };

      await saveChatHistory(supabaseClient, user_id, transcript, responsePayload.speak);

      return new Response(JSON.stringify(responsePayload), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
    }

    const topic = topicFromProgressive(progressiveContext);

    if (intent === "REQUEST_QUIZ_BURST") {
      responsePayload.speak = `I can send a 5-question rapid fire on ${topic} to your WhatsApp. Want me to send it?`;
      responsePayload.needs_confirmation = true;
      responsePayload.proposed_action = {
        type: "SEND_QUIZ_BURST",
        params: { topic, count: 5 }
      };
      await storePendingAction(supabaseClient, user_id, "SEND_QUIZ_BURST", { topic, count: 5 });
    }

    else if (intent === "REQUEST_PDF") {
      responsePayload.speak = `I'll generate a summary PDF for ${topic}. It takes a sec. Should I send it to your WhatsApp?`;
      responsePayload.needs_confirmation = true;
      responsePayload.proposed_action = {
        type: "SEND_PDF",
        params: { topic, format: "exam_notes_short" }
      };
      await storePendingAction(supabaseClient, user_id, "SEND_PDF", { topic, format: "exam_notes_short" });
    }

    else if (intent === "REQUEST_STUDY_PLAN") {
      responsePayload.speak = "I can sketch a quick 1-day study plan from your verified next action. Send it to WhatsApp?";
      responsePayload.needs_confirmation = true;
      responsePayload.proposed_action = {
        type: "SEND_STUDY_PLAN",
        params: { duration: "1_day", topic }
      };
      await storePendingAction(supabaseClient, user_id, "SEND_STUDY_PLAN", { duration: "1_day", topic });
    }

    else if (intent === "ASK_WEAK_AREAS") {
      responsePayload.speak = weakAreasSpeak(progressiveContext);
      const recoveryish = (progressiveContext?.claims || []).some((c) => (Number(c.evidence_tier) || 0) >= 3);
      if (recoveryish) {
        responsePayload.needs_confirmation = true;
        responsePayload.proposed_action = {
          type: "SEND_QUIZ_BURST",
          params: { topic, count: 5 }
        };
        await storePendingAction(supabaseClient, user_id, "SEND_QUIZ_BURST", { topic, count: 5 });
      }
    }

    else {
        const isGreeting = ["hello", "hi", "hey"].includes(lowerText.replace(/[^a-z]/g, ''));

        if (isGreeting && history.length === 0) {
             const primaryTitle = clean(progressiveContext?.primary_action?.title, 80);
             if (primaryTitle) {
                responsePayload.speak = `Hey! Your verified next step is ${primaryTitle}. Want a quick 3-question WhatsApp check to lock signal in?`;
                responsePayload.needs_confirmation = true;
                await storePendingAction(supabaseClient, user_id, "SEND_QUIZ_BURST", { topic, count: 3 });
              } else {
                responsePayload.speak = "Hey! I don't have a strong personalization signal yet. Want a quick 1-minute warmup quiz to start building one?";
                responsePayload.needs_confirmation = true;
                await storePendingAction(supabaseClient, user_id, "SEND_QUIZ_BURST", { topic: "General Mixture", count: 3 });
              }
        } else {
            try {
                const aiResponse = await fetch('https://openrouter.ai/api/v1/chat/completions', {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json',
                        'Authorization': `Bearer ${Deno.env.get('OPENROUTER_API_KEY')}`,
                        'HTTP-Referer': 'https://mindgains.ai',
                        'X-Title': 'MindGains'
                    },
                    body: JSON.stringify({
                        model: Deno.env.get('OPENROUTER_MODEL') || 'meta-llama/llama-3.1-8b-instruct',
                        messages: [
                            { role: 'system', content: `You are MiGA, a witty and energetic study mascot (Wolf).
                            Keep responses concise but informative (max 3-4 sentences).
                            If user asks about the quiz/note offer, clarify what it is.
                            If user seems to agree to an action, say "Say 'Yes' to confirm!".
                            Current Context: User has been offered ${pending ? pending.action_type : 'nothing yet'}.
                            LEARNER CONTEXT (Phase-4 progressive; do not invent mastery): ${boundedSystemContext(progressiveContext)}` },
                            ...formattedHistory,
                            { role: 'user', content: transcript }
                        ],
                        max_tokens: 60
                    })
                });

                if (aiResponse.ok) {
                    const aiData = await aiResponse.json();
                    responsePayload.speak = aiData.choices[0].message.content;
                } else {
                    responsePayload.speak = "I didn't quite catch that. Could you say it again?";
                }
            } catch (e) {
                console.error('LLM Error:', e);
                responsePayload.speak = "I'm having a bit of brain fog. Ask me again?";
            }
        }
    }

    if ((globalThis as any).EdgeRuntime?.waitUntil) {
       (globalThis as any).EdgeRuntime.waitUntil(
           saveChatHistory(supabaseClient, user_id, transcript, responsePayload.speak)
       );
    } else {
       saveChatHistory(supabaseClient, user_id, transcript, responsePayload.speak).catch((e: unknown) => console.error(e));
    }

    return new Response(JSON.stringify(responsePayload), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });

  } catch (error) {
    return new Response(JSON.stringify({ error: (error as Error).message }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});

async function saveChatHistory(supabase: any, user_id: string, user_message: string, ai_response: string) {
    if (!ai_response) return;
    try {
        await supabase.from('chat_history').insert({
            user_id,
            user_message,
            ai_response,
            language: 'en'
        });
    } catch (e) {
        console.error("Failed to save history:", e);
    }
}

async function storePendingAction(supabase: any, user_id: string, type: string, params: any) {
  const expiresAt = new Date(Date.now() + 5 * 60 * 1000).toISOString();

  await supabase.from('miga_pending_actions').delete().eq('user_id', user_id);

  const { error } = await supabase.from('miga_pending_actions').insert({
    user_id,
    action_type: type,
    params,
    expires_at: expiresAt,
    created_at: new Date().toISOString()
  });

  if (error) console.error("StoredPending Error:", error);
}
