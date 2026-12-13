'use client';
import { useEffect, useState } from 'react';
import { SignIn, Household } from './Auth';
import Main from './Main';
import { sb, DEMO } from '@/lib/store';

export default function App() {
  const [state, setState] = useState<'loading' | 'out' | 'join' | 'in' | 'error'>(sb ? 'loading' : 'in');
  const [user, setUser] = useState<string | null | undefined>(undefined);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (!sb) return;
    const { data } = sb.auth.onAuthStateChange((_e, s) => setUser(s?.user.id ?? null));
    return () => data.subscription.unsubscribe();
  }, []);
  useEffect(() => {
    if (!sb || user === undefined) return;
    if (!user) return setState('out');
    sb.from('members').select('user_id').eq('user_id', user).maybeSingle()
      .then(({ data, error }) => setState(error ? 'error' : data ? 'in' : 'join'));
  }, [user, tick]);
  if (!sb && !DEMO) return <main className="app"><p className="empty">Az app nincs összekötve az adatbázissal. Ellenőrizd a NEXT_PUBLIC_SUPABASE_URL és NEXT_PUBLIC_SUPABASE_KEY változókat, majd indíts új deployt.</p></main>;
  if (state === 'loading') return <main className="app"><p className="empty">Betöltés…</p></main>;
  if (state === 'error') return <main className="app"><p className="empty">Nem érem el az adatbázist.</p><button className="primary" onClick={() => location.reload()}>Újra</button></main>;
  if (state === 'out') return <SignIn />;
  if (state === 'join') return <Household onDone={() => setTick(t => t + 1)} />;
  return <Main key={user ?? 'demo'} />;
}
