import { useMemo, useState } from 'react';
import { ChevronDown, X } from 'lucide-react';

export interface OpzioneRicerca {
  value: string;
  label: string;
  sub?: string;
}

interface Props {
  opzioni: OpzioneRicerca[];
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  className?: string;
  maxRisultati?: number;
}

// Selettore ricercabile: l'utente scrive nel campo e sceglie la voce filtrata.
// `value` resta l'id selezionato; il testo visibile è il label dell'opzione.
export default function RicercaSelect({ opzioni, value, onChange, placeholder, className, maxRisultati = 50 }: Props) {
  const [aperto, setAperto] = useState(false);
  const [testo, setTesto] = useState<string | null>(null);

  const selezionata = opzioni.find(o => o.value === value);
  const q = (testo ?? '').toLocaleLowerCase('it-IT').trim();
  const visibili = useMemo(() => {
    const arr = q
      ? opzioni.filter(o => `${o.label} ${o.sub || ''}`.toLocaleLowerCase('it-IT').includes(q))
      : opzioni;
    return arr.slice(0, maxRisultati);
  }, [opzioni, q, maxRisultati]);

  const cls = className || 'tw-block tw-w-full tw-mt-1 tw-p-2.5 tw-rounded-lg tw-border tw-border-slate-200 tw-text-sm tw-bg-white tw-shadow-sm focus:tw-outline-none focus:tw-ring-2 focus:tw-ring-emerald-500/20 focus:tw-border-emerald-500';

  return (
    <div className="tw-relative">
      <input
        className={cls}
        style={{ paddingRight: '56px' }}
        type="text"
        autoComplete="off"
        value={testo !== null ? testo : (selezionata ? selezionata.label : '')}
        placeholder={placeholder || 'Scrivi per cercare…'}
        onFocus={() => { setTesto(''); setAperto(true); }}
        onChange={e => { setTesto(e.target.value); setAperto(true); }}
        onBlur={() => setTimeout(() => { setAperto(false); setTesto(null); }, 150)}
        onKeyDown={e => {
          if (e.key === 'Escape') { setAperto(false); setTesto(null); }
          if (e.key === 'Enter' && aperto && visibili.length > 0) {
            e.preventDefault();
            onChange(visibili[0].value); setTesto(null); setAperto(false);
          }
        }}
      />
      {value ? (
        <button
          type="button"
          aria-label="Cancella selezione"
          className="tw-absolute tw-right-8 tw-top-1/2 -tw-translate-y-1/2 tw-text-slate-400 hover:tw-text-slate-600 tw-border-0 tw-bg-transparent tw-cursor-pointer tw-p-1"
          onMouseDown={e => { e.preventDefault(); onChange(''); setTesto(''); }}
        >
          <X size={14} />
        </button>
      ) : null}
      <ChevronDown size={15} className="tw-absolute tw-right-3 tw-top-1/2 -tw-translate-y-1/2 tw-text-slate-400 tw-pointer-events-none" />
      {aperto && (
        <div className="tw-absolute tw-left-0 tw-right-0 tw-top-full tw-mt-1 tw-z-[1200] tw-max-h-56 tw-overflow-y-auto tw-bg-white tw-border tw-border-slate-200 tw-rounded-lg tw-shadow-lg">
          {visibili.length === 0 ? (
            <div className="tw-p-2.5 tw-text-sm tw-text-slate-400">Nessun risultato per “{testo}”</div>
          ) : (
            <>
              {visibili.map(o => (
                <button
                  key={o.value}
                  type="button"
                  className={`tw-block tw-w-full tw-text-left tw-px-3 tw-py-2 tw-text-sm tw-border-0 tw-cursor-pointer ${o.value === value ? 'tw-bg-emerald-50 tw-font-semibold' : 'tw-bg-white hover:tw-bg-slate-50'}`}
                  onMouseDown={e => {
                    e.preventDefault();
                    onChange(o.value);
                    setTesto(null);
                    setAperto(false);
                  }}
                >
                  {o.label}
                  {o.sub && <span className="tw-text-slate-400 tw-text-xs"> — {o.sub}</span>}
                </button>
              ))}
              {!q && opzioni.length > maxRisultati && (
                <div className="tw-p-2 tw-text-xs tw-text-slate-400 tw-border-t tw-border-slate-100">
                  {opzioni.length - maxRisultati} altri risultati — scrivi per affinare
                </div>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}
