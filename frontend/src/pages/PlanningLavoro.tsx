import { useCallback, useEffect, useMemo, useState } from 'react';
import api from '../api/api';
import { useModalita } from '../context/ModalitaContext';

// ═══════════════════════════════════════════════════════════════════════════
// PLANNING DI LAVORO GENERATO — vista per PAZIENTE degli incarichi creati:
// quali operatori coprono il piano, da che ora a che ora, quali giorni e
// quanti giorni ha il piano di lavoro. Stampa e riepilogo WhatsApp
// (testo composto, nessun invio automatico). Sola lettura.
// ═══════════════════════════════════════════════════════════════════════════

const GIORNI_LABEL = ['Dom', 'Lun', 'Mar', 'Mer', 'Gio', 'Ven', 'Sab'];

interface Turno {
  professionisti: string[];
  giorni: string;           // "Lun, Mer, Ven" oppure "Mar 03/12"
  orari: string;            // "10:30–12:00" oppure per-giorno "Lun 10–11 · Mer 15–16"
  nGiorni: string;          // "3 gg/sett." oppure "1 data"
  periodo: string;          // "dal 01/11" o "01/11 → 30/04"
  prestazione: string;
  statoPiano: string;
}

function isoD(d: Date) { return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; }
function fmtD(d: Date) { return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}`; }
function lunedi(d: Date) { const x = new Date(d); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return x; }
function orarioFine(hhmm: string, minuti: number) {
  const [h, m] = hhmm.split(':').map(Number);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return '';
  const t = new Date(2000, 0, 1, h, m + (minuti || 0));
  return `${String(t.getHours()).padStart(2, '0')}:${String(t.getMinutes()).padStart(2, '0')}`;
}

export default function PlanningLavoro() {
  const { isConvenzione } = useModalita();
  const [da, setDa] = useState(() => isoD(lunedi(new Date())));
  const [a, setA] = useState(() => { const d = lunedi(new Date()); d.setDate(d.getDate() + 6); return isoD(d); });
  const [piani, setPiani] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [filtroPaz, setFiltroPaz] = useState('tutti');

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

  // Per ogni paziente: gli incarichi creati per lui nel periodo
  const perPaziente = useMemo(() => {
    const inizio = new Date(da + 'T00:00:00');
    const fine = new Date(a + 'T23:59:59');
    const mappa = new Map<string, Turno[]>();

    for (const wp of piani) {
      if (wp.status === 'cancelled' || wp.inAccettazione) continue;
      const paz = wp.patient ? `${wp.patient.firstName || ''} ${wp.patient.lastName || ''}`.trim() : '—';
      if (filtroPaz !== 'tutti' && String(wp.patient?._id) !== filtroPaz) continue;

      const startPiano = wp.date ? new Date(wp.date) : inizio;
      const endPiano = wp.dataFine ? new Date(wp.dataFine) : null;
      const lo = startPiano > inizio ? startPiano : inizio;
      const hi = endPiano && endPiano < fine ? endPiano : fine;
      if (lo > hi) continue; // piano non copre il periodo selezionato

      // Operatori: prestazioni[].staff se presenti, altrimenti staff principale
      const profs: string[] = Array.isArray(wp.prestazioni) && wp.prestazioni.length
        ? wp.prestazioni.map((p: any) => p.staff ? `${p.staff.firstName || ''} ${p.staff.lastName || ''}`.trim() : '').filter(Boolean)
        : [wp.staff ? `${wp.staff.firstName || ''} ${wp.staff.lastName || ''}`.trim() : 'Non assegnato'];
      const professionisti = [...new Set(profs)];

      const giorni: any[] = Array.isArray(wp.giorniSettimana) ? [...wp.giorniSettimana].sort((x: any, y: any) => ((x.giorno + 6) % 7) - ((y.giorno + 6) % 7)) : [];
      let giorniTxt: string, orariTxt: string, nGiorni: string;

      if (giorni.length) {
        giorniTxt = giorni.map((g: any) => GIORNI_LABEL[g.giorno]).join(', ');
        // Se gli orari sono tutti uguali mostra una sola fascia, altrimenti per giorno
        const fasce = giorni.map((g: any) => {
          const ini = g.orario || wp.time || '';
          const fin = ini ? orarioFine(ini, g.minutiPerAccesso || wp.duration || 0) : '';
          return { g, fascia: fin ? `${ini}–${fin}` : ini || '—' };
        });
        const unica = new Set(fasce.map(f => f.fascia)).size === 1;
        orariTxt = unica ? fasce[0].fascia : fasce.map(f => `${GIORNI_LABEL[f.g.giorno]} ${f.fascia}`).join(' · ');
        nGiorni = `${giorni.length} gg/sett.`;
      } else {
        giorniTxt = `${GIORNI_LABEL[startPiano.getDay()]} ${fmtD(startPiano)}`;
        const ini = wp.time || '';
        orariTxt = ini ? `${ini}–${orarioFine(ini, wp.duration || 0)}` : '—';
        nGiorni = '1 data';
      }

      const periodo = endPiano ? `${fmtD(startPiano)} → ${fmtD(endPiano)}` : `dal ${fmtD(startPiano)}`;
      const prestazione = wp.task || wp.tipoEsame || giorni.map((g: any) => g.prestazione).filter(Boolean).join(', ') || '—';

      const turno: Turno = { professionisti, giorni: giorniTxt, orari: orariTxt, nGiorni, periodo, prestazione, statoPiano: wp.status };
      const arr = mappa.get(paz) || []; arr.push(turno); mappa.set(paz, arr);
    }
    return [...mappa.entries()].sort((x, y) => x[0].localeCompare(y[0]));
  }, [piani, da, a, filtroPaz]);

  const pazienti = useMemo(() => {
    const m = new Map<string, string>();
    for (const wp of piani) {
      if (wp.patient?._id) m.set(String(wp.patient._id), `${wp.patient.firstName || ''} ${wp.patient.lastName || ''}`.trim());
    }
    return [...m.entries()].sort((x, y) => x[1].localeCompare(y[1]));
  }, [piani]);

  const nTurni = perPaziente.reduce((s, [, rr]) => s + rr.length, 0);

  const testoWhatsApp = useMemo(() => {
    const corpo = perPaziente.map(([paz, turni]) => {
      const body = turni.map(t =>
        `• ${t.prestazione}: ${t.giorni} ${t.orari} (${t.nGiorni}) — ${t.professionisti.join(', ')} — piano ${t.periodo}`
      ).join('\n');
      return `*${paz}*\n${body}`;
    }).join('\n\n');
    return `📋 PLANNING DI LAVORO ${da} → ${a}\n\n${corpo || 'Nessun incarico nel periodo.'}`;
  }, [perPaziente, da, a]);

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
          <p className="tw-text-sm tw-text-slate-500">Per paziente: incarichi, operatori, giorni e orari — da stampare o inviare</p>
        </div>
        <label className="tw-text-xs tw-font-semibold tw-text-slate-500 no-print">Da
          <input type="date" value={da} onChange={e => setDa(e.target.value)} className="tw-block tw-mt-1 tw-border tw-border-slate-300 tw-rounded tw-px-2 tw-py-1.5 tw-text-sm" />
        </label>
        <label className="tw-text-xs tw-font-semibold tw-text-slate-500 no-print">A
          <input type="date" value={a} onChange={e => setA(e.target.value)} className="tw-block tw-mt-1 tw-border tw-border-slate-300 tw-rounded tw-px-2 tw-py-1.5 tw-text-sm" />
        </label>
        <label className="tw-text-xs tw-font-semibold tw-text-slate-500 no-print">Paziente
          <select value={filtroPaz} onChange={e => setFiltroPaz(e.target.value)} className="tw-block tw-mt-1 tw-border tw-border-slate-300 tw-rounded tw-px-2 tw-py-1.5 tw-text-sm tw-min-w-[160px]">
            <option value="tutti">Tutti</option>
            {pazienti.map(([id, nome]) => <option key={id} value={id}>{nome}</option>)}
          </select>
        </label>
        <div className="tw-flex tw-gap-2 no-print">
          <button onClick={() => window.print()} className="tw-bg-brand-700 tw-text-white tw-text-sm tw-font-semibold tw-px-4 tw-py-2 tw-rounded-lg hover:tw-bg-brand-800">🖨 Stampa</button>
          <button onClick={inviaWhatsApp} className="tw-bg-emerald-600 tw-text-white tw-text-sm tw-font-semibold tw-px-4 tw-py-2 tw-rounded-lg hover:tw-bg-emerald-700" title="Apre WhatsApp col riepilogo — nessun invio automatico">✉ WhatsApp</button>
        </div>
      </div>

      <p className="tw-text-xs tw-text-slate-500 tw-mb-4">Periodo {da} → {a} · {nTurni} incarich{nTurni === 1 ? 'o' : 'i'} su {perPaziente.length} pazient{perPaziente.length === 1 ? 'e' : 'i'} · generato il {new Date().toLocaleDateString('it-IT')}</p>

      {loading && <p className="tw-text-slate-500">Caricamento…</p>}
      {!loading && perPaziente.length === 0 && <p className="tw-text-slate-500">Nessun incarico operativo nel periodo selezionato.</p>}

      {!loading && perPaziente.map(([paz, turni]) => (
        <div key={paz} className="plan-group tw-mb-5 tw-bg-white tw-rounded-xl tw-border tw-border-slate-200 tw-overflow-hidden">
          <div className="tw-bg-slate-50 tw-px-4 tw-py-2.5 tw-border-b tw-border-slate-200 tw-flex tw-items-center tw-justify-between">
            <h2 className="tw-font-bold tw-text-slate-800">{paz}</h2>
            <span className="tw-text-xs tw-text-slate-500">{turni.length} incarich{turni.length === 1 ? 'o' : 'i'}</span>
          </div>
          <table className="tw-w-full tw-text-sm">
            <thead>
              <tr className="tw-text-left tw-text-xs tw-text-slate-500 tw-border-b tw-border-slate-100">
                <th className="tw-px-4 tw-py-2">Operatori</th>
                <th className="tw-px-4 tw-py-2 tw-w-[150px]">Giorni</th>
                <th className="tw-px-4 tw-py-2 tw-w-[190px]">Orario</th>
                <th className="tw-px-4 tw-py-2 tw-w-[90px]">N° giorni</th>
                <th className="tw-px-4 tw-py-2 tw-w-[130px]">Periodo piano</th>
                <th className="tw-px-4 tw-py-2">Prestazione</th>
              </tr>
            </thead>
            <tbody>
              {turni.map((t, i) => (
                <tr key={i} className="tw-border-b tw-border-slate-50 last:tw-border-0 tw-align-top">
                  <td className="tw-px-4 tw-py-2 tw-font-semibold">{t.professionisti.join(', ')}</td>
                  <td className="tw-px-4 tw-py-2">{t.giorni}</td>
                  <td className="tw-px-4 tw-py-2">{t.orari}</td>
                  <td className="tw-px-4 tw-py-2 tw-text-slate-600">{t.nGiorni}</td>
                  <td className="tw-px-4 tw-py-2 tw-text-slate-600">{t.periodo}</td>
                  <td className="tw-px-4 tw-py-2 tw-text-slate-600">{t.prestazione}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ))}
    </div>
  );
}
