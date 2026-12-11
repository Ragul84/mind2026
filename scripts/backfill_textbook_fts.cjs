require('dotenv').config({ path: '.env', quiet: true });

const baseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const batchSize = 50;

if (!baseUrl || !serviceKey) throw new Error('Missing Supabase configuration');

const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function run() {
  for (;;) {
    const response = await fetch(`${baseUrl}/rest/v1/rpc/backfill_textbook_search_vector`, {
      method: 'POST',
      headers: { apikey: serviceKey, authorization: `Bearer ${serviceKey}`, 'content-type': 'application/json' },
      body: JSON.stringify({ batch_size: batchSize }),
    });
    const body = await response.json().catch(() => null);
    if (!response.ok) {
      console.error(JSON.stringify({ at: new Date().toISOString(), error: body }));
      await pause(2_000);
      continue;
    }
    const result = body?.[0];
    console.log(JSON.stringify({ at: new Date().toISOString(), ...result }));
    if (!result?.remaining) return;
    await pause(150);
  }
}

run().catch((error) => { console.error(error); process.exitCode = 1; });
