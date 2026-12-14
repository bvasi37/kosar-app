'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Icon, Avatars, Sheet } from './ui';
import { AddItems, EditItem, NewList } from './Sheets';
import { CATEGORIES, guessCategory, newId } from '@/lib/items';
import { store, sb, DEMO } from '@/lib/store';
import { notifyPartner, refreshPush, disablePush, pushState } from '@/lib/push';
import { NotifySetting, NotifyPrompt } from './Notify';
import type { Data, Item, Kind, List, NewItem } from '@/lib/types';

type Tab = Kind | 'me';
const TABS = [['weekly', 'cart', 'Heti'], ['home', 'home', 'Lakás'], ['hygiene', 'drop', 'Higiénia'], ['other', 'lists', 'Egyéb'], ['me', 'user', 'Profil']] as const;
type Modal = { t: 'add'; many: boolean } | { t: 'edit'; item: Item } | { t: 'new' } | { t: 'often' } | { t: 'invite' } | null;
const tint = (i: number) => `var(--t${(i % 5) + 1})`;
const fmt = (n: number) => String(Math.round(n * 100) / 100).replace('.', ',');

export default function Main() {
  const [data, setData] = useState<Data | null>(null);
  const [tab, setTab] = useState<Tab>('weekly');
  const [openId, setOpenId] = useState<string | null>(null);
  const [modal, setModal] = useState<Modal>(null);
  const [error, setError] = useState('');
  const [fresh, setFresh] = useState<string[]>([]); // most hozzáadott tételek, ezeket animáljuk

  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const pending = useRef(0);
  const latest = useRef(0);

  const reload = useCallback(async () => {
    const n = ++latest.current;
    try {
      const fresh = await store.load();
      // Elavult választ, vagy folyamatban lévő mentés előtti állapotot nem írunk a képernyőre.
      if (n === latest.current && !pending.current) { setData(fresh); setError(''); }
    } catch { setError('Nincs kapcsolat, a lista lehet, hogy nem friss.'); }
  }, []);
  useEffect(() => { reload(); return store.subscribe(reload); }, [reload]);

  // Értesítésre koppintva a megfelelő fül nyílik meg.
  useEffect(() => {
    const open = (t: unknown) => { if (TABS.some(x => x[0] === t)) { setTab(t as Tab); setOpenId(null); setModal(null); } };
    open(new URLSearchParams(location.search).get('tab'));
    const onMessage = (e: MessageEvent) => open(e.data?.tab);
    navigator.serviceWorker?.addEventListener('message', onMessage);
    refreshPush().catch(() => {});
    return () => navigator.serviceWorker?.removeEventListener('message', onMessage);
  }, []);

  // Appon belüli felugró a másik tételeiről, amíg ezen az eszközön nincs bekapcsolva a rendszerértesítés.
  const seen = useRef<Set<string> | null>(null);
  const [banner, setBanner] = useState<Item[]>([]);
  useEffect(() => {
    if (!data) return;
    const known = seen.current;
    seen.current = new Set([...(known ?? []), ...data.items.map(i => i.id)]);
    if (!known) return;
    const news = data.items.filter(i => !known.has(i.id) && i.source === 'app' && i.added_by !== data.me);
    if (news.length) pushState().then(s => { if (s !== 'on') setBanner(news); }, () => setBanner(news));
  }, [data]);
  useEffect(() => {
    if (!banner.length) return;
    const t = setTimeout(() => setBanner([]), 6000);
    return () => clearTimeout(t);
  }, [banner]);

  // A mentések sorban futnak a háttérben (a pipálás nem előzheti meg a hozzáadást).
  const save = useCallback((f: () => Promise<unknown>) => {
    pending.current++;
    const job = queue.current.then(f).then(
      () => true,
      () => { setError('Nem sikerült menteni. Ellenőrizd a netet.'); return false; },
    ).then(async okay => {
      if (--pending.current === 0) {
        await reload();
        if (!okay) setError('Nem sikerült menteni. Ellenőrizd a netet.');
      }
      return okay;
    });
    queue.current = job;
    return job;
  }, [reload]);
  const run = save;

  // Előbb a képernyő változik, utána megy a mentés.
  const change = (edit: (items: Item[]) => Item[], f: () => Promise<unknown>) => {
    setData(d => d && { ...d, items: edit(d.items) });
    return save(f);
  };
  const act = {
    add: (list_id: string, items: NewItem[]) => {
      const rows = items.map(x => ({ ...x, id: newId() }));
      const ids = rows.map(r => r.id);
      setFresh(ids);
      setTimeout(() => setFresh(f => f === ids ? [] : f), 2000);
      void change(all => [...all, ...rows.map(x => ({ ...x, list_id, checked: false, added_by: data!.me, source: 'app' as const, created_at: new Date().toISOString() }))],
        () => store.addItems(list_id, rows)).then(okay => { if (okay) notifyPartner(ids); });
    },
    update: (id: string, patch: Partial<Item>) =>
      change(all => all.map(x => x.id === id ? { ...x, ...patch } : x), () => store.updateItem(id, patch)),
    remove: (id: string) => change(all => all.filter(x => x.id !== id), () => store.deleteItem(id)),
    clear: (ids: string[]) => change(all => all.filter(x => !ids.includes(x.id)), () => store.clearChecked(ids)),
  };

  if (!data) return <main className="app"><p className="empty">{error || 'Betöltés…'}</p>{error && <button className="primary" onClick={reload}>Újra</button>}</main>;

  // A Heti, Lakás és Higiénia fül egyből a saját listáját mutatja.
  const fixed = tab === 'other' || tab === 'me' ? null : data.lists.find(l => l.kind === tab) ?? null;
  const open = fixed ?? (tab === 'other' ? data.lists.find(l => l.id === openId) ?? null : null);
  const sub = tab === 'other' && !!open;
  const go = (t: Tab) => { setTab(t); setOpenId(null); setModal(null); };
  const toggle = (i: Item) => act.update(i.id, { checked: !i.checked });

  return (
    <main className="app">
      {error && <p className="error" role="alert">{error}</p>}
      {banner.length > 0 && (() => {
        const list = data.lists.find(l => l.id === banner[0].list_id);
        const who = data.members.find(m => m.user_id === banner[0].added_by)?.display_name ?? 'A másik';
        return (
          <button className="toast" role="status" onClick={() => { setBanner([]); if (list) { setTab(list.kind); setOpenId(list.kind === 'other' ? list.id : null); setModal(null); } }}>
            <span className="avatar">{who[0].toUpperCase()}</span>
            <span className="grow">{who} · {list?.name}<span className="sub">{banner.slice(0, 4).map(i => i.name).join(', ')}{banner.length > 4 ? ` és még ${banner.length - 4}` : ''}</span></span>
            <Icon n="next" size={20} />
          </button>
        );
      })()}
      {open ? <Detail data={data} list={open} fresh={fresh} toggle={toggle} back={sub ? () => setOpenId(null) : undefined} setModal={setModal}
          clear={ids => { if (confirm(`Törlöd a(z) ${ids.length} kipipált tételt?`)) act.clear(ids); }}
          remove={sub ? async () => { if (confirm(`Törlöd a(z) "${open.name}" listát a tételeivel együtt?`) && await run(() => store.deleteList(open.id))) setOpenId(null); } : undefined} />
        : tab === 'me' ? <Profile data={data} />
        : <Home data={data} onOpen={setOpenId} />}

      <div className="dock">
        {open && <Actions setModal={setModal} add={name => act.add(open.id, [{ name, qty: 1, unit: 'db', category: open.kind === 'weekly' ? guessCategory(name) : 'Egyéb' }])} />}
        {!open && tab === 'other' && <button className="primary" onClick={() => setModal({ t: 'new' })}>Új lista</button>}
        <nav>
          {TABS.map(([t, icon, label]) => (
            <button key={t} className={tab === t ? 'on' : ''} onClick={() => go(t)}><Icon n={icon} />{label}</button>
          ))}
        </nav>
      </div>

      {modal?.t === 'add' && open && <AddItems list={open} many={modal.many} act={act} onClose={() => setModal(null)} />}
      {modal?.t === 'edit' && <EditItem item={modal.item} food={open?.kind === 'weekly'} act={act} onClose={() => setModal(null)} />}
      {modal?.t === 'new' && <NewList run={run} onClose={() => setModal(null)} />}
      {modal?.t === 'often' && <Often data={data} add={act.add} onClose={() => setModal(null)} />}
      {modal?.t === 'invite' && <Sheet title="Meghívás" onClose={() => setModal(null)}><p className="sub">A párod ezzel a kóddal csatlakozhat:</p><p className="code">{data.inviteCode}</p></Sheet>}
    </main>
  );
}

