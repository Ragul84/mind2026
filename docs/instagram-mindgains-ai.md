# MindGainsAI Instagram integration

## Architecture audit

MindGains is an Expo web/mobile client backed by Supabase Edge Functions. `miga_stream` is the existing educational brain: it resolves `user_study_context`, routes NCERT/Samacheer according to exam, retrieves verified sources, and has a guarded verified-PYQ path. `user_profiles.subscription_tier`, synchronised by RevenueCat, remains the Pro source of truth. `weak_topics`, Daily Dose, and user context are available to MIGA for linked users. Google sign-in is Supabase OAuth. WhatsApp already established the webhook deployment convention.

Instagram therefore adds no separate tutor, corpus, entitlement, or subscription store. The only change to MIGA is `persist_history: false`, so public Instagram prompts can use the existing intelligence without being written into private chat history.

## Flow

`Meta webhook -> signature verification -> normalizer -> unique external event -> identity -> quota reservation -> intent router -> optional cached media understanding -> miga_stream -> compact response -> official Graph API reply -> mark sent`.

The webhook acknowledges quickly via `EdgeRuntime.waitUntil`. Its unique `external_event_id` makes retries harmless. A short-lived quota reservation handles concurrent callbacks; only `mark_instagram_interaction_sent` changes it to a billed/successful interaction.

## Feature behavior

Intent routing happens before media retrieval. Standalone learning, revision, Article/quiz prompts, and the launch “wasted enough time scrolling” prompt do not inspect media. Explanations, fact checks and “relevance of this Reel” do. Inaccessible media gets a transparent fallback, while standalone questions still run normally.

`instagram_media_intelligence` caches derived Gemini/media metadata by Instagram media ID. No downloaded Reel is stored. Captions, transcript, visible text and claims are explicitly wrapped as untrusted reference data before reaching MIGA.

## Meta setup and App Review

Configure a professional Instagram account, subscribe its Meta app to the appropriate Instagram webhook fields, and set the callback to `https://<project-ref>.supabase.co/functions/v1/instagram-webhook`. Meta must send `X-Hub-Signature-256`; the function rejects unsigned or invalid payloads. Use the current version configured in `META_GRAPH_API_VERSION`, not a hard-coded deployment value.

Required permissions depend on the final Meta product/API surface and must be confirmed in the current Meta dashboard before review. The expected review scope is Instagram professional-account basic access, comments/mentions read and reply capability, and Instagram messaging for the user-initiated `LINK` DM flow. Do not request permissions that the final app does not use. Provide Meta with a test professional account, test user, callback URL, privacy-policy URL, data-deletion URL/instructions, and a screencast showing a mention, one reply, DM `LINK`, sign-in, confirmation and unlink.

Official starting points: [Instagram API with Facebook Login](https://developers.facebook.com/docs/instagram-platform/instagram-api-with-facebook-login), [Instagram messaging](https://developers.facebook.com/docs/messenger-platform/instagram), and [webhook signature verification](https://developers.facebook.com/docs/graph-api/webhooks/getting-started#verification-requests). Meta availability, permissions, recipient-window rules and comment/mention event shape must be validated against those live docs and the selected product before production activation.

## Secrets and flags

Set the server-side variables listed in `.env.example`: `INSTAGRAM_AI_ENABLED`, reply/media flags, Meta credentials/version/account IDs, guest user UUID, `SITE_URL`, Gemini configuration and all three daily quotas. Keep all credentials in Supabase function secrets. Set `INSTAGRAM_AI_ENABLED=false` as the kill switch; `INSTAGRAM_AI_PUBLIC_REPLIES_ENABLED=false` stops comment writes while preserving deployability.

`INSTAGRAM_GUEST_USER_ID` must be a dedicated, valid `auth.users` UUID with a free/generic study context. It is only used to satisfy existing MIGA retrieval contracts; public prompts are not persisted.

## Linking, privacy and retention

A user DMs `LINK`. The webhook creates a 128-hex-character random one-time token, stores only its SHA-256 hash, expires it in 15 minutes, and binds it to the sender’s scoped Instagram ID. The authenticated `instagram-link-confirm` function rejects replay, expiry, cross-account takeover and silent replacement. The profile page exposes connection status, daily/weekly learning count and disconnect.

Instagram identity, interaction and derived intelligence tables are RLS enabled with no public policies. Raw media is transient only. Private or inaccessible content is never scraped or claimed as viewed.

## Operations

Monitor interaction `response_status`, `error_category`, latency, cache hit and usage fields. Add a scheduled retention job before launch to remove expired link tokens, released reservations and expired media intelligence. Alerts should watch Meta 4xx/429s, provider failures, reply failures and duplicate-event rates. Meta rate-limit responses are not retried in a loop by this function; retain failed interaction records for controlled operator retry/dead-letter processing.

## Deployment order

1. Apply `20260902000000_instagram_mindgains_ai.sql`.
2. Create the dedicated guest auth user and set all function secrets/flags.
3. Deploy `instagram-webhook`, `instagram-link-confirm`, and `instagram-account`; deploy updated `miga_stream`.
4. Configure and verify the Meta webhook with a test professional account.
5. Run the test file and manually exercise the reviewer flow.
6. Turn on public replies only after App Review/Advanced Access and permission verification are complete.
