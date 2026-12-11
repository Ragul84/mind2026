// MindGainsAI Instagram webhook. It accepts only signed Meta callbacks and keeps
// Meta payloads at this boundary. Learning/retrieval stays in miga_stream.
import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import {
  clarifyingQuestion, cleanInstagramPrompt, detectReplyLanguage, isMetaCdnUrl, isSelfHarm, isSelfMention, selfHarmReplyText,
  isSignatureValid, isUsableMediaSummary, MEDIA_SCHEMA, MENTION_POOL_ID, normalizeMetaPayload, parsePyqContext, parseMediaSummary,
  PRIVATE_REPLY_MAX_BYTES, respondInstagramV3, routeInstagramIntent, sha256Hex, shareToDmShortcut, stripSelfMentions, utf8Bytes,
  type InstagramLearningRequest, type InstagramReplyPlan, type InstagramRoute, type MediaAccessState, type MediaSummary, type V3Deps, type V3Outcome, type VerifiedPyq,
} from '../_shared/instagram.ts';
import { costMicrosForTokens, estimateTokensFromChars, logAiCost } from '../_shared/aiCostLogger.ts';
import {
  budgetState, buildMediaPrompt, cachedDepth, depthSatisfies, envUsd, imagePart, maxTokensForDepth, mediaRequestBody, parseFrameServiceResponse, planMediaRead, shouldEscalateModel, singleFlight,
  type BudgetState, type FramePayload, type ReadDepth,
} from '../_shared/instagram_cheap.ts';
import { downscaleAll } from '../_shared/instagram_image.ts';
import { istDayStartIso, limitAction, limitKind, limitReachedText, noticeScope, quotaPlan, replyModelTier, SIGNUP_URL, tierLimits, trialAllows, type QuotaPlan, type QuotaTier } from '../_shared/instagram_limits.ts';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL') || '';
const SERVICE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';
const META_TOKEN = Deno.env.get('META_WEBHOOK_VERIFY_TOKEN') || '';
const META_SECRET = Deno.env.get('META_APP_SECRET') || '';
// Webhooks configured under the Instagram-login use case are signed with the
// separate Instagram app secret rather than the Meta app secret.
const INSTAGRAM_APP_SECRET = Deno.env.get('INSTAGRAM_APP_SECRET') || '';
const META_ACCESS_TOKEN = Deno.env.get('META_ACCESS_TOKEN') || '';
const META_VERSION = Deno.env.get('META_GRAPH_API_VERSION') || 'v23.0';
const IG_ACCOUNT_ID = Deno.env.get('INSTAGRAM_PROFESSIONAL_ACCOUNT_ID') || '';
const IG_ACCOUNT_USERNAME = (Deno.env.get('INSTAGRAM_AI_USERNAME') || 'mindgainsai').replace(/^@/, '').toLowerCase();
const GUEST_USER_ID = Deno.env.get('INSTAGRAM_GUEST_USER_ID') || '';
const SITE_URL = (Deno.env.get('SITE_URL') || 'https://mindgains.ai').replace(/\/$/, '');
const enabled = () => Deno.env.get('INSTAGRAM_AI_ENABLED') === 'true';
const publicRepliesEnabled = () => Deno.env.get('INSTAGRAM_AI_PUBLIC_REPLIES_ENABLED') !== 'false';
// Reading the post (slides, image, video) is on by default: answers must be anchored on it.
const mediaEnabled = () => Deno.env.get('INSTAGRAM_MEDIA_ANALYSIS_ENABLED') !== 'false';
const videoEnabled = () => Deno.env.get('INSTAGRAM_AI_VIDEO_ENABLED') !== 'false';
// v3: private replies (DM a commenter via comment_id) need Meta Advanced Access for
// instagram_business_manage_messages / instagram_manage_messages. OFF until App Review passes.
const privateRepliesEnabled = () => Deno.env.get('INSTAGRAM_PRIVATE_REPLIES_ENABLED') === 'true';
// v3: request-based PYQ hook on roast replies; shown only when a verified PYQ exists.
const pyqHookEnabled = () => Deno.env.get('INSTAGRAM_PYQ_HOOK_ENABLED') !== 'false';
const mediaLimits = () => ({
  slides: Math.max(1, Math.min(20, Number(Deno.env.get('INSTAGRAM_MEDIA_MAX_SLIDES') || 10))),
  imageBytes: Number(Deno.env.get('INSTAGRAM_MEDIA_MAX_IMAGE_MB') || 8) * 1024 * 1024,
  videoBytes: Number(Deno.env.get('INSTAGRAM_MEDIA_MAX_VIDEO_MB') || 20) * 1024 * 1024,
  minConfidence: Number(Deno.env.get('INSTAGRAM_MEDIA_MIN_CONFIDENCE') || 0.5),
});
// Quotas: every non-Pro Instagram user gets a LIFETIME free trial (default 10 replies,
// per Instagram user, linking doesn't reset it); Pro 50 per IST day; shared tag pool 500/day;
// global 5000/day. See _shared/instagram_limits.ts.
const limits = () => tierLimits((k) => Deno.env.get(k));
// Free tiers reply on INSTAGRAM_REPLY_ECONOMY_MODEL, Pro on the main reply model.
const freeUsesEconomy = () => Deno.env.get('INSTAGRAM_FREE_TIER_ECONOMY_MODEL') !== 'false';
const db = createClient(SUPABASE_URL, SERVICE_KEY);
// Meta doesn't identify who wrote a mention, so mentions share one daily pool (limits().mentionPool).
const OPENROUTER_KEY = () => Deno.env.get('OPENROUTER_API_KEY') || '';
// Post reading, tiered (cheap mode). All three are current, non-expiring OpenRouter models
// (checked 2026-09-28; google/gemini-2.5-flash and -flash-lite expire 2026-10-20).
//   tier 1  INSTAGRAM_MEDIA_MODEL           images, slides, covers, keyframes
//   tier 2  INSTAGRAM_MEDIA_ESCALATE_MODEL  re-read once when tier 1 is unsure
//   video   INSTAGRAM_VIDEO_MODEL           full video+audio, only without a frame service
const MEDIA_MODEL = () => Deno.env.get('INSTAGRAM_MEDIA_MODEL') || 'qwen/qwen3.8-flash';
const ESCALATE_MODEL = () => Deno.env.get('INSTAGRAM_MEDIA_ESCALATE_MODEL') ?? 'google/gemini-3.1-flash-lite';
const VIDEO_MODEL = () => Deno.env.get('INSTAGRAM_VIDEO_MODEL') || 'google/gemini-3.1-flash-lite';
const cheapConfig = () => {
  const num = (k: string, d: number, lo: number, hi: number) => { const n = Number(Deno.env.get(k) ?? d); return Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : d; };
  return {
    frameServiceUrl: Deno.env.get('INSTAGRAM_FRAME_SERVICE_URL') || '',
    frameServiceToken: Deno.env.get('INSTAGRAM_FRAME_SERVICE_TOKEN') || '',
    frames: num('INSTAGRAM_FRAME_COUNT', 6, 2, 8),
    frameMaxSide: num('INSTAGRAM_FRAME_MAX_SIDE', 640, 256, 1280),
    transcript: Deno.env.get('INSTAGRAM_FRAME_TRANSCRIPT') === 'never' ? 'never' : 'auto',
    imageMaxSide: num('INSTAGRAM_MEDIA_IMAGE_MAX_SIDE', 768, 0, 2048),
    resizeBudgetMs: num('INSTAGRAM_MEDIA_RESIZE_BUDGET_MS', 900, 0, 5000),
    // Without a frame service, a question that needs the video reads the full video on the cheap video model.
    fullVideoFallback: Deno.env.get('INSTAGRAM_MEDIA_FULL_VIDEO_FALLBACK') !== 'false',
    escalateBelow: num('INSTAGRAM_MEDIA_ESCALATE_BELOW', 0.6, 0, 1),
    // Daily USD caps (UTC day, all users). soft: cheapest depth / economy reply model; hard: no new reads / no replies. 0 = off.
    mediaSoftUsd: envUsd(Deno.env.get('INSTAGRAM_MEDIA_DAILY_BUDGET_USD'), 2),
    mediaHardUsd: envUsd(Deno.env.get('INSTAGRAM_MEDIA_DAILY_HARD_CAP_USD'), 4),
    replySoftUsd: envUsd(Deno.env.get('INSTAGRAM_REPLY_DAILY_BUDGET_USD'), 3),
    replyHardUsd: envUsd(Deno.env.get('INSTAGRAM_REPLY_DAILY_HARD_CAP_USD'), 6),
  };
};
const TAGGED = new RegExp(`@${IG_ACCOUNT_USERNAME}\\b`, 'i');

const asString = (value: unknown) => typeof value === 'string' ? value : '';
const toBase64 = (bytes: Uint8Array) => {
  let value = '';
  for (let offset = 0; offset < bytes.length; offset += 0x8000) value += String.fromCharCode(...bytes.subarray(offset, offset + 0x8000));
  return btoa(value);
};

async function graph(path: string, init: RequestInit = {}) {
  return fetch(`https://graph.facebook.com/${META_VERSION}/${path}`, { ...init, headers: { Authorization: `Bearer ${META_ACCESS_TOKEN}`, 'Content-Type': 'application/json', ...(init.headers || {}) } });
}

