import { useEffect, useRef } from 'react';
import type { Member } from '@/lib/types';

const paths = {
  bell: 'M6 16V11a6 6 0 0 1 12 0v5l2 2H4ZM10 21h4',
  lists: 'M7 3h10a3 3 0 0 1 3 3v12a3 3 0 0 1-3 3H7a3 3 0 0 1-3-3V6a3 3 0 0 1 3-3Zm1 6h8M8 13h8M8 17h4',
  home: 'M4 11 12 4l8 7M6 10v10h12V10M10 20v-6h4v6',
  drop: 'M12 3s7 7 7 12a7 7 0 0 1-14 0c0-5 7-12 7-12Z',
  cart: 'M3 4h3l2.5 11h10L21 7H7M10 20h.01M17 20h.01',
  user: 'M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm-7 10v-1a5 5 0 0 1 5-5h4a5 5 0 0 1 5 5v1Z',
  back: 'M20 12H4m7-7-7 7 7 7',
  next: 'm9 6 6 6-6 6',
  plus: 'M12 5v14M5 12h14',
  check: 'm5 12 5 5 9-10',
  mic: 'M12 15a3 3 0 0 0 3-3V6a3 3 0 0 0-6 0v6a3 3 0 0 0 3 3Zm-7-4a7 7 0 0 0 14 0m-7 7v3',
  paste: 'M9 4h6v3H9ZM9 5H6v16h12V5h-3M9 12h6M9 16h6',
};
export function Icon({ n, size = 26 }: { n: keyof typeof paths; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d={paths[n]} />
    </svg>
  );
}
export function Avatars({ members }: { members: Member[] }) {
  return <span className="avatars">{members.map(m => <span key={m.user_id} className="avatar" title={m.display_name}>{m.display_name[0].toUpperCase()}</span>)}</span>;
}
export function Sheet({ title, onClose, closing, children }: { title: string; onClose: () => void; closing?: boolean; children: React.ReactNode }) {
  // A panel fixen alul van. iPhone-on a billentyűzet ráúszik az oldalra, ezért a magasságát alsó térközként adjuk hozzá,
  // és letiltjuk az oldal ujjal húzását, különben a panel a billentyűzettel együtt ide-oda csúszik.
  const overlay = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = overlay.current!, view = window.visualViewport;
    const fit = () => {
      if (!view) return;
      const keyboard = Math.max(0, window.innerHeight - view.height - view.offsetTop);
      el.style.paddingBottom = `${keyboard}px`;
      el.toggleAttribute('data-keyboard', keyboard > 150);
    };
    const block = (e: TouchEvent) => {
      // a panelen belül görgethető rész (pl. egység gombok) továbbra is húzható
      for (let n = e.target as HTMLElement | null; n && n !== el; n = n.parentElement) {
        const style = getComputedStyle(n);
        if ((/auto|scroll/.test(style.overflowY) && n.scrollHeight > n.clientHeight) ||
            (/auto|scroll/.test(style.overflowX) && n.scrollWidth > n.clientWidth)) return;
      }
      e.preventDefault();
    };
    fit();
    view?.addEventListener('resize', fit);
    view?.addEventListener('scroll', fit);
    el.addEventListener('touchmove', block, { passive: false });
    document.body.style.overflow = 'hidden';
    return () => {
      view?.removeEventListener('resize', fit);
      view?.removeEventListener('scroll', fit);
      el.removeEventListener('touchmove', block);
      document.body.style.overflow = '';
    };
  }, []);
  return (
    <div ref={overlay} className={'overlay' + (closing ? ' closing' : '')} onClick={onClose}>
      <div className="sheet" role="dialog" aria-label={title} onClick={e => e.stopPropagation()}>
        <div className="head"><h2>{title}</h2><button className="x" onClick={onClose} aria-label="Bezárás">×</button></div>
        {children}
      </div>
    </div>
  );
}
