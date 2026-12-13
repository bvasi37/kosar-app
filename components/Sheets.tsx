'use client';
import { useState } from 'react';
import { Sheet } from './ui';
import { CATEGORIES, UNITS, guessCategory, parseItem } from '@/lib/items';
import { store } from '@/lib/store';
import type { Item, List, NewItem } from '@/lib/types';

type Run = (f: () => Promise<unknown>) => Promise<boolean>;
export type Actions = {
  add: (listId: string, items: NewItem[]) => void;
  update: (id: string, patch: Partial<Item>) => void;
  remove: (id: string) => void;
};

export function AddItems({ list, many, act, onClose }: { list: List; many: boolean; act: Actions; onClose: () => void }) {
  const [text, setText] = useState('');
  const [cat, setCat] = useState('');
  const [qty, setQty] = useState('');
  const [unit, setUnit] = useState('');
  // Amit külön megadsz, az felülírja a szövegbe írt mennyiséget ("2 kg alma").
  const parsed = parseItem(text);
  const amount = qty.trim() ? Number(qty.replace(',', '.')) : null;
  const badAmount = amount !== null && !(amount > 0);
  const [closing, setClosing] = useState(false);
  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (badAmount) return;
    const items: NewItem[] = text.split(many ? /\n|;/ : /\n/).map(parseItem).filter(x => x !== null)
      .map(x => ({ ...x, qty: amount ?? x.qty, unit: unit || x.unit, category: list.kind === 'weekly' ? cat || guessCategory(x.name) : 'Egyéb' }));
    if (!items.length || closing) return;
    act.add(list.id, items);
    setClosing(true);
    setTimeout(onClose, 250); // a panel lecsúszik, a listában pedig beúszik az új tétel
  }
  return (
    <Sheet title={many ? 'Több tétel egyszerre' : 'Új tétel'} onClose={onClose} closing={closing} top>
      <form onSubmit={submit} style={{ display: 'contents' }}>
        {many
          ? <textarea className="field" rows={4} style={{ padding: 16, font: 'inherit', color: 'inherit' }} placeholder={'Soronként egy:\n2 kg alma\ntojás 10\nkenyér'} value={text} onChange={e => setText(e.target.value)} autoFocus />
          : <input className="field" placeholder="pl. 2 kg alma" value={text} onChange={e => setText(e.target.value)} autoFocus enterKeyHint="done" />}
        {!many && (
          <div className="amount">
            <input className="field" value={qty} onChange={e => setQty(e.target.value)} inputMode="decimal" aria-label="Mennyiség" placeholder={String(parsed?.qty ?? 1).replace('.', ',')} />
            <div className="units" role="group" aria-label="Mértékegység">
              {UNITS.map(u => (
                <button type="button" key={u} aria-pressed={u === (unit || parsed?.unit || 'db')}
                  className={'chip' + (u === (unit || parsed?.unit || 'db') ? ' on' : '')}
                  onPointerDown={e => e.preventDefault() /* a billentyűzet nyitva marad */}
                  onClick={() => setUnit(u)}>{u}</button>
              ))}
            </div>
          </div>
        )}
        {list.kind === 'weekly' && (
          <select className="field" value={cat} onChange={e => setCat(e.target.value)} aria-label="Kategória">
            <option value="">Kategória: automatikus</option>
            {Object.keys(CATEGORIES).map(c => <option key={c}>{c}</option>)}
          </select>
        )}
        <button className="primary" disabled={!text.trim() || badAmount}>{closing ? <span className="pop">✓ Hozzáadva</span> : 'Hozzáadás'}</button>
      </form>
    </Sheet>
  );
}

export function EditItem({ item, food, act, onClose }: { item: Item; food: boolean; act: Actions; onClose: () => void }) {
  const [name, setName] = useState(item.name);
  const [qty, setQty] = useState(String(item.qty));
  const [unit, setUnit] = useState(item.unit);
  const [category, setCategory] = useState(item.category);
  const n = Number(qty.replace(',', '.'));
  return (
    <Sheet title="Tétel szerkesztése" onClose={onClose} top>
      <input className="field" value={name} onChange={e => setName(e.target.value)} aria-label="Név" />
      <div className="two">
        <input className="field" value={qty} onChange={e => setQty(e.target.value)} inputMode="decimal" aria-label="Mennyiség" />
        <select className="field" value={unit} onChange={e => setUnit(e.target.value)} aria-label="Egység">
          {[...new Set([...UNITS, item.unit])].map(u => <option key={u}>{u}</option>)}
        </select>
      </div>
      {food && <select className="field" value={category} onChange={e => setCategory(e.target.value)} aria-label="Kategória">
        {Object.keys(CATEGORIES).map(c => <option key={c}>{c}</option>)}
      </select>}
      <button className="primary" disabled={!name.trim() || !(n > 0)}
        onClick={() => { act.update(item.id, { name: name.trim(), qty: n, unit, category }); onClose(); }}>Mentés</button>
      <button className="ghost danger" onClick={() => { act.remove(item.id); onClose(); }}>Tétel törlése</button>
    </Sheet>
  );
}

export function NewList({ run, onClose }: { run: Run; onClose: () => void }) {
  const emojis = ['📝', '🛋️', '🛠️', '🎁', '✈️', '🌱', '💊', '🐾'];
  const [name, setName] = useState('');
  const [emoji, setEmoji] = useState(emojis[0]);
  return (
    <Sheet title="Új lista" onClose={onClose} top>
      <form style={{ display: 'contents' }} onSubmit={async e => {
        e.preventDefault();
        if (name.trim() && await run(() => store.addList(name.trim(), emoji))) onClose();
      }}>
        <input className="field" placeholder="Lista neve" value={name} onChange={e => setName(e.target.value)} maxLength={80} autoFocus />
        <div className="chips">{emojis.map(x => <button type="button" key={x} className={'chip' + (x === emoji ? ' on' : '')} onClick={() => setEmoji(x)}>{x}</button>)}</div>
        <button className="primary" disabled={!name.trim()}>Létrehozás</button>
      </form>
    </Sheet>
  );
}