function often(data: Data) {
  const count = new Map<string, { n: number; name: string; unit: string; category: string }>();
  for (const h of data.history) if (h.kind === 'weekly') {
    const k = h.name.toLowerCase();
    const e = count.get(k) ?? { n: 0, name: h.name, unit: h.unit, category: h.category };
    e.n++; count.set(k, e);
  }
  return [...count.values()].sort((a, b) => b.n - a.n).slice(0, 10);
}

function Home({ data, onOpen }: { data: Data; onOpen: (id: string) => void }) {
  const lists = data.lists.filter(l => l.kind === 'other');
  return (
    <>
      <h1 className="center">Egyéb listák</h1>
      {lists.map((l, i) => {
        const items = data.items.filter(x => x.list_id === l.id);
        const who = data.members.filter(m => l.created_by === m.user_id || items.some(x => x.added_by === m.user_id));
        return (
          <button key={l.id} className="row" onClick={() => onOpen(l.id)}>
            <span className="tile" style={{ background: tint(i + 1) }}>{l.emoji}</span>
            <span className="grow">{l.name}<span className="sub">{items.length} tétel</span></span>
            <Avatars members={who} /><Icon n="next" size={22} />
          </button>
        );
      })}
      {!lists.length && <p className="empty">Még nincs saját lista.</p>}
    </>
  );
}