async function sendCommentReply(commentId: string, message: string) {
  const response = await graph(`${encodeURIComponent(commentId)}/replies`, { method: 'POST', body: JSON.stringify({ message }) });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(`meta_reply_${response.status}:${body?.error?.code || 'unknown'}`);
  return asString(body.id);
}

async function sendMentionReply(mediaId: string, commentId: string, message: string) {
  const response = await graph(`${encodeURIComponent(IG_ACCOUNT_ID)}/mentions`, { method: 'POST', body: JSON.stringify({ media_id: mediaId, comment_id: commentId, message }) });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(`meta_mention_reply_${response.status}:${body?.error?.code || 'unknown'}`);
  return asString(body.id);
}

// Fills in the text and media of a mention; the webhook only carries IDs.
async function hydrateMention(request: InstagramLearningRequest): Promise<Record<string, any> | null> {
  const fields = `mentioned_comment.comment_id(${request.commentId}){id,text,media{id,caption,media_type,media_url,thumbnail_url,permalink,username}}`;
  const response = await graph(`${encodeURIComponent(IG_ACCOUNT_ID)}?fields=${encodeURIComponent(fields)}`);
  const body = await response.json().catch(() => ({}));
  const comment = body?.mentioned_comment;
  if (!response.ok || !asString(comment?.text)) {
    // Record the failure so a dropped mention is visible, not silent.
    await db.from('instagram_interactions').insert({ external_event_id: request.eventId, instagram_scoped_user_id: MENTION_POOL_ID, surface: 'comment', comment_id: request.commentId || null, media_id: request.mediaId || null, raw_prompt: '', normalized_prompt: '', response_status: 'failed', error_category: `mention_hydration_${response.status}:${body?.error?.code || 'no_text'}:${String(body?.error?.message || '').slice(0, 120)}` });
    return null;
  }
  request.rawPrompt = comment.text;
  request.cleanedPrompt = cleanInstagramPrompt(comment.text);
  // Meta's docs list no author on mentioned comments; try anyway in a separate
  // call so a refusal can't break the main lookup. With an author, limits are per user.
  const author = await graph(`${encodeURIComponent(IG_ACCOUNT_ID)}?fields=${encodeURIComponent(`mentioned_comment.comment_id(${request.commentId}){username,from{id,username}}`)}`)
    .then((r) => r.ok ? r.json() : null).catch(() => null);
  const username = asString(author?.mentioned_comment?.username || author?.mentioned_comment?.from?.username).toLowerCase();
  if (username) { request.username = username; request.instagramUserId = `ig:${username}`; }
  console.log(JSON.stringify({ event: 'instagram_mention_author', eventId: request.eventId, found: !!username }));
  const media = comment.media || null;
  // Carousel slides are fetched separately so an unsupported expansion can't break the lookup above.
  if (media?.media_type === 'CAROUSEL_ALBUM') {
    const kids = await graph(`${encodeURIComponent(IG_ACCOUNT_ID)}?fields=${encodeURIComponent(`mentioned_comment.comment_id(${request.commentId}){media{children{media_type,media_url,thumbnail_url}}}`)}`)
      .then((r) => r.ok ? r.json() : null).catch(() => null);
    media.children = kids?.mentioned_comment?.media?.children?.data || [];
  }
  return media;
}

// For a reply inside a thread: the student's original question and our last reply.
async function threadContext(parentId: string): Promise<string> {
  const response = await graph(`${encodeURIComponent(parentId)}?fields=${encodeURIComponent('text,replies{username,text,timestamp}')}`);
  if (!response.ok) return '';
  const parent = await response.json().catch(() => ({}));
  const ours = (parent?.replies?.data || []).filter((r: any) => String(r.username || '').toLowerCase() === IG_ACCOUNT_USERNAME);
  const last = ours[ours.length - 1]?.text;
  if (!last) return '';
  return `Student asked: ${asString(parent.text).slice(0, 500)}\nYou replied: ${asString(last).slice(0, 900)}`;
}

// Meta Private Replies: one message per comment, within 7 days, text <= 1,000 bytes.
// recipient.comment_id (not an IGSID) is what makes it a private reply.
async function sendPrivateReply(commentId: string, text: string) {
  if (!privateRepliesEnabled()) throw new Error('private_replies_disabled');
  if (utf8Bytes(text) > PRIVATE_REPLY_MAX_BYTES) throw new Error('private_reply_too_long');
  const response = await graph(`${encodeURIComponent(IG_ACCOUNT_ID)}/messages`, { method: 'POST', body: JSON.stringify({ recipient: { comment_id: commentId }, message: { text } }) });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(`meta_private_reply_${response.status}:${body?.error?.code || 'unknown'}`);
  return asString(body.message_id || body.id);
}

async function sendDm(recipientId: string, text: string) {
  // The endpoint is intentionally centralized; permissions and recipient window
  // are enforced by Meta. This does not attempt to message users outside it.
  const response = await graph(`${encodeURIComponent(IG_ACCOUNT_ID)}/messages`, { method: 'POST', body: JSON.stringify({ recipient: { id: recipientId }, message: { text } }) });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(`meta_dm_${response.status}:${body?.error?.code || 'unknown'}`);
  return asString(body.message_id || body.id);
}

// Our own media: fields plus carousel slides.
async function getMedia(mediaId: string): Promise<Record<string, any> | null> {
  if (!mediaId || !META_ACCESS_TOKEN) return null;
  const response = await graph(`${encodeURIComponent(mediaId)}?fields=id,caption,media_type,media_url,thumbnail_url,permalink,timestamp`);
  if (!response.ok) return null;
  const media = await response.json().catch(() => null);
  if (media?.media_type === 'CAROUSEL_ALBUM') {
    const kids = await graph(`${encodeURIComponent(mediaId)}/children?fields=media_type,media_url,thumbnail_url`).then((r) => r.ok ? r.json() : null).catch(() => null);
    media.children = kids?.data || [];
  }
  return media;
}

type MediaAsset = { bytes: Uint8Array; mime: string };
type MediaRef = { key: string; media: Record<string, any> };
type MediaReading = { summary: MediaSummary | null; state: MediaAccessState; cacheHit: boolean; model?: string; hash?: string; caption?: string; depth?: ReadDepth; plan?: string };

// Meta-issued URLs only, never a user supplied URL; bounded by size and time.
async function fetchAssetDetailed(url: string, maxBytes: number): Promise<{ asset: MediaAsset | null; reason?: 'too_large' | 'failed' }> {
  if (!url || !isMetaCdnUrl(url)) return { asset: null, reason: 'failed' };
  try {
    const asset = await fetch(url, { signal: AbortSignal.timeout(20_000) });
    const length = Number(asset.headers.get('content-length') || 0);
    if (!asset.ok || length > maxBytes) { await asset.body?.cancel(); return { asset: null, reason: asset.ok ? 'too_large' : 'failed' }; }
    const bytes = new Uint8Array(await asset.arrayBuffer());
    if (bytes.byteLength > maxBytes) return { asset: null, reason: 'too_large' };
    if (!bytes.byteLength) return { asset: null, reason: 'failed' };
    return { asset: { bytes, mime: (asset.headers.get('content-type') || 'application/octet-stream').split(';')[0].trim() } };
  } catch { return { asset: null, reason: 'failed' }; }
}
const fetchAsset = async (url: string, maxBytes: number) => (await fetchAssetDetailed(url, maxBytes)).asset;
const fromBase64 = (b64: string) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));

// ---- Daily budgets (UTC day, from ai_cost_daily; cached ~60 s per isolate plus local accruals) ----
const spendCache = new Map<string, { at: number; usd: number }>();
async function spentTodayUsd(feature: string): Promise<number> {
  const hit = spendCache.get(feature);
  if (hit && Date.now() - hit.at < 60_000) return hit.usd;
  const day = new Date().toISOString().slice(0, 10);
  const { data, error } = await db.from('ai_cost_daily').select('cost_micros').eq('usage_date', day).eq('feature', feature).limit(5000);
  // Unknown spend never blocks a reply: treat a failed read as 0 (logged).
  if (error) { console.error(JSON.stringify({ event: 'instagram_budget_read_failed', feature, error: String(error.message || error).slice(0, 120) })); return hit?.usd ?? 0; }
  const usd = (data || []).reduce((s: number, r: any) => s + (Number(r.cost_micros) || 0), 0) / 1e6;
  spendCache.set(feature, { at: Date.now(), usd });
  return usd;
}
const accrue = (feature: string, usd: number) => { const hit = spendCache.get(feature); if (hit) hit.usd += usd; };
async function mediaBudget(): Promise<BudgetState> {
  const c = cheapConfig();
  if (!(c.mediaSoftUsd > 0 || c.mediaHardUsd > 0)) return 'ok';
  return budgetState(await spentTodayUsd('instagram_media'), c.mediaSoftUsd, c.mediaHardUsd);
}
async function replyBudget(): Promise<BudgetState> {
  const c = cheapConfig();
  if (!(c.replySoftUsd > 0 || c.replyHardUsd > 0)) return 'ok';
  return budgetState(await spentTodayUsd('instagram_reply'), c.replySoftUsd, c.replyHardUsd);
}

// ---- Asset collection per depth ----
type Collected = { assets: MediaAsset[]; withheldVideo: boolean; partialReason?: string; depth: ReadDepth; transcript?: string; transcriptSource?: string; frameTimes?: Array<number | null>; sttCostUsd?: number; resized?: number };

