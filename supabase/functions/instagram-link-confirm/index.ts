import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, content-type, apikey, x-client-info' };
const sha256 = async (value: string) => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value)))).map((b) => b.toString(16).padStart(2, '0')).join('');

serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return Response.json({ error: 'Method not allowed' }, { status: 405, headers: cors });
  const url = Deno.env.get('SUPABASE_URL') || ''; const anon = Deno.env.get('SUPABASE_ANON_KEY') || ''; const service = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';
  const auth = req.headers.get('Authorization') || '';
  const client = createClient(url, anon, { global: { headers: { Authorization: auth } } });
  const { data: userData } = await client.auth.getUser();
  if (!userData.user) return Response.json({ error: 'Sign in to connect Instagram.' }, { status: 401, headers: cors });
  const token = String((await req.json().catch(() => ({}))).token || '');
  if (!/^[a-f0-9]{64,}$/i.test(token)) return Response.json({ error: 'Invalid connection link.' }, { status: 400, headers: cors });
  const admin = createClient(url, service); const hash = await sha256(token);
  const { data: row } = await admin.from('instagram_link_tokens').select('id,instagram_scoped_user_id,expires_at,used_at').eq('token_hash', hash).maybeSingle();
  if (!row || row.used_at || new Date(row.expires_at) < new Date()) return Response.json({ error: 'This connection link has expired or was already used.' }, { status: 410, headers: cors });
  const { data: linked } = await admin.from('instagram_identities').select('mindgains_user_id,username').eq('instagram_scoped_user_id', row.instagram_scoped_user_id).maybeSingle();
  if (linked?.mindgains_user_id && linked.mindgains_user_id !== userData.user.id) return Response.json({ error: 'This Instagram account is already connected to another MindGains account.' }, { status: 409, headers: cors });
  const { data: other } = await admin.from('instagram_identities').select('instagram_scoped_user_id').eq('mindgains_user_id', userData.user.id).maybeSingle();
  if (other && other.instagram_scoped_user_id !== row.instagram_scoped_user_id) return Response.json({ error: 'Disconnect your current Instagram account before connecting another one.' }, { status: 409, headers: cors });
  const { error } = await admin.from('instagram_identities').update({ mindgains_user_id: userData.user.id, linked_at: new Date().toISOString(), updated_at: new Date().toISOString() }).eq('instagram_scoped_user_id', row.instagram_scoped_user_id);
  if (error) return Response.json({ error: 'Unable to connect Instagram.' }, { status: 500, headers: cors });
  await admin.from('instagram_link_tokens').update({ used_at: new Date().toISOString() }).eq('id', row.id).is('used_at', null);
  return Response.json({ connected: true, username: linked?.username || null }, { headers: cors });
});
