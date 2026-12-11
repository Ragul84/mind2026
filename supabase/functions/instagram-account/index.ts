import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { istDayStartIso, tierLimits } from '../_shared/instagram_limits.ts';

const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, content-type, apikey, x-client-info' };
const CODE_TTL_MS = 30 * 60e3;

serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  const url = Deno.env.get('SUPABASE_URL') || ''; const anon = Deno.env.get('SUPABASE_ANON_KEY') || ''; const service = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';
  const auth = req.headers.get('Authorization') || ''; const userClient = createClient(url, anon, { global: { headers: { Authorization: auth } } }); const { data } = await userClient.auth.getUser();
  if (!data.user) return Response.json({ error: 'Authentication required' }, { status: 401, headers: cors });
  const admin = createClient(url, service);
  const action = req.method === 'POST' ? (await req.clone().json().catch(() => ({}))).action : undefined;
  if (req.method === 'DELETE' || action === 'disconnect') { await admin.from('instagram_identities').update({ mindgains_user_id: null, linked_at: null, updated_at: new Date().toISOString() }).eq('mindgains_user_id', data.user.id); return Response.json({ disconnected: true }, { headers: cors }); }
  if (action === 'create_code') {
    // One live code per user; the student comments "@mindgains_ai link <code>" to link.
    await admin.from('instagram_link_codes').delete().eq('mindgains_user_id', data.user.id).is('used_at', null);
    for (let attempt = 0; attempt < 5; attempt++) {
      const code = String(crypto.getRandomValues(new Uint32Array(1))[0] % 900000 + 100000);
      const expiresAt = new Date(Date.now() + CODE_TTL_MS).toISOString();
      const { error } = await admin.from('instagram_link_codes').insert({ code, mindgains_user_id: data.user.id, expires_at: expiresAt });
      if (!error) return Response.json({ code, expiresAt }, { headers: cors });
      if (error.code !== '23505') break;
    }
    return Response.json({ error: 'Could not create a code. Try again.' }, { status: 500, headers: cors });
  }
  // Limits reset at midnight IST.
  const dayStart = istDayStartIso();
  const [{ data: identity }, { data: profile }] = await Promise.all([admin.from('instagram_identities').select('instagram_scoped_user_id,username').eq('mindgains_user_id', data.user.id).maybeSingle(), admin.from('user_profiles').select('subscription_tier').eq('id', data.user.id).maybeSingle()]);
  const tiers = tierLimits((k) => Deno.env.get(k));
  // Free users: a lifetime trial of tiers.trial replies per Instagram account; Pro: tiers.pro per IST day.
  if (!identity) return Response.json({ connected: false, trialSize: tiers.trial, proLimit: tiers.pro }, { headers: cors });
  const [{ count: todayCount }, { count: weekCount }] = await Promise.all([admin.from('instagram_interactions').select('*', { count: 'exact', head: true }).eq('mindgains_user_id', data.user.id).eq('response_status', 'sent').gte('created_at', dayStart), admin.from('instagram_interactions').select('*', { count: 'exact', head: true }).eq('mindgains_user_id', data.user.id).eq('response_status', 'sent').gte('created_at', new Date(Date.now() - 7 * 864e5).toISOString())]);
  const isPro = ['pro', 'pro_monthly', 'pro_annual'].includes(String(profile?.subscription_tier));
  // Trial usage counts every billed reply to this Instagram account, including before it was linked.
  const { count: trialUsed } = isPro ? { count: 0 } : await admin.from('instagram_interactions').select('id', { count: 'exact', head: true }).eq('instagram_scoped_user_id', identity.instagram_scoped_user_id).eq('usage_counted', true);
  return Response.json({ connected: true, username: identity.username, today: todayCount || 0, week: weekCount || 0, limit: isPro ? tiers.pro : tiers.trial, tier: isPro ? 'Pro' : 'Free', trial: !isPro, trialUsed: isPro ? null : Math.min(trialUsed || 0, tiers.trial), trialSize: tiers.trial, proLimit: tiers.pro }, { headers: cors });
});