// Keyframes + transcript from the external frame service (Supabase edge can't decode video).
async function fetchKeyframes(videoUrl: string): Promise<FramePayload | null> {
  const c = cheapConfig();
  if (!c.frameServiceUrl || !isMetaCdnUrl(videoUrl)) return null;
  try {
    const res = await fetch(c.frameServiceUrl, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(c.frameServiceToken ? { Authorization: `Bearer ${c.frameServiceToken}` } : {}) }, body: JSON.stringify({ video_url: videoUrl, frames: c.frames, max_side: c.frameMaxSide, transcript: c.transcript }), signal: AbortSignal.timeout(60_000) });
    if (!res.ok) { await res.body?.cancel(); console.error(JSON.stringify({ event: 'instagram_frames_failed', status: res.status })); return null; }
    return parseFrameServiceResponse(await res.json().catch(() => null), Math.max(c.frames, 8));
  } catch (error) { console.error(JSON.stringify({ event: 'instagram_frames_failed', error: String(error).slice(0, 120) })); return null; }
}

async function collectAssets(media: Record<string, any>, depth: ReadDepth): Promise<Collected> {
  const lim = mediaLimits();
  const c = cheapConfig();
  const type = asString(media.media_type).toUpperCase();
  const small = async (list: MediaAsset[], side = c.imageMaxSide) => { const r = await downscaleAll(list, side, c.resizeBudgetMs); return { list: r.assets, resized: r.resized }; };
  if (type === 'CAROUSEL_ALBUM') {
    const slides = (Array.isArray(media.children) ? media.children : []).slice(0, lim.slides);
    const fetched = await Promise.all(slides.map((s: any) => fetchAsset(asString(s.media_type) === 'VIDEO' ? asString(s.thumbnail_url || s.media_url) : asString(s.media_url), lim.imageBytes)));
    const assets: MediaAsset[] = fetched.filter((a): a is MediaAsset => !!a && a.mime.startsWith('image/'));
    if (!assets.length && media.media_url) { const cover = await fetchAsset(asString(media.media_url), lim.imageBytes); if (cover) assets.push(cover); }
    const s = await small(assets);
    return { assets: s.list, withheldVideo: false, depth: 'slides', resized: s.resized };
  }
  if (type === 'VIDEO' || type === 'REELS') {
    const videoUrl = asString(media.media_url);
    let partialReason = !videoUrl ? 'video_withheld_cover_only' : !videoEnabled() ? 'video_reading_disabled_cover_only' : undefined;
    if (depth === 'frames' && videoUrl && videoEnabled()) {
      const frames = await fetchKeyframes(videoUrl);
      if (frames) return { assets: frames.frames.map((f) => ({ bytes: fromBase64(f.data), mime: f.mime })), withheldVideo: false, depth: 'frames', transcript: frames.transcript, transcriptSource: frames.transcriptSource, frameTimes: frames.frames.map((f) => f.t), sttCostUsd: frames.sttCostUsd };
      partialReason = 'keyframes_unavailable_cover_only';
      depth = c.fullVideoFallback ? 'video' : 'cover';
    }
    if (depth === 'video' && videoUrl && videoEnabled()) {
      const { asset: video, reason } = await fetchAssetDetailed(videoUrl, lim.videoBytes);
      if (video) return { assets: [{ ...video, mime: video.mime.startsWith('video/') ? video.mime : 'video/mp4' }], withheldVideo: false, depth: 'video' };
      partialReason = reason === 'too_large' ? `video_over_${Math.round(lim.videoBytes / 1048576)}mb_cover_only` : 'video_unreadable_cover_only';
    }
    // Cover depth on purpose (cheap first) is not "partial" in the withheld sense, but the
    // reply still must not claim it watched the video: flag it as a cover-only read.
    if (!partialReason && depth === 'cover') partialReason = 'cover_only';
    const cover = await fetchAsset(asString(media.thumbnail_url), lim.imageBytes);
    const s = await small(cover ? [cover] : []);
    return { assets: s.list, withheldVideo: !videoUrl, partialReason: cover ? partialReason : undefined, depth: 'cover', resized: s.resized };
  }
  const single = await fetchAsset(asString(media.media_url || media.thumbnail_url), type ? lim.imageBytes : Math.max(lim.imageBytes, lim.videoBytes));
  if (!single) return { assets: [], withheldVideo: false, depth: 'image' };
  if (single.mime.startsWith('image/')) { const s = await small([single]); return { assets: s.list, withheldVideo: false, depth: 'image', resized: s.resized }; }
  // A DM-shared URL that turned out to be a video: full video only (no frame service URL for it).
  return { assets: single.mime.startsWith('video/') && videoEnabled() ? [single] : [], withheldVideo: false, depth: 'video' };
}

// OpenRouter when its key is set, else Gemini directly. Media is sent inline as base64.
// Reasoning is OFF: thinking tokens are billed as output and add nothing to extraction.
async function describeMedia(assets: MediaAsset[], model: string, depth: ReadDepth, prompt: string): Promise<{ summary: MediaSummary; model: string; inputTokens: number; outputTokens: number; costUsd: number | null }> {
  if (OPENROUTER_KEY()) {
    const parts = assets.map((a) => a.mime.startsWith('video/')
      ? { type: 'video_url', video_url: { url: `data:${a.mime};base64,${toBase64(a.bytes)}` } }
      : imagePart(a.mime, toBase64(a.bytes)));
    const res = await fetch('https://openrouter.ai/api/v1/chat/completions', { method: 'POST', headers: { Authorization: `Bearer ${OPENROUTER_KEY()}`, 'Content-Type': 'application/json' }, body: JSON.stringify(mediaRequestBody(model, prompt, parts, depth)), signal: AbortSignal.timeout(90_000) });
    if (!res.ok) throw new Error(`openrouter_media_${res.status}`);
    const body = await res.json();
    const text = asString(body?.choices?.[0]?.message?.content);
    const cost = Number(body?.usage?.cost);
    return { summary: parseMediaSummary(text), model, inputTokens: Number(body?.usage?.prompt_tokens) || 0, outputTokens: Number(body?.usage?.completion_tokens) || estimateTokensFromChars(text.length), costUsd: Number.isFinite(cost) && cost >= 0 ? cost : null };
  }
  const gModel = Deno.env.get('INSTAGRAM_GEMINI_MODEL') || 'gemini-3.1-flash-lite';
  const gemini = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${gModel}:generateContent?key=${Deno.env.get('GEMINI_API_KEY')}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ contents: [{ parts: [{ text: prompt }, ...assets.map((a) => ({ inlineData: { mimeType: a.mime, data: toBase64(a.bytes) } }))] }], generationConfig: { responseMimeType: 'application/json', maxOutputTokens: maxTokensForDepth(depth), temperature: 0.1, mediaResolution: 'MEDIA_RESOLUTION_LOW', thinkingConfig: { thinkingBudget: 0 } } }), signal: AbortSignal.timeout(60_000) });
  if (!gemini.ok) throw new Error(`gemini_${gemini.status}`);
  const body = await gemini.json();
  const text = asString(body?.candidates?.[0]?.content?.parts?.[0]?.text);
  return { summary: parseMediaSummary(text), model: gModel, inputTokens: Number(body?.usageMetadata?.promptTokenCount) || 0, outputTokens: Number(body?.usageMetadata?.candidatesTokenCount) || estimateTokensFromChars(text.length), costUsd: null };
}

const stateOf = (s: MediaSummary): MediaAccessState => isUsableMediaSummary(s, mediaLimits().minConfidence) ? (s.partial ? 'PARTIAL_MEDIA' : 'FULL_MEDIA') : 'LOW_CONFIDENCE';

