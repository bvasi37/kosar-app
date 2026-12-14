'use client';
import { sb, DEMO } from './store';

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const apikey = process.env.NEXT_PUBLIC_SUPABASE_KEY;

export type PushState = 'on' | 'off' | 'denied' | 'install' | 'unsupported';

export async function pushState(): Promise<PushState> {
  if (DEMO) { try { return localStorage.getItem('demo-push') ? 'on' : 'off'; } catch { return 'off'; } }
  const ios = /iP(hone|ad|od)/.test(navigator.userAgent);
  const installed = matchMedia('(display-mode: standalone)').matches || (navigator as any).standalone === true;
  // iPhone-on csak a kezdőképernyőre kitett appnak lehet értesítése.
  if (ios && !installed) return 'install';
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) return 'unsupported';
  if (Notification.permission === 'denied') return 'denied';
  const sub = await (await navigator.serviceWorker.getRegistration())?.pushManager.getSubscription();
  return sub && Notification.permission === 'granted' ? 'on' : 'off';
}

let vapid: Promise<string> | undefined;
function publicKey() {
  return vapid ??= sb!.functions.invoke('notify', { body: { action: 'key' } }).then(r => {
    if (r.error || !r.data?.key) { vapid = undefined; throw new Error('no_key'); }
    return r.data.key as string;
  });
}
const bytes = (b64: string) => Uint8Array.from(atob(b64.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));

async function register(subscription: PushSubscription) {
  const j = subscription.toJSON();
  const { error } = await sb!.rpc('save_push_subscription', { p_endpoint: j.endpoint, p_p256dh: j.keys!.p256dh, p_auth: j.keys!.auth });
  if (error) throw error;
}

// Gombnyomásból kell hívni, különben az iPhone nem kérdez rá az engedélyre.
export async function enablePush() {
  if (DEMO) { localStorage.setItem('demo-push', '1'); return; }
  if (await Notification.requestPermission() !== 'granted') return;
  await navigator.serviceWorker.register('/sw.js');
  const reg = await navigator.serviceWorker.ready;
  const sub = await reg.pushManager.getSubscription()
    ?? await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes(await publicKey()) });
  await register(sub);
}

export async function disablePush() {
  if (DEMO) { localStorage.removeItem('demo-push'); return; }
  const sub = await (await navigator.serviceWorker?.getRegistration())?.pushManager.getSubscription();
  if (!sub) return;
  await sb!.rpc('delete_push_subscription', { p_endpoint: sub.endpoint });
  await sub.unsubscribe();
}

// Indításkor frissítjük a mentett feliratkozást (belépés más fiókkal, lecserélt végpont).
export async function refreshPush() {
  if (DEMO || await pushState() !== 'on') return;
  const sub = await (await navigator.serviceWorker.getRegistration())!.pushManager.getSubscription();
  if (sub) await register(sub);
}

// A gyors egymás utáni hozzáadásokból egy értesítés megy.
let waiting: string[] = [], timer: ReturnType<typeof setTimeout>, token = '';
function flush() {
  clearTimeout(timer);
  if (!waiting.length) return;
  const ids = waiting; waiting = [];
  // keepalive: akkor is elmegy, ha közben bezárják az appot
  fetch(`${url}/functions/v1/notify`, {
    method: 'POST', keepalive: true,
    headers: { authorization: `Bearer ${token}`, apikey: apikey!, 'content-type': 'application/json' },
    body: JSON.stringify({ ids }),
  }).catch(() => {});
}
export async function notifyPartner(ids: string[]) {
  if (!sb) return;
  token = (await sb.auth.getSession()).data.session?.access_token ?? '';
  waiting.push(...ids);
  clearTimeout(timer);
  if (document.visibilityState === 'hidden') flush();
  else timer = setTimeout(flush, 8000);
}
if (typeof document !== 'undefined') document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flush(); });
