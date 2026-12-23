// Supabase Edge Function: يرسل إشعار Web Push فوري عند نشر «سؤال حضور» في ويبنار.
// يستدعيه المنظّم من التطبيق بعد النشر. يتحقق من الصلاحية عبر RPC wb_check_notify_info بصلاحية المستدعي نفسه.
// الأسرار المطلوبة (نفسها الخاصة بـ send-reminders): VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT.
import { createClient } from 'npm:@supabase/supabase-js@2';
import webpush from 'npm:web-push@3.6.7';

const URL_ = Deno.env.get('SUPABASE_URL')!;
const admin = createClient(URL_, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
webpush.setVapidDetails(Deno.env.get('VAPID_SUBJECT')!, Deno.env.get('VAPID_PUBLIC_KEY')!, Deno.env.get('VAPID_PRIVATE_KEY')!);

const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type', 'Access-Control-Allow-Methods': 'POST, OPTIONS' };
const json = (o: unknown, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { ...cors, 'content-type': 'application/json' } });
const clip = (t: string, n = 110) => (t ?? '').length > n ? t.slice(0, n) + '…' : (t ?? '');

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  try {
    const auth = req.headers.get('Authorization') ?? '';
    const { check } = await req.json();
    if (!check) return json({ error: 'missing check' }, 400);
    const me = createClient(URL_, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: auth } } });
    const info = await me.rpc('wb_check_notify_info', { p_check: check });
    if (info.error) return json({ error: info.error.message }, 403);
    const c = info.data?.[0]; if (!c) return json({ error: 'السؤال غير منشور أو مُغلق' }, 400);

    // المنضمّون فعلاً (ضغطوا «انضمام») عدا المنظّمين
    const { data: regs } = await admin.from('wb_regs').select('user_id').eq('event_id', c.event_id).not('joined_at', 'is', null);
    const { data: who } = await me.auth.getUser(); const meId = who?.user?.id;
    const uids = [...new Set((regs ?? []).map((r: any) => r.user_id))].filter((u) => u !== meId);
    if (!uids.length) return json({ targets: 0, subscribed: 0, sent: 0 });
    const { data: subs } = await admin.from('push_subscriptions').select('*').in('user_id', uids);
    const subUsers = new Set((subs ?? []).map((s: any) => s.user_id));

    const payload = JSON.stringify({
      title: '🔔 سؤال حضور الآن — ' + clip(c.title, 40),
      body: clip(c.question) + '\n⏱ أمامك ' + Math.round(c.secs / 60 * 10) / 10 + ' دقيقة — اضغط للإجابة',
      tag: 'wbchk-' + check, url: './index.html?wbchk=' + check, urgent: true, check,
    });
    let sent = 0;
    await Promise.all((subs ?? []).map(async (s: any) => {
      try { await webpush.sendNotification({ endpoint: s.endpoint, keys: s.keys }, payload, { TTL: Math.max(30, Math.floor(c.secs)), urgency: 'high' }); sent++; }
      catch (e: any) { if (e.statusCode === 404 || e.statusCode === 410) await admin.from('push_subscriptions').delete().eq('user_id', s.user_id).eq('endpoint', s.endpoint); }
    }));
    return json({ targets: uids.length, subscribed: subUsers.size, sent });
  } catch (e) { return json({ error: String((e as Error).message ?? e) }, 500); }
});