// One read at one depth: collect, describe on the tier-1 model, escalate the model once
// if unsure, log cost, write the shared cache row (keyed by media id, not by user).
async function readAtDepth(ref: MediaRef, depth: ReadDepth, costUserId: string, budget: BudgetState): Promise<MediaReading> {
  const caption = asString(ref.media.caption) || undefined;
  const c = cheapConfig();
  const got = await collectAssets(ref.media, depth);
  if (!got.assets.length) return { summary: null, state: 'PRIVATE_OR_INACCESSIBLE', cacheHit: false, caption };
  const prompt = buildMediaPrompt(got.depth, { caption, transcript: got.transcript, transcriptSource: got.transcriptSource, frameTimes: got.frameTimes });
  const tier1 = got.depth === 'video' ? VIDEO_MODEL() : MEDIA_MODEL();
  let described = await describeMedia(got.assets, tier1, got.depth, prompt);
  let costUsd = (described.costUsd ?? costMicrosForTokens(described.model, described.inputTokens, described.outputTokens) / 1e6) + (got.sttCostUsd || 0);
  const models = [described.model];
  // An unsure cover escalates to keyframes (readMedia), not to a pricier model.
  if (got.depth !== 'cover' && shouldEscalateModel(described.summary, described.model, ESCALATE_MODEL(), c.escalateBelow, budget)) {
    try {
      const second = await describeMedia(got.assets, ESCALATE_MODEL(), got.depth, prompt);
      costUsd += second.costUsd ?? costMicrosForTokens(second.model, second.inputTokens, second.outputTokens) / 1e6;
      models.push(second.model);
      if (second.summary.confidence >= described.summary.confidence) described = second;
    } catch (error) { console.error(JSON.stringify({ event: 'instagram_media_escalate_failed', error: String(error).slice(0, 120) })); }
  }
  const summary = described.summary;
  // A Reel read only from its cover (on purpose, withheld, unreadable or too large)
  // rarely shows the full topic: cap confidence and flag it so replies say so.
  if (got.withheldVideo || got.partialReason) { summary.confidence = Math.min(summary.confidence, 0.6); summary.partial = true; summary.partial_reason = got.partialReason || 'video_withheld_cover_only'; }
  const usable = isUsableMediaSummary(summary, mediaLimits().minConfidence);
  const hash = (await sha256Hex(JSON.stringify(summary))).slice(0, 32);
  accrue('instagram_media', costUsd);
  void logAiCost({ userId: costUserId, feature: 'instagram_media', model: models.join('+'), inputTokens: described.inputTokens, outputTokens: described.outputTokens, costMicros: Math.ceil(costUsd * 1e6) });
  await db.from('instagram_media_intelligence').upsert({
    platform: 'instagram', media_id: ref.key, media_type: asString(ref.media.media_type) || 'UNKNOWN',
    summary: [summary.topic, ...summary.key_points].filter(Boolean).join(' | ').slice(0, 2000), transcript: summary.transcript_excerpt || got.transcript?.slice(0, 6000) || null,
    spoken_claims: [], visible_text: summary.on_screen_text ? [summary.on_screen_text] : [], topics: [summary.topic, summary.subject].filter(Boolean), educational_concepts: summary.key_points,
    provider: OPENROUTER_KEY() ? 'openrouter' : 'gemini', model: described.model,
    metadata: { schema: MEDIA_SCHEMA, structured: summary, hash, model: described.model, models, depth: got.depth, cost_usd: Number(costUsd.toFixed(6)), transcript_source: got.transcriptSource || null, resized: got.resized || 0, permalink: ref.media.permalink || null, assets: got.assets.length, withheld_video: got.withheldVideo, partial: !!summary.partial, partial_reason: summary.partial_reason || null },
    // Low-confidence readings are retried sooner.
    expires_at: new Date(Date.now() + (usable ? 30 : 1) * 864e5).toISOString(),
  });
  return { summary, state: usable ? (summary.partial ? 'PARTIAL_MEDIA' : 'FULL_MEDIA') : 'LOW_CONFIDENCE', cacheHit: false, model: described.model, hash, caption, depth: got.depth };
}

// ---- Global in-flight dedupe: one read per media id across concurrent requests ----
// In-isolate: a shared promise. Across isolates: a short lock row in the same cache table
// (platform 'instagram_lock', PK (platform, media_id)); a waiter polls the cache instead
// of paying for the same read. Any lock error just proceeds (a duplicate read, not a failure).
const inflight = new Map<string, Promise<MediaReading>>();
const LOCK_PLATFORM = 'instagram_lock';
async function takeLock(key: string): Promise<boolean> {
  const row = { platform: LOCK_PLATFORM, media_id: key, media_type: 'LOCK', provider: 'lock', model: 'lock', summary: '', metadata: { schema: 'lock' }, expires_at: new Date(Date.now() + 90_000).toISOString() };
  const first = await db.from('instagram_media_intelligence').insert(row);
  if (!first.error) return true;
  if (first.error.code !== '23505') return true;
  // Held: steal it only if expired.
  const stale = await db.from('instagram_media_intelligence').delete().eq('platform', LOCK_PLATFORM).eq('media_id', key).lt('expires_at', new Date().toISOString()).select('media_id');
  if (stale.data?.length) return !(await db.from('instagram_media_intelligence').insert(row)).error;
  return false;
}
const releaseLock = (key: string) => db.from('instagram_media_intelligence').delete().eq('platform', LOCK_PLATFORM).eq('media_id', key).then(() => undefined, () => undefined);

type CachedRow = { summary: MediaSummary; depth: ReadDepth; model?: string; hash?: string };
async function loadCached(ref: MediaRef): Promise<CachedRow | null> {
  const cached = await db.from('instagram_media_intelligence').select('metadata').eq('platform', 'instagram').eq('media_id', ref.key).eq('metadata->>schema', MEDIA_SCHEMA).gt('expires_at', new Date().toISOString()).maybeSingle();
  const meta = cached.data?.metadata;
  // Re-parse cached rows so the keyword backup sets `sensitive` on rows cached before the flag existed.
  if (!meta?.structured) return null;
  return { summary: parseMediaSummary(JSON.stringify(meta.structured)), depth: cachedDepth(meta, asString(ref.media.media_type)), model: meta.model, hash: meta.hash };
}

// Reads what the post actually teaches at the cheapest depth that answers the question.
// The caption is only a weak hint (in the reading prompt and for the reply plan).
async function readMedia(ref: MediaRef, costUserId: string, ask: { route: InstagramRoute; prompt: string }): Promise<MediaReading> {
  const caption = asString(ref.media.caption) || undefined;
  const c = cheapConfig();
  const fromCache = (row: CachedRow, plan: string): MediaReading => ({ summary: row.summary, state: stateOf(row.summary), cacheHit: true, model: row.model, hash: row.hash, caption, depth: row.depth, plan });
  let cached = await loadCached(ref);
  const noReader = !mediaEnabled() || !(OPENROUTER_KEY() || Deno.env.get('GEMINI_API_KEY'));
  const budget = noReader ? 'hard' as BudgetState : await mediaBudget();
  const planFor = (row: CachedRow | null) => planMediaRead({
    mediaType: asString(ref.media.media_type), route: ask.route, prompt: ask.prompt,
    cached: row ? { depth: row.depth, confidence: row.summary.confidence } : null,
    videoAvailable: !!asString(ref.media.media_url) && videoEnabled(), frameService: !!c.frameServiceUrl, fullVideoFallback: c.fullVideoFallback, budget, escalateBelow: c.escalateBelow,
  });
  let plan = planFor(cached);
  if (plan.action === 'use_cache' && cached) return fromCache(cached, plan.reason);
  if (plan.action === 'none') {
    if (budget === 'hard' && !noReader) console.log(JSON.stringify({ event: 'instagram_media_budget_skip', mediaKey: ref.key }));
    return { summary: null, state: 'PARTIAL_MEDIA', cacheHit: false, caption, plan: plan.reason };
  }
  // Up to two passes: cheap depth first, then keyframes if the cheap reading was unsure.
  let reading: MediaReading | null = null;
  for (let pass = 0; pass < 2 && plan.action === 'read'; pass++) {
    const depth = plan.depth!;
    const flightKey = `${ref.key}|${depth}`;
    reading = await singleFlight(inflight, flightKey, async () => {
      const lockKey = `${ref.key}:${depth}`;
      const mine = await takeLock(lockKey).catch(() => true);
      if (!mine) {
        // Someone else is reading this post right now: wait for their cache row (<= ~20 s).
        for (let i = 0; i < 10; i++) {
          await new Promise((r) => setTimeout(r, 2000));
          const row = await loadCached(ref);
          if (row && depthSatisfies(row.depth, depth)) return fromCache(row, 'deduped_wait');
        }
      }
      try { return await readAtDepth(ref, depth, costUserId, budget); }
      finally { if (mine) await releaseLock(lockKey); }
    });
    console.log(JSON.stringify({ event: 'instagram_media_depth', mediaKey: ref.key, depth: reading.depth || depth, reason: plan.reason, confidence: reading.summary?.confidence ?? null, cacheHit: reading.cacheHit }));
    reading.plan = plan.reason;
    if (!reading.summary || !reading.depth) break;
    cached = { summary: reading.summary, depth: reading.depth, model: reading.model, hash: reading.hash };
    plan = planFor(cached);
  }
  return reading!;
}

// Resolves which post the request is about and reads it. Never throws: a
// failed read means "ask which topic", not "answer from the whole corpus".
async function loadPostContent(request: InstagramLearningRequest, mentionMedia: Record<string, any> | null, costUserId: string, route: InstagramRoute): Promise<MediaReading> {
  try {
    let ref: MediaRef | null = null;
    if (request.mention) ref = mentionMedia ? { key: asString(mentionMedia.id) || request.mediaId || '', media: mentionMedia } : null;
    else if (request.mediaId) { const media = await getMedia(request.mediaId); ref = media ? { key: request.mediaId, media } : null; }
    else if (request.dmMedia) {
      const own = request.dmMedia.mediaId ? await getMedia(request.dmMedia.mediaId) : null;
      if (own) ref = { key: request.dmMedia.mediaId!, media: own };
      else if (request.dmMedia.url && isMetaCdnUrl(request.dmMedia.url)) {
        const key = request.dmMedia.mediaId || `dm:${(await sha256Hex(request.dmMedia.url.split('?')[0])).slice(0, 32)}`;
        // A share's URL may be an image or a video; the downloaded content type decides.
        ref = { key, media: { id: key, media_type: request.dmMedia.kind === 'reel' ? 'VIDEO' : '', media_url: request.dmMedia.url, caption: request.dmMedia.title } };
      }
    }
    if (!ref?.key) { console.log(JSON.stringify({ event: 'instagram_media_inaccessible', eventId: request.eventId, mediaId: request.mediaId || null })); return { summary: null, state: 'PRIVATE_OR_INACCESSIBLE', cacheHit: false }; }
    const reading = await readMedia(ref, costUserId, { route, prompt: request.cleanedPrompt });
    console.log(JSON.stringify({ event: reading.cacheHit ? 'instagram_media_cache_hit' : 'instagram_media_read', eventId: request.eventId, mediaKey: ref.key, state: reading.state, depth: reading.depth || null, plan: reading.plan || null, confidence: reading.summary?.confidence ?? null }));
    return reading;
  } catch (error) {
    console.error(JSON.stringify({ event: 'instagram_media_failed', eventId: request.eventId, error: String(error).slice(0, 200) }));
    return { summary: null, state: 'PRIVATE_OR_INACCESSIBLE', cacheHit: false };
  }
}

