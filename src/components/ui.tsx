'use client';
import { useEffect, useId, useRef } from 'react';
import { X } from 'lucide-react';

export function Dialog({ title, subtitle, onClose, children, wide = false, variant }: { title:string; subtitle?:string; onClose:()=>void; children:React.ReactNode; wide?:boolean; variant?:'aggu' }) {
  const panel = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  const titleId = useId();
  useEffect(() => {
    const previouslyFocused = document.activeElement as HTMLElement | null;
    const oldOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const first = panel.current?.querySelector<HTMLElement>('button, input, textarea, select, [tabindex]:not([tabindex="-1"])'); first?.focus();
    const key = (event: KeyboardEvent) => {
      if (event.key === 'Escape') closeRef.current();
      if (event.key !== 'Tab' || !panel.current) return;
      const focusable = [...panel.current.querySelectorAll<HTMLElement>('button:not([disabled]), input:not([disabled]), textarea:not([disabled]), select:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])')].filter(el => el.offsetParent !== null);
      if (!focusable.length) return;
      const index = focusable.indexOf(document.activeElement as HTMLElement);
      if (event.shiftKey && index <= 0) { event.preventDefault(); focusable[focusable.length - 1].focus(); }
      else if (!event.shiftKey && index === focusable.length - 1) { event.preventDefault(); focusable[0].focus(); }
    };
    window.addEventListener('keydown', key);
    return () => { document.body.style.overflow = oldOverflow; window.removeEventListener('keydown', key); previouslyFocused?.focus(); };
  }, []);
  return <div className={`dialog-backdrop ${variant==='aggu'?'aggu-backdrop':''}`} onMouseDown={event => { if (event.target === event.currentTarget) onClose(); }}>
    <div className={`dialog-panel ${wide ? 'dialog-wide' : ''}`} role="dialog" aria-modal="true" aria-labelledby={titleId} ref={panel}>
      <div className="dialog-handle" />
      <div className="dialog-heading"><div><h2 id={titleId}>{title}</h2>{subtitle && <p>{subtitle}</p>}</div><button className="icon-button close-button" onClick={onClose} aria-label="Close"><X size={19}/></button></div>
      {children}
    </div>
  </div>;
}

export function Label({ children }: {children:React.ReactNode}) { return <span className="eyebrow">{children}</span>; }
export function Photo({ name, alt, className = '', ...props }: {name:string; alt:string; className?:string; loading?:'eager'|'lazy'}) {
  return <img src={`/photos/${name}.webp`} alt={alt} className={className} onError={event => { const image = event.currentTarget; if (!image.src.endsWith('/photos/coast.webp')) { image.src = '/photos/coast.webp'; image.alt = 'Regional coastal view'; } }} {...props} />;
}
export function formatShortDate(date:string) {
  return new Intl.DateTimeFormat('en-AU', {day:'numeric',month:'short',timeZone:'UTC'}).format(new Date(`${date}T12:00:00Z`));
}