function Detail({ data, list, fresh, toggle, back, setModal, clear, remove }: {
  data: Data; list: List; fresh: string[]; toggle: (i: Item) => void; back?: () => void; setModal: (m: Modal) => void;
  clear: (ids: string[]) => void; remove?: () => void;
}) {
  const items = data.items.filter(i => i.list_id === list.id);
  useEffect(() => {
    if (!fresh.length) return;
    const t = setTimeout(() => document.querySelector('.item.fresh')?.scrollIntoView({ block: 'center', behavior: 'smooth' }), 260);
    return () => clearTimeout(t);
  }, [fresh]);
  const done = items.filter(i => i.checked).map(i => i.id);
  // Az n8n-ből érkező tételnek nincs felhasználója.
  const author = (i: Item) => i.source === 'api' ? 'n8n' : data.members.find(m => m.user_id === i.added_by)?.display_name;
  const groups = list.kind === 'weekly'
    ? Object.keys(CATEGORIES).map(c => [c, items.filter(i => i.category === c || (c === 'Egyéb' && !(i.category in CATEGORIES)))] as const).filter(g => g[1].length)
    : [['', items] as const];
  return (
    <>
      <div className="head">
        {back ? <button onClick={back} aria-label="Vissza"><Icon n="back" /></button> : <span />}
        <button className="avatars" onClick={() => setModal({ t: 'invite' })} aria-label="Meghívás">
          <Avatars members={data.members} /><span className="avatar add">+</span>
        </button>
      </div>
      <h1 className="big">{list.name}</h1>
      {list.kind === 'weekly' && <NotifyPrompt />}
      {list.kind === 'weekly' && often(data).length > 0 && <button className="chip" onClick={() => setModal({ t: 'often' })}>🍉 Gyakran vett</button>}
      {groups.map(([cat, rows]) => (
        <section key={cat}>
          {cat && <p className="label">{cat}</p>}
          {rows.map(i => (
            <div key={i.id} className={'item' + (i.checked ? ' done' : '') + (fresh.includes(i.id) ? ' fresh' : '')}>
              <button className="box" role="checkbox" aria-checked={i.checked} aria-label={`${i.name} kipipálása`} onClick={() => toggle(i)}>
                {i.checked && <Icon n="check" size={20} />}
              </button>
              <button className="body" onClick={() => setModal({ t: 'edit', item: i })}>
                <span className="grow"><span className="name">{i.name}</span>{author(i) && <span className="sub">{author(i)}</span>}</span><span className="qty">{fmt(i.qty)} {i.unit}</span>
              </button>
            </div>
          ))}
        </section>
      ))}
      {!items.length && <p className="empty">Üres a lista. A + gombbal adj hozzá valamit.</p>}
      {done.length > 0 && <button className="ghost" style={{ width: '100%', marginTop: 24 }} onClick={() => clear(done)}>Kipipáltak törlése ({done.length})</button>}
      {remove && <button className="ghost danger" style={{ width: '100%' }} onClick={remove}>Lista törlése</button>}
    </>
  );
}

