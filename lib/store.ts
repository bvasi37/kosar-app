'use client';
import { createClient, SupabaseClient } from '@supabase/supabase-js';
import type { Data, Item, Kind, NewItem } from './types';

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_KEY;
// Demo mód csak külön kérésre (fejlesztéshez). Hiányzó beállításnál nem engedünk be senkit belépés nélkül.
export const DEMO = process.env.NEXT_PUBLIC_DEMO === '1';
export const sb: SupabaseClient | null = !DEMO && url && key ? createClient(url, key) : null;

export interface Store {
  load(): Promise<Data>;
  addList(name: string, emoji: string): Promise<void>;
  deleteList(id: string): Promise<void>;
  addItems(listId: string, items: (NewItem & { id: string })[]): Promise<void>;
  updateItem(id: string, patch: Partial<Item>): Promise<void>;
  deleteItem(id: string): Promise<void>;
  clearChecked(ids: string[]): Promise<void>;
  apiKey(): Promise<string>;
  subscribe(onChange: () => void): () => void;
}

function ok<T extends { error: { message: string } | null }>(r: T): T {
  if (r.error) throw new Error(r.error.message);
  return r;
}

function remote(db: SupabaseClient): Store {
  const me = async () => (await db.auth.getSession()).data.session!.user.id;
  // Egyszer kérdezzük le, nem minden hozzáadásnál.
  let cached: string | undefined;
  const household = async () => cached ??=
    ok(await db.from('members').select('household_id').eq('user_id', await me()).single()).data!.household_id as string;
  return {
    async load() {
      const [h, m, l, i, y] = await Promise.all([
        db.from('households').select('invite_code').single(),
        db.from('members').select('user_id,display_name'),
        db.from('lists').select('*').order('created_at'),
        db.from('items').select('*').order('created_at'),
        db.from('history').select('name,unit,category,kind').order('bought_at', { ascending: false }).limit(500),
      ]);
      [h, m, l, i, y].forEach(ok);
      return { me: await me(), inviteCode: h.data!.invite_code, members: m.data!, lists: l.data!, items: i.data!, history: y.data! } as Data;
    },
    async addList(name, emoji) {
      ok(await db.from('lists').insert({ name, emoji, kind: 'other', household_id: await household(), created_by: await me() }));
    },
    async deleteList(id) { ok(await db.from('lists').delete().eq('id', id)); },
    async addItems(list_id, items) {
      const household_id = await household(), added_by = await me();
      ok(await db.from('items').insert(items.map(x => ({ ...x, list_id, household_id, added_by }))));
    },
    async updateItem(id, patch) { ok(await db.from('items').update(patch).eq('id', id)); },
    async deleteItem(id) { ok(await db.from('items').delete().eq('id', id)); },
    async clearChecked(ids) { ok(await db.rpc('clear_checked', { p_ids: ids })); },
    async apiKey() { return ok(await db.rpc('create_api_key')).data as string; },
    subscribe(onChange) {
      let t: ReturnType<typeof setTimeout>;
      const ping = () => { clearTimeout(t); t = setTimeout(onChange, 150); };
      const ch = db.channel('household');
      for (const table of ['lists', 'items', 'members'])
        ch.on('postgres_changes', { event: '*', schema: 'public', table }, ping);
      ch.subscribe(s => { if (s === 'SUBSCRIBED') ping(); });
      const visible = () => { if (document.visibilityState === 'visible') ping(); };
      document.addEventListener('visibilitychange', visible);
      window.addEventListener('online', ping);
      return () => {
        clearTimeout(t); db.removeChannel(ch);
        document.removeEventListener('visibilitychange', visible);
        window.removeEventListener('online', ping);
      };
    },
  };
}