type MigaResult = { answer: string; model: string; retrievalSources: unknown[] };

// economy: daily reply budget past its soft cap -> miga_stream uses INSTAGRAM_REPLY_ECONOMY_MODEL.
async function migaAnswer(plan: InstagramReplyPlan, userId: string, economy = false): Promise<MigaResult> {
  if (!GUEST_USER_ID && !userId) throw new Error('instagram_guest_user_not_configured');
  const response = await fetch(`${SUPABASE_URL}/functions/v1/miga_stream`, { method: 'POST', headers: { Authorization: `Bearer ${SERVICE_KEY}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ surface: 'instagram', user_id: userId || GUEST_USER_ID, messages: plan.messages, retrieval_query: plan.retrievalQuery, max_tokens: plan.maxTokens, mode: 'chat', persist_history: false, ...(economy ? { economy: true } : {}) }), signal: AbortSignal.timeout(55_000) });
  if (!response.ok) throw new Error(`miga_${response.status}`);
  const body = await response.json().catch(() => null);
  const answer = asString(body?.answer);
  if (!answer) throw new Error('miga_empty_answer');
  return { answer, model: asString(body?.model), retrievalSources: Array.isArray(body?.retrieval_sources) ? body.retrieval_sources : [] };
}

// Verified PYQs through miga_stream's pyq_lookup (the app's own PYQ filters). Any error = no PYQ.
async function lookupVerifiedPyqs(exam: string, topic: string): Promise<VerifiedPyq[]> {
  const response = await fetch(`${SUPABASE_URL}/functions/v1/miga_stream`, { method: 'POST', headers: { Authorization: `Bearer ${SERVICE_KEY}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ surface: 'instagram', pyq_lookup: { exam, topic } }), signal: AbortSignal.timeout(15_000) }).catch(() => null);
  if (!response?.ok) return [];
  const body = await response.json().catch(() => null);
  return parsePyqContext(asString(body?.pyq_context)).rows;
}

function v3Deps(userId: string, onResult: (r: MigaResult) => void, overrides: Partial<V3Deps> = {}): V3Deps {
  return {
    answer: async (plan) => { const r = await migaAnswer(plan, userId); onResult(r); return r.answer; },
    lookupPyq: lookupVerifiedPyqs,
    privateRepliesEnabled: privateRepliesEnabled(),
    pyqHookEnabled: pyqHookEnabled(),
    ...overrides,
  };
}

// One private reply per comment: a guard row keyed on the comment id; the unique
// external_event_id makes a second attempt fail with 23505 (no schema change needed).
async function claimPrivateReply(request: InstagramLearningRequest, commentId: string): Promise<string | null> {
  const inserted = await db.from('instagram_interactions').insert({ external_event_id: `private_reply:${commentId}`, instagram_scoped_user_id: request.instagramUserId, surface: 'comment', comment_id: commentId, media_id: request.mediaId || null, raw_prompt: '', normalized_prompt: '', intent: 'PRIVATE_REPLY', response_status: 'processing' }).select('id').maybeSingle();
  if (inserted.error) { if (inserted.error.code === '23505') return null; throw inserted.error; }
  return inserted.data?.id || null;
}

// Comment age for the 7-day window: webhook timestamp, else ask the Graph API.
async function commentCreatedAt(request: InstagramLearningRequest): Promise<string | undefined> {
  if (request.createdAt) return request.createdAt;
  if (!request.commentId) return undefined;
  const response = await graph(`${encodeURIComponent(request.commentId)}?fields=timestamp`).catch(() => null);
  const body = response?.ok ? await response.json().catch(() => null) : null;
  return asString(body?.timestamp) || undefined;
}

// Sends what respondInstagramV3 decided. A private reply that can't be sent
// (already used, Meta error) falls back to a public answer, never to silence.
async function deliverV3(request: InstagramLearningRequest, outcome: V3Outcome): Promise<{ replyId: string; text: string; privateReplyId?: string; privateReplyError?: string }> {
  if (outcome.privateReply) {
    const { commentId, first, rest } = outcome.privateReply;
    let guardId: string | null = null;
    try {
      guardId = await claimPrivateReply(request, commentId);
      if (!guardId) throw new Error('private_reply_already_sent');
      const privateReplyId = await sendPrivateReply(commentId, first);
      await db.from('instagram_interactions').update({ response_status: 'sent', reply_id: privateReplyId, updated_at: new Date().toISOString() }).eq('id', guardId);
      // Parts 2+ wait for the student's "MORE" (Meta allows follow-ups only after they reply).
      // Needs migration 20260928000000_instagram_private_reply_queue.sql; non-fatal without it.
      if (rest.length) {
        const queued = await db.from('instagram_private_reply_queue').insert({ comment_id: commentId, instagram_scoped_user_id: request.instagramUserId, sender_id: request.senderId || null, pending_messages: rest, expires_at: new Date(Date.now() + 7 * 864e5).toISOString() });
        if (queued.error) console.warn(JSON.stringify({ event: 'instagram_private_reply_queue_failed', eventId: request.eventId, error: String(queued.error.message || queued.error).slice(0, 160) }));
      }
      const replyId = await postReply(request, outcome.publicText);
      return { replyId, text: outcome.publicText, privateReplyId };
    } catch (error) {
      const privateReplyError = String(error).slice(0, 120);
      if (guardId) await db.from('instagram_interactions').update({ response_status: 'failed', error_category: privateReplyError }).eq('id', guardId);
      console.warn(JSON.stringify({ event: 'instagram_private_reply_fallback', eventId: request.eventId, error: privateReplyError }));
      const text = outcome.fallbackPublicText || outcome.publicText;
      return { replyId: await postReply(request, text), text, privateReplyError };
    }
  }
  const replyId = await postReply(request, outcome.publicText);
  // DM surface: a long note continues in further messages (inside the 24-hour window they opened).
  if (request.surface === 'dm') for (const part of outcome.dmFollowUps || []) await sendDm(request.instagramUserId, part);
  return { replyId, text: outcome.publicText };
}

// "MORE" in a DM releases the next held part of a private-reply study note. Not billed.
async function releaseQueuedNote(request: InstagramLearningRequest): Promise<boolean> {
  if (request.surface !== 'dm' || !/^(?:more|part ?2|next)\b/i.test(request.cleanedPrompt)) return false;
  const { data, error } = await db.from('instagram_private_reply_queue').select('id,pending_messages').eq('sender_id', request.senderId || request.instagramUserId).gt('expires_at', new Date().toISOString()).order('created_at', { ascending: false }).limit(1).maybeSingle();
  if (error || !data || !Array.isArray(data.pending_messages) || !data.pending_messages.length) return false;
  const [next, ...remaining] = data.pending_messages as string[];
  await sendDm(request.instagramUserId, next);
  await db.from('instagram_private_reply_queue').update({ pending_messages: remaining, updated_at: new Date().toISOString() }).eq('id', data.id);
  return true;
}

async function postReply(request: InstagramLearningRequest, text: string) {
  // Our handle in a reply loops back as a mention webhook; never include it.
  const message = stripSelfMentions(text, IG_ACCOUNT_USERNAME);
  if (request.surface === 'comment' && !publicRepliesEnabled()) throw new Error('public_replies_disabled');
  return request.mention ? sendMentionReply(request.mediaId || '', request.commentId || '', message)
    : request.surface === 'comment' ? sendCommentReply(request.parentId || request.commentId || '', message) : sendDm(request.instagramUserId, message);
}

// At most one limit-reached reply per Instagram user per IST day; after that, silence.
// Atomic via claim_instagram_limit_notice (migration 20260928010000, not applied yet);
// until it exists, a best-effort check of today's interactions (two simultaneous
// over-limit comments could then both get the notice).
async function claimLimitNotice(instagramUserId: string, interactionId: string, scope: 'once' | 'daily' = 'daily'): Promise<boolean> {
  if (scope === 'once') {
    // Trial used up: once ever (claim_instagram_trial_notice, migration 20260929000000, not applied yet).
    const once = await db.rpc('claim_instagram_trial_notice', { p_instagram_user_id: instagramUserId, p_interaction_id: interactionId });
    if (!once.error) return once.data === true;
    const { data, error } = await db.from('instagram_interactions').select('id').eq('instagram_scoped_user_id', instagramUserId).eq('error_category', 'trial_limit_notice').neq('id', interactionId).limit(1);
    if (error) return false;
    return !data?.length;
  }
  const rpc = await db.rpc('claim_instagram_limit_notice', { p_instagram_user_id: instagramUserId, p_interaction_id: interactionId });
  if (!rpc.error) return rpc.data === true;
  const { data, error } = await db.from('instagram_interactions').select('id').eq('instagram_scoped_user_id', instagramUserId).gte('created_at', istDayStartIso()).like('error_category', '%_limit_notice').neq('id', interactionId).limit(1);
  if (error) return false; // unknown -> stay silent rather than risk repeats
  return !data?.length;
}

