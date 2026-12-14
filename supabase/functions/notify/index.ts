import { createClient } from 'npm:@supabase/supabase-js@2';
import webpush from 'npm:web-push@3.6.7';

const url = Deno.env.get('SUPABASE_URL')!;
const db = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const reply = (body: unknown, status = 200) => Response.json(body, { status, headers: cors });

async function keys() {
  const read = () => db.from('push_config').select('public_key,private_key').eq('id', 1).maybeSingle();
  let { data, error } = await read();
  if (error) throw error;
  if (!data) {
    const k = webpush.generateVAPIDKeys();
    // Ha két kérés egyszerre érkezik, az első nyer.
    await db.from('push_config').upsert({ id: 1, public_key: k.publicKey, private_key: k.privateKey }, { onConflict: 'id', ignoreDuplicates: true });
    ({ data, error } = await read());
    if (error || !data) throw error ?? new Error('no_keys');
  }
  return data;
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  const token = req.headers.get('authorization')?.replace(/^Bearer /i, '') ?? '';
  const { data: auth } = await db.auth.getUser(token);
  if (!auth.user) return reply({ error: 'not_authenticated' }, 401);
  const body = await req.json().catch(() => ({}));
  const k = await keys();
  if (body.action === 'key') return reply({ key: k.public_key });

  const ids = Array.isArray(body.ids) ? body.ids.slice(0, 100) : [];
  const { data: me } = await db.from('members').select('household_id,display_name').eq('user_id', auth.user.id).maybeSingle();
  if (!me || !ids.length) return reply({ sent: 0 });
  // Csak a saját, frissen felvett tételeidről küldhetsz, csak a saját háztartásodnak.
  const { data: items } = await db.from('items').select('name,lists(name,kind)')
    .in('id', ids).eq('household_id', me.household_id).eq('added_by', auth.user.id)
    .gt('created_at', new Date(Date.now() - 15 * 60_000).toISOString()).order('created_at');
  if (!items?.length) return reply({ sent: 0 });

  const { data: others } = await db.from('members').select('user_id').eq('household_id', me.household_id).neq('user_id', auth.user.id);
  if (!others?.length) return reply({ sent: 0 });
  const { data: subs } = await db.from('push_subscriptions').select('endpoint,p256dh,auth').in('user_id', others.map(o => o.user_id));

  const list = (items[0] as any).lists;
  const names = items.map(i => i.name);
  const payload = JSON.stringify({
    title: `${me.display_name} · ${list.name}`,
    body: names.slice(0, 4).join(', ') + (names.length > 4 ? ` és még ${names.length - 4}` : ''),
    tab: list.kind,
  });
  let sent = 0;
  await Promise.all((subs ?? []).map(async s => {
    try {
      await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload, {
        vapidDetails: { subject: url, publicKey: k.public_key, privateKey: k.private_key },
        TTL: 86400, urgency: 'high',
      });
      sent++;
    } catch (e) {
      const status = (e as { statusCode?: number }).statusCode;
      if (status === 404 || status === 410) await db.from('push_subscriptions').delete().eq('endpoint', s.endpoint); // megszűnt eszköz
      else console.error('push_failed', status, (e as Error).message);
    }
  }));
  return reply({ sent });
});
