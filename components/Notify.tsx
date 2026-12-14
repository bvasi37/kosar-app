import { useEffect, useState } from 'react';
import { Icon } from './ui';
import { pushState, enablePush, disablePush, type PushState } from '@/lib/push';

function usePush() {
  const [state, setState] = useState<PushState | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const check = () => pushState().then(setState, () => setState('unsupported'));
  useEffect(() => { check(); }, []);
  async function set(on: boolean) {
    setBusy(true); setError('');
    try { await (on ? enablePush() : disablePush()); }
    catch { setError('Nem sikerült, próbáld újra.'); }
    await check(); setBusy(false);
  }
  return { state, busy, error, set };
}

const hint: Record<PushState, string> = {
  on: 'Szólunk, ha a másik felvesz valamit a listára.',
  off: 'Kapj szólást, ha a másik felvesz valamit a listára.',
  denied: 'Le van tiltva. A telefon Beállítások → Értesítések → Kosár menüjében engedélyezheted.',
  install: 'Előbb tedd ki az appot a kezdőképernyőre: Safari → Megosztás → Főképernyőhöz adás, majd onnan nyisd meg.',
  unsupported: 'Ez a böngésző nem támogatja az értesítéseket.',
};

export function NotifySetting() {
  const { state, busy, error, set } = usePush();
  if (!state) return null;
  const usable = state === 'on' || state === 'off';
  return (
    <>
      <p className="label">Értesítések</p>
      <div className="notice">
        <span className="bell"><Icon n="bell" size={22} /></span>
        <span className="grow">Új tételeknél<span className="sub">{hint[state]}</span></span>
        {usable && <button className="switch" role="switch" aria-checked={state === 'on'} aria-label="Értesítések" disabled={busy} onClick={() => set(state !== 'on')} />}
      </div>
      {error && <p className="error">{error}</p>}
    </>
  );
}

// Egyszeri felajánlás a heti listán.
export function NotifyPrompt() {
  const { state, busy, error, set } = usePush();
  const [hidden, setHidden] = useState(() => { try { return !!localStorage.getItem('push-later'); } catch { return false; } });
  if (hidden || state !== 'off') return null;
  return (
    <div className="prompt">
      <span className="bell"><Icon n="bell" size={22} /></span>
      <span className="grow">Kérsz értesítést?<span className="sub">{error || hint.off}</span>
        <span className="chips">
          <button className="chip on" disabled={busy} onClick={() => set(true)}>Bekapcsolom</button>
          <button className="chip" onClick={() => { setHidden(true); try { localStorage.setItem('push-later', '1'); } catch {} }}>Most nem</button>
        </span>
      </span>
    </div>
  );
}