// Limit reached (free trial, Pro daily, global or budget): one short reply in the comment's
// language (trial: once ever; the rest: once per IST day), then nothing. Not billed; no model call.
async function limitReached(request: InstagramLearningRequest, interactionId: string, started: number, category: 'trial' | 'daily' | 'global_cap' | 'budget', text: string) {
  const claimed = await claimLimitNotice(request.instagramUserId, interactionId, category === 'trial' ? 'once' : 'daily');
  const action = limitAction({ allowed: false, safety: false, noticeClaimed: claimed });
  let replyId: string | null = null;
  if (action === 'notify') replyId = await postReply(request, text);
  await db.from('instagram_interactions').update({ response_status: 'limited', reply_id: replyId, error_category: `${category}_limit_${action === 'notify' ? 'notice' : 'silent'}`, answer_text: action === 'notify' ? text : null, latency_ms: Date.now() - started }).eq('id', interactionId).then(() => {}, () => {});
  console.log(JSON.stringify({ event: 'instagram_limit_reached', eventId: request.eventId, category, action }));
}

// Pro = the linked MindGains account's subscription tier (same values reserve_instagram_usage checks).
async function isProAccount(mindgainsUserId: string | null | undefined): Promise<boolean> {
  if (!mindgainsUserId) return false;
  const { data } = await db.from('user_profiles').select('subscription_tier').eq('id', mindgainsUserId).maybeSingle();
  return ['pro', 'pro_monthly', 'pro_annual'].includes(String(data?.subscription_tier || ''));
}

type Quota = { allowed: boolean; tier: QuotaTier; used?: number; limit: number; mode: 'trial' | 'daily' };
// Free trial (lifetime, per Instagram user) or a daily limit (Pro, shared tag pool). The trial
// is atomic via reserve_instagram_trial (migration 20260929000000, not applied yet); until then
// it counts billed replies (usage_counted) here and reserves through the daily RPC with the
// trial size as its (non-binding) daily limit, so global caps and mark-sent work unchanged.
async function reserveQuota(interactionId: string, instagramUserId: string, mindgainsUserId: string | null, plan: QuotaPlan, proLimit: number): Promise<Quota> {
  const daily = async (limit: number) => {
    const q = await db.rpc('reserve_instagram_usage', { p_interaction_id: interactionId, p_instagram_user_id: instagramUserId, p_mindgains_user_id: mindgainsUserId, p_anonymous_limit: limit, p_linked_free_limit: limit, p_pro_limit: proLimit });
    if (q.error) throw q.error;
    return q.data;
  };
  if (plan.mode === 'daily') { const d = await daily(plan.limit); return { allowed: !!d.allowed, tier: (d.tier || 'anonymous') as QuotaTier, used: d.used, limit: Number(d.limit) || plan.limit, mode: 'daily' }; }
  const rpc = await db.rpc('reserve_instagram_trial', { p_interaction_id: interactionId, p_instagram_user_id: instagramUserId, p_mindgains_user_id: mindgainsUserId, p_trial_size: plan.limit });
  if (!rpc.error) return { allowed: !!rpc.data?.allowed, tier: (rpc.data?.tier || 'anonymous') as QuotaTier, used: rpc.data?.used, limit: plan.limit, mode: 'trial' };
  const { count, error } = await db.from('instagram_interactions').select('id', { count: 'exact', head: true }).eq('instagram_scoped_user_id', instagramUserId).eq('usage_counted', true);
  if (error) throw error;
  const used = count || 0;
  if (!trialAllows(used, plan.limit)) return { allowed: false, tier: mindgainsUserId ? 'free' : 'anonymous', used, limit: plan.limit, mode: 'trial' };
  const d = await daily(plan.limit);
  return { allowed: !!d.allowed, tier: (d.tier || 'anonymous') as QuotaTier, used, limit: plan.limit, mode: 'trial' };
}

// Registered = this Instagram username was given on the mindgains.ai early-access form.
async function isRegistered(request: InstagramLearningRequest) {
  const username = request.instagramUserId.startsWith('ig:') ? request.instagramUserId.slice(3) : '';
  if (!username) return false;
  const { data } = await db.from('waitlist').select('id').ilike('instagram_handle', username).limit(1);
  return !!data?.length;
}

// Cost guard: total replies across everyone per IST day.
async function globalCapReached() {
  const today = new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 10);
  const { count } = await db.from('instagram_usage_reservations').select('*', { count: 'exact', head: true }).eq('usage_date', today).in('status', ['reserved', 'sent']);
  return (count || 0) >= limits().global;
}

// "@mindgains_ai link 123456": binds this Instagram username to the MindGains
// account that created the code in the app. Doesn't count against limits.
async function handleLinkCode(request: InstagramLearningRequest, code: string) {
  const inserted = await db.from('instagram_interactions').insert({ external_event_id: request.eventId, instagram_scoped_user_id: request.instagramUserId, surface: request.surface, comment_id: request.commentId || null, media_id: request.mediaId || null, raw_prompt: 'link ******', normalized_prompt: 'link ******', intent: 'LINK', response_status: 'processing' }).select('id').maybeSingle();
  if (inserted.error) { if (inserted.error.code === '23505') return; throw inserted.error; }
  if (!inserted.data) return;
  let reply: string;
  if (request.instagramUserId === MENTION_POOL_ID) reply = `I couldn't see who you are here. Tag us with "link ${code}" in a comment on one of our posts instead.`;
  else {
    const now = new Date().toISOString();
    const { data: row } = await db.from('instagram_link_codes').select('mindgains_user_id').eq('code', code).is('used_at', null).gt('expires_at', now).maybeSingle();
    if (!row) reply = `That code didn't work or has expired. Get a fresh one in the MindGains app → Profile → Connect Instagram.`;
    else {
      // One Instagram account per MindGains account: release any earlier link first.
      await db.from('instagram_identities').update({ mindgains_user_id: null, linked_at: null, updated_at: now }).eq('mindgains_user_id', row.mindgains_user_id);
      await db.from('instagram_identities').update({ mindgains_user_id: row.mindgains_user_id, linked_at: now, updated_at: now }).eq('instagram_scoped_user_id', request.instagramUserId);
      await db.from('instagram_link_codes').update({ used_at: now }).eq('code', code);
      reply = `✅ Linked! @${request.username || request.instagramUserId.replace(/^ig:/, '')} is now connected to your MindGains account, so your plan's daily answers apply here.`;
    }
  }
  const replyId = await postReply(request, reply);
  await db.from('instagram_interactions').update({ response_status: 'sent', reply_id: replyId, updated_at: new Date().toISOString() }).eq('id', inserted.data.id);
}

// Mentions whose comment is one of our own replies (Meta re-delivers them).
async function isOwnReply(commentId?: string) {
  if (!commentId) return false;
  const { data } = await db.from('instagram_interactions').select('reply_id').eq('reply_id', commentId).limit(1);
  return isSelfMention({ commentId, knownReplyIds: (data || []).map((r: any) => asString(r.reply_id)), ownUsername: IG_ACCOUNT_USERNAME, ownId: IG_ACCOUNT_ID });
}