function Actions({ setModal, add }: { setModal: (m: Modal) => void; add: (name: string) => void }) {
  const Speech = typeof window !== 'undefined' && ((window as any).SpeechRecognition || (window as any).webkitSpeechRecognition);
  const [listening, setListening] = useState(false);
  function dictate() {
    const r = new Speech();
    r.lang = 'hu-HU';
    r.onresult = (e: any) => { const t = e.results[0][0].transcript.trim(); if (t) add(t.charAt(0).toUpperCase() + t.slice(1)); };
    r.onend = () => setListening(false);
    r.onerror = () => { setListening(false); setModal({ t: 'add', many: false }); };
    setListening(true); r.start();
  }
  return (
    <div className="actions">
      <button className="side" aria-label="Diktálás" style={{ color: listening ? 'var(--accent)' : undefined }}
        onClick={() => Speech ? dictate() : setModal({ t: 'add', many: false })}><Icon n="mic" size={30} /></button>
      <button className="fab" aria-label="Új tétel" onClick={() => setModal({ t: 'add', many: false })}><Icon n="plus" size={34} /></button>
      <button className="side" aria-label="Több tétel beillesztése" onClick={() => setModal({ t: 'add', many: true })}><Icon n="paste" size={30} /></button>
    </div>
  );
}

function Often({ data, add, onClose }: { data: Data; add: (listId: string, items: NewItem[]) => void; onClose: () => void }) {
  const to = data.lists.find(l => l.kind === 'weekly')!.id;
  return (
    <Sheet title="Gyakran vett" onClose={onClose}>
      <div className="chips">
        {often(data).map(o => {
          const on = data.items.some(i => i.list_id === to && i.name.toLowerCase() === o.name.toLowerCase());
          return <button key={o.name} className={'chip' + (on ? ' on' : '')} disabled={on}
            onClick={() => add(to, [{ name: o.name, qty: 1, unit: o.unit, category: o.category === 'Egyéb' ? guessCategory(o.name) : o.category }])}>
            {on ? '✓' : '+'} {o.name}</button>;
        })}
      </div>
    </Sheet>
  );
}

function Profile({ data }: { data: Data }) {
  const [theme, setTheme] = useState(() => { try { return localStorage.getItem('theme') ?? 'system'; } catch { return 'system'; } });
  const [apiKey, setApiKey] = useState('');
  const [err, setErr] = useState('');
  function pick(t: string) {
    setTheme(t);
    if (t === 'system') delete document.documentElement.dataset.theme;
    else document.documentElement.dataset.theme = t;
    try { localStorage.setItem('theme', t); } catch {}
  }
  return (
    <>
      <h1 className="center">Profil</h1>
      <p className="label">Megjelenés</p>
      <div className="chips">
        {[['system', 'Rendszer'], ['light', 'Világos'], ['dark', 'Sötét']].map(([v, l]) =>
          <button key={v} className={'chip' + (theme === v ? ' on' : '')} onClick={() => pick(v)}>{l}</button>)}
      </div>
      <NotifySetting />
      <p className="label">Háztartás</p>
      {data.members.map(m => <div key={m.user_id} className="item">{m.display_name}{m.user_id === data.me && <span className="qty">(te)</span>}</div>)}
      <p className="label">Meghívókód</p>
      <p className="code">{data.inviteCode}</p>
      <p className="label">n8n kapcsolat</p>
      <p className="sub">POST {typeof location !== 'undefined' ? location.origin : ''}/api/v1/food-items</p>
      {apiKey && <><p className="sub">Most másold ki, később nem látható:</p><p className="code">{apiKey}</p></>}
      <button className="chip" style={{ marginTop: 8 }} onClick={async () => {
        if (!confirm('Új API kulcsot kérsz? A régi azonnal érvényét veszti.')) return;
        try { setApiKey(await store.apiKey()); setErr(''); } catch { setErr('Nem sikerült kulcsot létrehozni.'); }
      }}>Új API kulcs</button>
      {err && <p className="error">{err}</p>}
      {!DEMO && <button className="ghost danger" style={{ width: '100%', marginTop: 24 }} onClick={async () => { await disablePush().catch(() => {}); await sb!.auth.signOut(); }}>Kijelentkezés</button>}
      {DEMO && <p className="sub" style={{ marginTop: 24 }}>Demo mód: az adatok csak ebben a böngészőben vannak.</p>}
    </>
  );
}
