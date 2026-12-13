'use client';
import { useState } from 'react';
import { sb } from '@/lib/store';

export function SignIn() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [msg, setMsg] = useState('');
  async function go(mode: 'in' | 'up') {
    setMsg('');
    const creds = { email, password };
    const { data, error } = mode === 'in' ? await sb!.auth.signInWithPassword(creds) : await sb!.auth.signUp(creds);
    const ERRORS: Record<string, string> = {
      'Invalid login credentials': 'Hibás email vagy jelszó.',
      'User already registered': 'Ezzel az emaillel már van fiók, nyomj a Belépés gombra.',
      'Signups not allowed for this instance': 'A regisztráció le van tiltva a Supabase-ben.',
    };
    if (error) setMsg(ERRORS[error.message] ?? error.message);
    else if (mode === 'up' && !data.session) setMsg('Erősítsd meg az email címed, aztán lépj be.');
  }
  return (
    <main className="app">
      <h1 className="big">Kosár 🛒</h1>
      <p className="sub">1/2: lépj be, vagy hozz létre fiókot</p>
      <form className="sheet" style={{ padding: '24px 0' }} onSubmit={e => { e.preventDefault(); go('in'); }}>
        <input className="field" type="email" placeholder="Email" autoComplete="email" required value={email} onChange={e => setEmail(e.target.value)} />
        <input className="field" type="password" placeholder="Jelszó (min. 8 karakter)" autoComplete="current-password" minLength={8} required value={password} onChange={e => setPassword(e.target.value)} />
        {msg && <p className="error">{msg}</p>}
        <button className="primary">Belépés</button>
        <button type="button" className="ghost" onClick={e => { if (e.currentTarget.form!.reportValidity()) go('up'); }}>Új fiók létrehozása</button>
      </form>
    </main>
  );
}

export function Household({ onDone }: { onDone: () => void }) {
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [msg, setMsg] = useState('');
  async function call(fn: string, args: object) {
    const { error } = await sb!.rpc(fn, args);
    if (error) setMsg(error.message.includes('invalid_code') ? 'Nincs ilyen meghívókód.' : error.message);
    else onDone();
  }
  return (
    <main className="app">
      <h1 className="big">Közös háztartás</h1>
      <p className="sub">2/2: egyikőtök létrehozza, a másik a meghívókóddal csatlakozik.</p>
      <div className="sheet" style={{ padding: '24px 0' }}>
        <input className="field" placeholder="A neved" maxLength={40} value={name} onChange={e => setName(e.target.value)} />
        <button className="primary" disabled={!name.trim()} onClick={() => call('create_household', { p_name: name })}>Új háztartás</button>
        <p className="label">vagy</p>
        <input className="field" placeholder="Meghívókód" autoCapitalize="characters" value={code} onChange={e => setCode(e.target.value)} />
        <button className="primary" disabled={!name.trim() || !code.trim()} onClick={() => call('join_household', { p_code: code, p_name: name })}>Csatlakozás</button>
        {msg && <p className="error">{msg}</p>}
        <button className="ghost" onClick={() => sb!.auth.signOut()}>Kijelentkezés</button>
      </div>
    </main>
  );
}