async function processRequest(request: InstagramLearningRequest) {
  const started = Date.now();
  if (!enabled() || request.instagramUserId === IG_ACCOUNT_ID) return;
  console.log(JSON.stringify({ event: 'instagram_mention_received', eventId: request.eventId, surface: request.surface, mention: !!request.mention, mediaId: request.mediaId || null, dmMedia: request.dmMedia?.kind || null }));
  let mentionMedia: Record<string, any> | null = null;
  if (request.mention) {
    const { data: seen } = await db.from('instagram_interactions').select('id').eq('external_event_id', request.eventId).maybeSingle();
    if (seen) return; // already answered (e.g. also delivered as a `comments` event)
    if (await isOwnReply(request.commentId)) { console.log(JSON.stringify({ event: 'instagram_self_mention_skipped', eventId: request.eventId })); return; }
    mentionMedia = await hydrateMention(request);
    if (isSelfMention({ authorUsername: request.username, knownReplyIds: [], ownUsername: IG_ACCOUNT_USERNAME })) return;
    if (!request.cleanedPrompt) return;
  }
  // Only the shared pool (author unknown) has no identity; everyone else can be linked to MindGains.
  const { data: identity } = request.instagramUserId === MENTION_POOL_ID ? { data: null } : await db.from('instagram_identities').upsert({ instagram_scoped_user_id: request.instagramUserId, username: request.username || null, updated_at: new Date().toISOString() }, { onConflict: 'instagram_scoped_user_id' }).select('mindgains_user_id').maybeSingle();
  if (request.surface === 'dm' && request.cleanedPrompt === 'LINK') {
    const token = crypto.randomUUID().replace(/-/g, '') + crypto.randomUUID().replace(/-/g, '');
    const hash = await sha256Hex(token);
    await db.from('instagram_link_tokens').insert({ instagram_scoped_user_id: request.instagramUserId, token_hash: hash, expires_at: new Date(Date.now() + 15 * 60e3).toISOString() });
    await sendDm(request.instagramUserId, `Connect MindGains securely: ${SITE_URL}/connect/instagram?token=${token}\nThis one-time link expires in 15 minutes.`);
    return;
  }
  if (!request.cleanedPrompt || request.cleanedPrompt === 'LINK') return;
  const linkCode = request.surface === 'comment' ? request.cleanedPrompt.match(/^link\s*[:#-]?\s*(\d{6})\b/i)?.[1] : undefined;
  if (linkCode) return handleLinkCode(request, linkCode);
  const inserted = await db.from('instagram_interactions').insert({ external_event_id: request.eventId, instagram_scoped_user_id: request.instagramUserId, mindgains_user_id: identity?.mindgains_user_id || null, surface: request.surface, comment_id: request.commentId || null, media_id: request.mediaId || request.dmMedia?.mediaId || null, raw_prompt: request.rawPrompt, normalized_prompt: request.cleanedPrompt }).select('id').maybeSingle();
  if (inserted.error) { if (inserted.error.code === '23505') return; throw inserted.error; }
  if (!inserted.data) return;
  const interactionId = inserted.data.id;
  // v3: "MORE" in a DM releases the next part of a private-reply study note (not billed).
  if (await releaseQueuedNote(request)) { await db.from('instagram_interactions').update({ response_status: 'sent', intent: 'NOTE_MORE' }).eq('id', interactionId); return; }
  // Creator insights: whose post students tag us under. Separate write so a missing column can't block replies.
  await db.from('instagram_interactions').update({ media_owner_username: request.mention ? asString(mentionMedia?.username) || null : IG_ACCOUNT_USERNAME, media_permalink: asString(mentionMedia?.permalink) || null }).eq('id', interactionId).then(() => {}, () => {});
  // A reply in a thread we already answered is a follow-up to that answer, whatever its wording.
  const thread = request.parentId && !request.mention ? await threadContext(request.parentId) : '';
  if (request.parentId && !thread && !TAGGED.test(request.rawPrompt)) return;
  const underPost = !!(request.mediaId || request.dmMedia);
  const routed = routeInstagramIntent(request.cleanedPrompt, { underPost, inThread: !!thread });
  const route: InstagramRoute = thread && !routed.postAction && !routed.requiresMedia && routed.intent !== 'HOOK_REPLY' ? { intent: 'THREAD_FOLLOW_UP', requiresMedia: false } : routed;
  await db.from('instagram_interactions').update({ response_status: 'processing', intent: route.intent, media_required: route.requiresMedia }).eq('id', interactionId);
  // v3: "send to my DM" under someone else's reel: we can't private-reply there, so ask for a share (not billed).
  const shareText = shareToDmShortcut(route, request.surface, request.mention, request.cleanedPrompt);
  if (shareText) {
    const replyId = await postReply(request, shareText);
    await db.from('instagram_interactions').update({ response_status: 'sent', reply_id: replyId, error_category: 'share_reel_to_dm', answer_text: shareText, latency_ms: Date.now() - started }).eq('id', interactionId).then(() => {}, () => {});
    return;
  }
  // Safety replies are exempt from every limit and budget: a fixed template, no model call, not billed.
  const limitLang = detectReplyLanguage(request.cleanedPrompt);
  if (limitAction({ allowed: false, safety: isSelfHarm(request.cleanedPrompt), noticeClaimed: false }) === 'safety') {
    const text = selfHarmReplyText(limitLang);
    const replyId = await postReply(request, text);
    await db.from('instagram_interactions').update({ response_status: 'sent', reply_id: replyId, error_category: 'safety_exempt', answer_text: text, latency_ms: Date.now() - started }).eq('id', interactionId).then(() => {}, () => {});
    return;
  }
  if (await globalCapReached()) return limitReached(request, interactionId, started, 'global_cap', limitReachedText('capacity', limitLang, { limit: 0, pro: 0 }));
  // Daily reply budget (USD, all users): hard cap -> a fixed capacity reply, no model call;
  // soft cap -> economy reply model and no guard re-asks (templates instead).
  const replyBudgetState = await replyBudget().catch(() => 'ok' as BudgetState);
  if (replyBudgetState === 'hard') {
    console.log(JSON.stringify({ event: 'instagram_budget_skip', eventId: request.eventId, feature: 'instagram_reply' }));
    return limitReached(request, interactionId, started, 'budget', limitReachedText('capacity', limitLang, { limit: 0, pro: 0 }));
  }
  const lim = limits();
  const mentionPool = request.instagramUserId === MENTION_POOL_ID;
  const linked = !!identity?.mindgains_user_id;
  const pro = linked && await isProAccount(identity?.mindgains_user_id);
  const quota = await reserveQuota(interactionId, request.instagramUserId, identity?.mindgains_user_id || null, quotaPlan(lim, { pro, mentionPool }), lim.pro);
  const tier = quota.tier;
  if (!quota.allowed) {
    const kind = limitKind({ pro, mentionPool, linked, registered: !linked && !pro && !mentionPool && quota.mode === 'trial' && await isRegistered(request) });
    return limitReached(request, interactionId, started, noticeScope(kind) === 'once' ? 'trial' : 'daily', limitReachedText(kind, limitLang, { limit: quota.limit, pro: lim.pro }));
  }
  // Free tiers (and everyone past the reply budget's soft cap) use the economy reply model.
  const economy = replyModelTier(tier, replyBudgetState === 'soft', freeUsesEconomy()) === 'economy';
  const allowReask = replyBudgetState !== 'soft';
  const linkedUserId = identity?.mindgains_user_id || '';
  let answer: string;
  let clarified = false;
  let log: Record<string, unknown> = {};
  let outcome: V3Outcome | null = null;
  // Upsell lines go only into DMs, and the per-surface cap applies to the combined text.
  let upsell = '';
  if (quota.mode === 'trial' && !mentionPool) {
    if (quota.used === 0) upsell = `💡 You get ${lim.trial} free replies in total. For ${lim.pro} a day: early access at ${SIGNUP_URL}, then MindGains Pro in the app.`;
    else if (quota.used === 2) upsell = '📌 Follow us for a daily exam fact.';
  }
  {
    // General path: any request under a post gets the full post reading, whatever
    // its wording (the model decides what to do with it). Only the NEET hook reply skips it.
    const wantMedia = underPost && route.intent !== 'HOOK_REPLY';
    const reading: MediaReading = wantMedia ? await loadPostContent(request, mentionMedia, linkedUserId || GUEST_USER_ID, route) : { summary: null, state: 'STANDALONE', cacheHit: false };
    const usable = isUsableMediaSummary(reading.summary, mediaLimits().minConfidence);
    await db.from('instagram_interactions').update({ media_access_state: reading.state, media_cache_hit: reading.cacheHit }).eq('id', interactionId);
    if (route.requiresMedia && !usable && !route.sendToDm) {
      // Unreadable post + a request that only makes sense with it ("summarise",
      // "tamil la sollu"): ask, don't guess. Self-contained requests still go to the model.
      answer = clarifyingQuestion(route.postAction);
      clarified = true;
      log = { media_context_hash: reading.hash || null, model: null, retrieval_sources: [] };
    } else {
      let migaResult: MigaResult | null = null;
      const createdAt = route.sendToDm || route.intent === 'HOOK_REPLY' ? await commentCreatedAt(request) : request.createdAt;
      outcome = await respondInstagramV3({
        prompt: request.cleanedPrompt, surface: request.surface, route, media: usable ? reading.summary : null, caption: reading.caption, thread,
        mention: request.mention, commentId: request.commentId, createdAt, upsell, postUnreadable: underPost && !usable && route.intent !== 'HOOK_REPLY',
      }, v3Deps(linkedUserId, (r) => { migaResult = r; }, {
        answer: async (plan: InstagramReplyPlan) => {
          // Private learner context only in a linked user's own DM, never in public comments or for the shared guest.
          if (request.surface === 'dm' && linkedUserId && ['NEXT_BEST_ACTION', 'REVISION', 'BORED_SCROLLING_INTERVENTION', 'STANDALONE_LEARNING'].includes(route.intent)) {
            const { data } = await db.from('weak_topics').select('subject,topic,next_due_at,strength').eq('user_id', linkedUserId).eq('status', 'active').lte('next_due_at', new Date().toISOString()).order('strength', { ascending: true }).limit(1);
            if (data?.[0]) plan.messages[1].content += `\n\nLINKED LEARNER CONTEXT (private, use only if genuinely useful): due weak topic ${data[0].subject} / ${data[0].topic}.`;
          }
          const r = await migaAnswer(plan, linkedUserId, economy);
          migaResult = r;
          return r.answer;
        },
        allowReask,
      }));
      answer = outcome.publicText;
      const mr = migaResult as MigaResult | null;
      log = { media_context_hash: usable ? reading.hash || null : null, model: mr?.model || null, retrieval_sources: mr?.retrievalSources || [] };
      console.log(JSON.stringify({ event: 'instagram_v3_decision', eventId: request.eventId, kind: outcome.kind, style: outcome.style, profile: outcome.profile, language: outcome.language, hook: outcome.hook ? { concept: outcome.hook.concept, mode: outcome.hook.mode, source: outcome.hook.pyq.sourceId } : null, hookSkipped: outcome.hookSkipped || null, privateReply: outcome.privateReply ? { parts: 1 + outcome.privateReply.rest.length } : null, privateReplyCheck: outcome.privateReplyCheck || null, partial: !!reading.summary?.partial }));
    }
  }
  let finalText: string;
  let replyId: string;
  if (outcome) { const sent = await deliverV3(request, outcome); finalText = sent.text; replyId = sent.replyId; }
  else { finalText = stripSelfMentions(answer, IG_ACCOUNT_USERNAME); replyId = await postReply(request, finalText); }
  if (quota.allowed && !clarified && (outcome?.billable ?? true)) await db.rpc('mark_instagram_interaction_sent', { p_interaction_id: interactionId, p_reply_id: replyId });
  // A clarifying question is not billed: the reservation is left to expire.
  else await db.from('instagram_interactions').update({ response_status: clarified || outcome ? 'sent' : 'limited', reply_id: replyId, error_category: clarified ? 'clarify_unreadable_post' : null }).eq('id', interactionId);
  // Audit trail (needs migration 20260927030000_instagram_interaction_audit.sql); non-fatal if not applied yet.
  const audit = await db.from('instagram_interactions').update({ ...log, answer_text: finalText, latency_ms: Date.now() - started }).eq('id', interactionId);
  if (audit.error) console.warn(JSON.stringify({ event: 'instagram_audit_write_failed', eventId: request.eventId, error: String(audit.error.message || audit.error).slice(0, 160) }));
  console.log(JSON.stringify({ event: clarified ? 'instagram_clarify_sent' : 'instagram_reply_sent', quotaMode: quota.mode, eventId: request.eventId, intent: route.intent, latencyMs: Date.now() - started }));
}

// Dry run for the accuracy test (scripts/instagram-eval.mjs): same routing,
// media reading and persona as a live reply, but nothing is posted or stored.
// `media_summary` skips the vision call and `dry_run` skips the reply model,
// so routing/prompt checks cost nothing.
async function evaluate(req: Request) {
  // Only a service-role key may run evals; Supabase's admin API is the judge
  // (the key may differ in format from the one injected into this function).
  const key = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
  const admin = key ? await fetch(`${SUPABASE_URL}/auth/v1/admin/users?per_page=1`, { headers: { apikey: key, Authorization: `Bearer ${key}` } }) : null;
  if (!admin?.ok) return new Response('Forbidden', { status: 403 });
  const body = await req.json().catch(() => ({}));
  const rawPrompt = asString(body.prompt);
  if (!rawPrompt) return Response.json({ error: 'prompt required' }, { status: 400 });
  const surface = body.surface === 'dm' ? 'dm' : 'comment';
  const cleanedPrompt = cleanInstagramPrompt(rawPrompt);
  const slides: string[] = Array.isArray(body.slides_base64) ? body.slides_base64.filter((s: unknown) => typeof s === 'string') : body.media_base64 ? [asString(body.media_base64)] : [];
  const underPost = !!(slides.length || body.media_summary || body.under_post);
  const thread = asString(body.thread);
  const routed = routeInstagramIntent(cleanedPrompt, { underPost, inThread: !!thread });
  const route: InstagramRoute = thread && !routed.postAction && !routed.requiresMedia && routed.intent !== 'HOOK_REPLY' ? { intent: 'THREAD_FOLLOW_UP', requiresMedia: false } : routed;
  let summary: MediaSummary | null = null;
  if (body.media_summary) summary = parseMediaSummary(JSON.stringify(body.media_summary));
  else if (slides.length) {
    // Same cheap-mode read as live: downscaled images on the tier-1 model (override with read_model);
    // depth 'frames' treats the images as keyframes and uses body.transcript.
    const raw = slides.map((b64) => ({ bytes: Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)), mime: asString(body.mime) || 'image/jpeg' }));
    const depth: ReadDepth = body.depth === 'frames' || body.depth === 'cover' ? body.depth : raw.length > 1 ? 'slides' : 'image';
    const assets = (await downscaleAll(raw, depth === 'frames' ? cheapConfig().frameMaxSide : cheapConfig().imageMaxSide, cheapConfig().resizeBudgetMs)).assets;
    const prompt = buildMediaPrompt(depth, { caption: asString(body.caption), transcript: asString(body.transcript), transcriptSource: body.transcript ? 'eval' : undefined, frameTimes: depth === 'frames' ? assets.map(() => null) : undefined });
    summary = (await describeMedia(assets, asString(body.read_model) || MEDIA_MODEL(), depth, prompt)).summary;
  }
  const usable = isUsableMediaSummary(summary, mediaLimits().minConfidence);
  const started = Date.now();
  const mention = body.mention === true;
  const share = shareToDmShortcut(route, surface, mention, cleanedPrompt, summary?.language);
  if (share) return Response.json({ intent: route.intent, route, media: summary, kind: 'share_to_dm', answer: share, latencyMs: 0 });
  if (route.requiresMedia && !usable && !route.sendToDm) return Response.json({ intent: route.intent, route, media: summary, clarify: true, answer: clarifyingQuestion(route.postAction), latencyMs: 0 });
  // Simulation knobs (nothing is ever sent from /eval): private_replies simulates the
  // flag; pyq_context replaces the verified-PYQ lookup; model_output replaces the model.
  let plan: InstagramReplyPlan | null = null;
  let migaResult: MigaResult | null = null;
  // model_outputs: canned replies for the first call and each guard re-ask; running
  // out simulates a failed re-ask (no quota), which exercises the fallbacks.
  const cannedSeq = Array.isArray(body.model_outputs) ? body.model_outputs.map((x: unknown) => String(x)) : null;
  let cannedCall = 0;
  const outcome = await respondInstagramV3({ prompt: cleanedPrompt, surface, route, media: usable ? summary : null, caption: asString(body.caption), thread, mention, commentId: asString(body.comment_id) || 'eval-comment', createdAt: asString(body.comment_created_at) || undefined, postUnreadable: underPost && !usable }, {
    answer: async (p) => {
      if (!plan) plan = p;
      if (cannedSeq) { if (cannedCall >= cannedSeq.length) throw new Error('canned_outputs_exhausted'); return cannedSeq[cannedCall++]; }
      if (typeof body.model_output === 'string') return body.model_output;
      if (body.dry_run) return '';
      migaResult = await migaAnswer(p, '');
      return migaResult.answer;
    },
    lookupPyq: typeof body.pyq_context === 'string' ? async () => parsePyqContext(body.pyq_context).rows : lookupVerifiedPyqs,
    privateRepliesEnabled: typeof body.private_replies === 'boolean' ? body.private_replies : privateRepliesEnabled(),
    pyqHookEnabled: pyqHookEnabled(),
  });
  const p = plan as InstagramReplyPlan | null;
  const mr = migaResult as MigaResult | null;
  if (body.dry_run && typeof body.model_output !== 'string' && !cannedSeq) return Response.json({ intent: route.intent, route, media: summary, plan: p, language: outcome.language, answer: null });
  return Response.json({
    intent: route.intent, route, media: summary, kind: outcome.kind, style: outcome.style, profile: outcome.profile, language: outcome.language,
    captionUsed: p?.captionUsed ?? false, retrievalQuery: p?.retrievalQuery ?? '', retrievalSources: mr?.retrievalSources || [],
    shape: outcome.style, structured: outcome.structured ?? null, guards: outcome.guards || [], modelCalls: outcome.modelCalls ?? 0, hints: p?.hints || [], userMessage: p?.messages?.[1]?.content || '',
    answer: outcome.publicText, dmFollowUps: outcome.dmFollowUps || [], privateReply: outcome.privateReply || null, fallbackPublicText: outcome.fallbackPublicText || null,
    privateReplyCheck: outcome.privateReplyCheck || null, hook: outcome.hook ? { concept: outcome.hook.concept, mode: outcome.hook.mode, line: outcome.hook.line, pyqSource: outcome.hook.pyq.sourceId } : null, hookSkipped: outcome.hookSkipped || null,
    latencyMs: Date.now() - started,
  });
}