// Demo mód: Supabase nélkül, csak ebben a böngészőben.
function demo(): Store {
  const id = () => Math.random().toString(36).slice(2);
  const now = () => new Date().toISOString();
  const seed = (): Data => {
    const list = (i: string, name: string, emoji: string, kind: Kind) => ({ id: i, name, emoji, kind, created_by: 'me', created_at: now() });
    const item = (list_id: string, name: string, qty: number, unit: string, category: string, checked = false, added_by = 'me') =>
      ({ id: id(), list_id, name, qty, unit, category, checked, added_by, source: 'app' as const, created_at: now() });
    return {
      me: 'me', inviteCode: 'DEMO123456',
      members: [{ user_id: 'me', display_name: 'Bence' }, { user_id: 'p', display_name: 'Párom' }],
      lists: [list('w', 'Heti bevásárlás', '🛒', 'weekly'), list('h', 'Lakás', '🛋️', 'home'), list('g', 'Higiénia', '🧴', 'hygiene'), list('t', 'Nyaralás', '✈️', 'other')],
      items: [
        item('w', 'Tej', 2, 'l', 'Tejtermék és tojás'), item('w', 'Vaj', 1, 'db', 'Tejtermék és tojás', false, 'p'),
        item('w', 'Tojás', 10, 'db', 'Tejtermék és tojás', true), item('w', 'Kenyér', 1, 'db', 'Pékáru'),
        item('w', 'Csirkemell', 1, 'kg', 'Hús és hal', true, 'p'), item('w', 'Alma', 1.5, 'kg', 'Zöldség és gyümölcs'),
        item('h', 'Állólámpa', 1, 'db', 'Egyéb', false, 'p'), item('h', 'Kanapétakaró', 1, 'db', 'Egyéb'),
        item('g', 'Fogkrém', 2, 'db', 'Egyéb'), item('g', 'Tusfürdő', 1, 'db', 'Egyéb', true, 'p'), item('g', 'WC-papír', 1, 'csomag', 'Egyéb'),
        item('t', 'Naptej', 1, 'db', 'Egyéb'),
      ],
      history: ['Tej', 'Tej', 'Tojás', 'Banán', 'Kenyér', 'Kávé'].map(name =>
        ({ name, unit: name === 'Tej' ? 'l' : 'db', category: 'Egyéb', kind: 'weekly' as const })),
    };
  };
  const read = (): Data => {
    try { const s = localStorage.getItem('demo'); if (s) return JSON.parse(s); } catch {}
    return memory ?? (memory = seed());
  };
  let memory: Data | null = null;
  const write = (f: (d: Data) => void) => {
    const d = read(); f(d); memory = d;
    try { localStorage.setItem('demo', JSON.stringify(d)); } catch {}
  };
  return {
    async load() { return structuredClone(read()); },
    async addList(name, emoji) { write(d => { d.lists.push({ id: id(), name, emoji, kind: 'other', created_by: 'me', created_at: now() }); }); },
    async deleteList(l) { write(d => { d.lists = d.lists.filter(x => x.id !== l); d.items = d.items.filter(x => x.list_id !== l); }); },
    async addItems(list_id, items) {
      write(d => { d.items.push(...items.map(x => ({ ...x, list_id, checked: false, added_by: 'me', source: 'app' as const, created_at: now() }))); });
    },
    async updateItem(i, patch) { write(d => { Object.assign(d.items.find(x => x.id === i) ?? {}, patch); }); },
    async deleteItem(i) { write(d => { d.items = d.items.filter(x => x.id !== i); }); },
    async clearChecked(ids) {
      write(d => {
        const gone = d.items.filter(x => ids.includes(x.id) && x.checked);
        d.history.unshift(...gone.map(x => ({ name: x.name, unit: x.unit, category: x.category, kind: d.lists.find(l => l.id === x.list_id)!.kind })));
        d.items = d.items.filter(x => !gone.includes(x));
      });
    },
    async apiKey() { return 'demo módban nincs API kulcs'; },
    subscribe() { return () => {}; },
  };
}

export const store: Store = sb ? remote(sb) : demo();
