import { useCallback, useEffect, useMemo, useState } from 'react';
import api from '../api/api';
import { useModalita } from '../context/ModalitaContext';

// ═══════════════════════════════════════════════════════════════════════════
// PLANNING DI LAVORO GENERATO — vista stampabile degli incarichi operativi.
// Espande i piani multipli con più giorni/orari in righe concrete per
// professionista → data → paziente. Stampa e riepilogo WhatsApp (testo
// composto, nessun invio automatico). Sola lettura: nessun dato modificato.
// ═══════════════════════════════════════════════════════════════════════════

const GIORNI_LABEL = ['Dom', 'Lun', 'Mar', 'Mer', 'Gio', 'Ven', 'Sab'];

interface Riga {
  data: Date;
  orario: string;
  minuti?: number;
  accessi?: number;
  prestazione: string;
  paziente: string;
  professionista: string;
  statoPiano: string;
}

function lunedi(d: Date) {
  const x = new Date(d);
  const g = (x.getDay() + 6) % 7; // 0=lun
  x.setDate(x.getDate() - g);
  return x;
}
const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const fmtData = (d: Date) => `${GIORNI_LABEL[d.getDay()]} ${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}`;

export default function PlanningLavoro() {
  const { isConvenzione } = useModalita();
  const [da, setDa] = useState(() => iso(lunedi(new Date())));
  const [a, setA] = useState(() => { const d = lunedi(new Date()); d.setDate(d.getDate() + 6); return iso(d); });
  const [piani, setPiani] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [filtroProf, setFiltroProf] = useState('tutti');

  const carica = useCallback(async () => {
    setLoading(true);
    try {
      const { data } = await api.get('/workplan', { params: { tipo: isConvenzione ? 'convenzione' : 'privato' } });
      setPiani(Array.isArray(data) ? data : data?.data || []);
    } catch {
      setPiani([]);
    } finally {
      setLoading(false);
    }
  }, [isConvenzione]);

  useEffect(() => { carica(); }, [carica]);

  // Espansione: ogni piano → righe concrete nel periodo selezionato
  const righe = useMemo(() => {
    const inizio = new Date(da + 'T00:00:00');
    const fine = new Date(a + 'T23:59:59');
    const out: Riga[] = [];

    for (const wp of piani) {
      if (wp.status === 'cancelled' || wp.inAccettazione) continue;
      const paz = wp.patient ? `${wp.patient.firstName || ''} ${wp.patient.lastName || ''}`.trim() : '—';
      const staffPrinc = wp.staff ? `${wp.staff.firstName || ''} ${wp.staff.lastName || ''}`.trim() : '';
      const profs: string[] = Array.isArray(wp.prestazioni) && wp.prestazioni.length
        ? wp.prestazioni.map((p: any) => p.staff ? `${p.staff.firstName || ''} ${p.staff.lastName || ''}`.trim() : '').filter(Boolean)
        : [staffPrinc || 'Non assegnato'];
      const profUnici = [...new Set(profs)];
      const startPiano = wp.date ? new Date(wp.date) : inizio;
      const endPiano = wp.dataFine ? new Date(wp.dataFine) : fine;
      const lo = startPiano > inizio ? startPiano : inizio;
      const hi = endPiano < fine ? endPiano : fine;
      if (lo > hi) continue;

      const giorni: any[] = Array.isArray(wp.giorniSettimana) ? wp.giorniSettimana : [];
      if (giorni.length) {
        // Piano ricorrente: una riga per ogni giorno attivo nel periodo
        const mappa = new Map(giorni.map((g: any) => [Number(g.giorno), g]));
        for (let d = new Date(lo); d <= hi; d.setDate(d.getDate() + 1)) {
          const g = mappa.get(d.getDay()) as any;
          if (!g) continue;
          for (const prof of profUnici) {
            out.push({
              data: new Date(d),
              orario: g.orario || wp.time || '',
              minuti: g.minutiPerAccesso,
              accessi: g.accessiAlGiorno,
              prestazione: g.prestazione || wp.task || '',
              paziente: paz,
              professionista: prof,
              statoPiano: wp.status,
            });
          }
        }
      } else {
        // Piano singolo: una riga se la data cade nel periodo
        if (startPiano >= inizio && startPiano <= fine) {
          for (const prof of profUnici) {
            out.push({
              data: new Date(startPiano),
              orario: wp.time || '',
              minuti: wp.duration,
              prestazione: wp.task || wp.tipoEsame || '',
              paziente: paz,
              professionista: prof,
              statoPiano: wp.status,
            });
          }
        }
      }
    }
    const filtrate = filtroProf === 'tutti' ? out : out.filter(r => r.professionista === filtroProf);
    return filtrate.sort((x, y) => x.data.getTime() - y.data.getTime() || x.orario.localeCompare(y.orario));
  }, [piani, da, a, filtroProf]);

  const professionisti = useMemo(() => [...new Set(righe.map(r => r.professionista))].sort(), [righe]);
  const perProf = useMemo(() => {
    const m = new Map<string, Riga[]>();
    for (const r of righe) { const arr = m.get(r.professionista) || []; arr.push(r); m.set(r.professionista, arr); }
    return [...m.entries()].sort((x, y) => x[0].localeCompare(y[0]));
  }, [righe]);

  const testoWhatsApp = useMemo(() => {
    const righeM = perProf.map(([prof, rr]) => {
      const body = rr.map(r =>
        `• ${fmtData(r.data)}${r.orario ? ' ' + r.orario : ''}${r.minuti ? ` (${r.minuti}')` : ''} — ${r.paziente}${r.prestazione ? ' — ' + r.prestazione : ''}${r.accessi && r.accessi > 1 ? ` ×${r.accessi}` : ''}`
      ).join('\n');
      return `*${prof}*\n${body}`;
    }).join('\n\n');
    return `📋 PLANNING DI LAVORO ${da} → ${a}\n\n${righeM || 'Nessun incarico nel periodo.'}`;
  }, [perProf, da, a]);

  const inviaWhatsApp = () => {
    window.open(`https://wa.me/?text=${encodeURIComponent(testoWhatsApp)}`, '_blank');
  };

  return (
    <div className="tw-p-4 md:tw-p-6 tw-max-w-6xl tw-mx-auto">
      <style>{`
        @media print {
          .no-print { display: none !important; }
          body { background: #fff !important; }
          .plan-group { break-inside: avoid; }
        }
      `}</style>

      <div className="tw-flex tw-flex-wrap tw-items-end tw-gap-3 tw-mb-5">
        <div className="tw-flex-1 tw-min-w-[200px]">
          <h1 className="tw-text-xl tw-font-bold tw-text-slate-800">📋 Planning di lavoro generato</h1>
          <p className="tw-text-sm tw-text-slate-500">Incarichi operativi per professionista — pronto da stampare o inviare</p>
        </div>
        <label className="tw-text-xs tw-font-semibold tw-text-slate-500 no-print">Da
          <input type="date" value={da} onChange={e => setDa(e.target.value)} className="tw-block tw-mt-1 tw-border tw-border-slate-300 tw-rounded tw-px-2 tw-py-1.5 tw-text-sm" />
        </label>
        <label className="tw-text-xs tw-font-semibold tw-text-slate-500 no-print">A
          <input type="date" value={a} onChange={e => setA(e.target.value)} className="tw-block tw-mt-1 tw-border tw-border-slate-300 tw-rounded tw-px-2 tw-py-1.5 tw-text-sm" />
        </label>
        <label className="tw-text-xs tw-font-semibold tw-text-slate-500 no-print">Professionista
          <select value={filtroProf} onChange={e => setFiltroProf(e.target.value)} className="tw-block tw-mt-1 tw-border tw-border-slate-300 tw-rounded tw-px-2 tw-py-1.5 tw-text-sm tw-min-w-[160px]">
            <option value="tutti">Tutti</option>
            {professionisti.map(p => <option key={p} value={p}>{p}</option>)}
          </select>
        </label>
        <div className="tw-flex tw-gap-2 no-print">
          <button onClick={() => window.print()} className="tw-bg-brand-700 tw-text-white tw-text-sm tw-font-semibold tw-px-4 tw-py-2 tw-rounded-lg hover:tw-bg-brand-800">🖨 Stampa</button>
          <button onClick={inviaWhatsApp} className="tw-bg-emerald-600 tw-text-white tw-text-sm tw-font-semibold tw-px-4 tw-py-2 tw-rounded-lg hover:tw-bg-emerald-700" title="Apre WhatsApp col riepilogo — nessun invio automatico">✉ WhatsApp</button>
        </div>
      </div>

      <p className="tw-text-xs tw-text-slate-500 tw-mb-4">Periodo {da} → {a} · {righe.length} turn{righe.length === 1 ? 'o' : 'i'} · generato il {new Date().toLocaleDateString('it-IT')}</p>

      {loading && <p className="tw-text-slate-500">Caricamento…</p>}
      {!loading && righe.length === 0 && <p className="tw-text-slate-500">Nessun incarico operativo nel periodo selezionato.</p>}

      {!loading && perProf.map(([prof, rr]) => (
        <div key={prof} className="plan-group tw-mb-5 tw-bg-white tw-rounded-xl tw-border tw-border-slate-200 tw-overflow-hidden">
          <div className="tw-bg-slate-50 tw-px-4 tw-py-2.5 tw-border-b tw-border-slate-200 tw-flex tw-items-center tw-justify-between">
            <h2 className="tw-font-bold tw-text-slate-800">{prof}</h2>
            <span className="tw-text-xs tw-text-slate-500">{rr.length} turn{rr.length === 1 ? 'o' : 'i'}</span>
          </div>
          <table className="tw-w-full tw-text-sm">
            <thead>
              <tr className="tw-text-left tw-text-xs tw-text-slate-500 tw-border-b tw-border-slate-100">
                <th className="tw-px-4 tw-py-2 tw-w-[110px]">Giorno</th>
                <th className="tw-px-4 tw-py-2 tw-w-[110px]">Orario</th>
                <th className="tw-px-4 tw-py-2">Paziente</th>
                <th className="tw-px-4 tw-py-2">Prestazione</th>
              </tr>
            </thead>
            <tbody>
              {rr.map((r, i) => (
                <tr key={i} className="tw-border-b tw-border-slate-50 last:tw-border-0">
                  <td className="tw-px-4 tw-py-2 tw-font-semibold">{fmtData(r.data)}</td>
                  <td className="tw-px-4 tw-py-2">{r.orario || '—'}{r.minuti ? <span className="tw-text-xs tw-text-slate-400"> ({r.minuti}')</span> : ''}{r.accessi && r.accessi > 1 ? <span className="tw-text-xs tw-text-slate-400"> ×{r.accessi}</span> : ''}</td>
                  <td className="tw-px-4 tw-py-2">{r.paziente}</td>
                  <td className="tw-px-4 tw-py-2 tw-text-slate-600">{r.prestazione || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ))}
    </div>
  );
}