serve(async (req) => {
  const url = new URL(req.url);
  if (req.method === 'POST' && url.pathname.endsWith('/eval')) return evaluate(req).catch((error) => Response.json({ error: String(error).slice(0, 300) }, { status: 500 }));
  if (req.method === 'GET') {
    const valid = url.searchParams.get('hub.mode') === 'subscribe' && url.searchParams.get('hub.verify_token') === META_TOKEN;
    return new Response(valid ? url.searchParams.get('hub.challenge') || '' : 'Forbidden', { status: valid ? 200 : 403 });
  }
  if (req.method !== 'POST') return new Response('Method not allowed', { status: 405 });
  const raw = await req.text();
  const signature = req.headers.get('x-hub-signature-256');
  if (!(await isSignatureValid(raw, signature, META_SECRET)) && !(await isSignatureValid(raw, signature, INSTAGRAM_APP_SECRET))) return new Response('Invalid signature', { status: 401 });
  let payload: unknown; try { payload = JSON.parse(raw); } catch { return new Response('Malformed payload', { status: 400 }); }
  const requests = normalizeMetaPayload(payload, { id: IG_ACCOUNT_ID, username: IG_ACCOUNT_USERNAME });
  // Acknowledge immediately; EdgeRuntime keeps work alive after Meta receives 200.
  const work = Promise.all(requests.map(async (item) => { try { await processRequest(item); } catch (error) { const category = String(error).slice(0, 120); await db.from('instagram_interactions').update({ response_status: 'failed', error_category: category, updated_at: new Date().toISOString() }).eq('external_event_id', item.eventId); console.error(JSON.stringify({ event: 'instagram_reply_failed', eventId: item.eventId, error: category })); } }));
  // @ts-ignore Supabase Edge Runtime extension
  if (globalThis.EdgeRuntime?.waitUntil) globalThis.EdgeRuntime.waitUntil(work); else await work;
  return Response.json({ received: requests.length });
});
