import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Eye, Download, CheckCircle2, Euro, FileSignature } from 'lucide-react';
import api from '../api/api';

interface ContrattoPipe {
  _id: string;
  patient?: { firstName?: string; lastName?: string; email?: string } | null;
  profilo?: string;
  importo?: number;
  data?: string;
  dataFirma?: string;
  stato: 'emesso' | 'firmato';
  accettato?: boolean;
  accettatoIl?: string;
  accettatoDa?: string;
  pagato?: boolean;
  pagatoIl?: string;
  pagatoDa?: string;
  nome?: string;
  email?: string;
  fatturaId?: string | null;
  fatturaNumero?: string | null;
  fatturaPazienteNumero?: string | null;
}

const euro = (n?: number) => `€ ${(Number(n) || 0).toFixed(2)}`;
const dataIt = (d?: string) => { try { return d ? new Date(d).toLocaleDateString('it-IT') : '—'; } catch { return '—'; } };

// Pannello Amministrazione: i contratti di intermediazione divisi nel loro
// percorso — da accettare → accettati (in attesa di fatturazione) → pagati
// (da fatturare) → fatturati. Gli accettati NON stanno insieme ai non accettati.
export default function ContrattiIntermediazionePanel() {
  const [contratti, setContratti] = useState<ContrattoPipe[]>([]);
  const [loading, setLoading] = useState(true);
  const [errore, setErrore] = useState('');

  const carica = async () => {
    setLoading(true); setErrore('');
    try {
      const res = await api.get('/contratti-pazienti/pipeline-intermediazione');
      setContratti(res.data || []);
    } catch (err: any) {
      setErrore(err?.response?.data?.message || 'Errore nel caricamento dei contratti di intermediazione');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { carica(); }, []);

  const isAccettato = (c: ContrattoPipe) => c.stato === 'firmato' || !!c.accettato || !!c.pagato;
  const attesa = useMemo(() => contratti.filter(c => !isAccettato(c)), [contratti]);
  const accettati = useMemo(() => contratti.filter(c => isAccettato(c) && !c.pagato && !c.fatturaId), [contratti]);
  const daFatturare = useMemo(() => contratti.filter(c => isAccettato(c) && c.pagato && !c.fatturaId), [contratti]);
  const fatturati = useMemo(() => contratti.filter(c => c.fatturaId), [contratti]);

  const agisci = async (fn: () => Promise<any>, errMsg: string) => {
    try { await fn(); await carica(); } catch (err: any) {
      alert(err?.response?.data?.message || errMsg);
    }
  };
  const accetta = (c: ContrattoPipe, on = true) => agisci(() => api.patch(`/contratti-pazienti/${c._id}/accetta`, { accettato: on }), "Errore nell'accettazione");
  const segnaPagato = (c: ContrattoPipe, on = true) => agisci(() => api.patch(`/contratti-pazienti/${c._id}/pagato`, { pagato: on }), 'Errore nella registrazione del pagamento');
  const emettiFattura = (c: ContrattoPipe) => {
    if (!window.confirm(`Emettere la fattura per il corrispettivo (${euro(c.importo)} + IVA 22%)?`)) return;
    agisci(() => api.post(`/contratti-pazienti/${c._id}/fattura`), 'Errore nella generazione della fattura');
  };
  const apriFirmato = async (c: ContrattoPipe) => {
    try {
      const res = await api.get(`/contratti-pazienti/${c._id}/pdf`, { responseType: 'blob' });
      window.open(URL.createObjectURL(new Blob([res.data], { type: 'text/html' })), '_blank');
    } catch (err: any) {
      alert(err?.response?.data?.message || 'Documento non disponibile');
    }
  };

  const btn = (label: React.ReactNode, onClick: () => void, bg: string, color: string, title?: string, big = false) => (
    <button type="button" onClick={onClick} title={title}
      style={{ background: bg, border: 'none', borderRadius: '6px', padding: big ? '7px 12px' : '6px 9px', cursor: 'pointer', color, fontSize: '0.78rem', fontWeight: 700, whiteSpace: 'nowrap', display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
      {label}
    </button>
  );

  const tabella = (lista: ContrattoPipe[], titolo: string, colore: string, bg: string, bordo: string, azioni: (c: ContrattoPipe) => React.ReactNode) => (
    <div style={{ marginTop: '16px' }}>
      <h4 style={{ margin: 0, padding: '8px 12px', background: bg, color: colore, borderRadius: '8px 8px 0 0', fontSize: '0.88rem', fontWeight: 700 }}>
        {titolo} <span style={{ background: '#fff', borderRadius: '12px', padding: '1px 9px', fontSize: '0.78rem' }}>{lista.length}</span>
      </h4>
      <div style={{ overflowX: 'auto', border: `1px solid ${bordo}`, borderTop: 'none', borderRadius: '0 0 8px 8px' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.85rem' }}>
          <thead>
            <tr style={{ borderBottom: '2px solid #e2e8f0', textAlign: 'left' }}>
              <th style={{ padding: '8px' }}>Cliente</th>
              <th style={{ padding: '8px' }}>Profilo</th>
              <th style={{ padding: '8px' }}>Contratto del</th>
              <th style={{ padding: '8px' }}>Accettato/Pagato il</th>
              <th style={{ padding: '8px', textAlign: 'right' }}>Corrispettivo</th>
              <th style={{ padding: '8px', textAlign: 'center' }}>Stato</th>
              <th style={{ padding: '8px' }} />
            </tr>
          </thead>
          <tbody>
            {lista.map(c => {
              const paz = c.patient ? `${c.patient.firstName || ''} ${c.patient.lastName || ''}`.trim() : (c.nome || '—');
              const stato = c.fatturaId
                ? { t: `🧾 Fatturato${c.fatturaNumero ? ` · ${c.fatturaNumero}` : ''}`, bg: '#f3e8ff', cl: '#7e22ce' }
                : c.pagato
                  ? { t: '💰 Pagato — da fatturare', bg: '#dbeafe', cl: '#1d4ed8' }
                  : c.stato === 'firmato'
                    ? { t: '✓ Accettato ✍️', bg: '#dcfce7', cl: '#166534' }
                    : c.accettato
                      ? { t: '✓ Accettato (ufficio)', bg: '#dcfce7', cl: '#166534' }
                      : { t: '⏳ In attesa', bg: '#fef3c7', cl: '#92400e' };
              return (
                <tr key={c._id} style={{ borderBottom: '1px solid #f1f5f9' }}>
                  <td style={{ padding: '8px', fontWeight: 600 }}>
                    {paz}
                    {c.fatturaPazienteNumero && !c.fatturaId && (
                      <div style={{ fontSize: '0.72rem', color: '#7e22ce', fontWeight: 600 }}>🧾 già fatturato al paziente: {c.fatturaPazienteNumero}</div>
                    )}
                  </td>
                  <td style={{ padding: '8px' }}>{c.profilo || '—'}</td>
                  <td style={{ padding: '8px' }}>{dataIt(c.data)}</td>
                  <td style={{ padding: '8px' }}>
                    {c.dataFirma ? `✍️ ${dataIt(c.dataFirma)}` : c.accettatoIl ? `✓ ${dataIt(c.accettatoIl)}${c.accettatoDa ? ` · ${c.accettatoDa}` : ''}` : '—'}
                    {c.pagatoIl ? <div style={{ fontSize: '0.78rem', color: '#1d4ed8' }}>💰 {dataIt(c.pagatoIl)}{c.pagatoDa ? ` · ${c.pagatoDa}` : ''}</div> : null}
                  </td>
                  <td style={{ padding: '8px', textAlign: 'right', fontWeight: 700, color: '#166534' }}>{euro(c.importo)}</td>
                  <td style={{ padding: '8px', textAlign: 'center' }}>
                    <span style={{ padding: '3px 10px', borderRadius: '10px', fontSize: '0.75rem', fontWeight: 700, background: stato.bg, color: stato.cl, whiteSpace: 'nowrap' }}>{stato.t}</span>
                  </td>
                  <td style={{ padding: '8px' }}>
                    <div style={{ display: 'flex', gap: '6px', justifyContent: 'flex-end', flexWrap: 'wrap' }}>
                      {c.stato === 'firmato' && btn(<><Eye size={13} /> Firmato</>, () => apriFirmato(c), '#f0f9ff', '#0ea5e9', 'Apri il contratto firmato')}
                      {azioni(c)}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );

  return (
    <div className="ab-panel" style={{ marginTop: '20px' }}>
      <div className="ab-panel-head">
        <h2 className="ab-h2"><FileSignature size={18} style={{ verticalAlign: '-3px', marginRight: '6px' }} />Contratti intermediazione — percorso verso la fattura</h2>
        <span className="ab-count">{contratti.length} contratti</span>
      </div>
      <div className="ab-panel-body">
        <p style={{ fontSize: '0.8rem', color: 'var(--gray-500)', margin: '0 0 4px' }}>
          Percorso distinto dei preventivi: <strong>in attesa</strong> → <strong>accettati</strong> (firma cliente o ufficio, in attesa di fatturazione) → <strong>pagati</strong> (devono passare a fatturazione) → <strong>fatturati</strong>. Gestione completa in <Link to="/archivi-intermediazione" style={{ color: 'var(--brand-700)' }}>Archivi intermediazione</Link>.
        </p>
        {loading ? (
          <p className="ab-empty">Caricamento contratti…</p>
        ) : errore ? (
          <p className="ab-empty" style={{ color: '#b91c1c' }}>{errore}</p>
        ) : contratti.length === 0 ? (
          <p className="ab-empty">Nessun contratto di intermediazione in archivio.</p>
        ) : (
          <>
            {attesa.length > 0 && tabella(attesa, '⏳ In attesa di accettazione', '#92400e', '#fef3c7', '#fde68a', c => (
              <>
                {btn(<><CheckCircle2 size={13} /> Accetta</>, () => accetta(c), '#dcfce7', '#166534', "Accettato dall'ufficio — diventa pronto per la fatturazione")}
                {btn(<><Euro size={13} /> Pagato</>, () => segnaPagato(c), '#dbeafe', '#1d4ed8', 'Soldi arrivati senza accettazione firmata — vale come accettazione e va in fatturazione')}
              </>
            ))}
            {accettati.length > 0 && tabella(accettati, '✓ Accettati — in attesa di fatturazione', '#166534', '#dcfce7', '#bbf7d0', c => (
              <>
                {btn(<><Euro size={13} /> Pagato</>, () => segnaPagato(c), '#dbeafe', '#1d4ed8', 'Il cliente ha pagato il corrispettivo')}
                {c.fatturaPazienteNumero
                  ? <span style={{ fontSize: '0.74rem', color: '#7e22ce', fontWeight: 700, alignSelf: 'center' }}>già fatturato ({c.fatturaPazienteNumero})</span>
                  : btn('→ Fattura', () => emettiFattura(c), '#f3e8ff', '#7e22ce', 'Emetti la fattura del corrispettivo')}
                {c.accettato && c.stato !== 'firmato' && btn('↩', () => accetta(c, false), '#fef3c7', '#92400e', 'Riporta in attesa di accettazione')}
              </>
            ))}
            {daFatturare.length > 0 && tabella(daFatturare, '💰 Pagati — devono passare a fatturazione', '#1d4ed8', '#dbeafe', '#bfdbfe', c => (
              <>
                {c.fatturaPazienteNumero
                  ? <span style={{ fontSize: '0.74rem', color: '#7e22ce', fontWeight: 700, alignSelf: 'center' }}>già fatturato ({c.fatturaPazienteNumero})</span>
                  : btn('→ Emetti fattura', () => emettiFattura(c), '#7e22ce', '#fff', 'Il corrispettivo è pagato: emetti la fattura', true)}
                {btn('↩', () => segnaPagato(c, false), '#fef3c7', '#92400e', 'Annulla il segno di pagato')}
              </>
            ))}
            {fatturati.length > 0 && tabella(fatturati, '🧾 Fatturati', '#7e22ce', '#f3e8ff', '#e9d5ff', c => (
              <>
                {c.fatturaId && btn(<><Download size={13} /> Fattura</>, async () => {
                  try {
                    const res = await api.get(`/fatturazione-documenti/${c.fatturaId}/pdf`, { responseType: 'blob' });
                    const a = document.createElement('a');
                    a.href = URL.createObjectURL(new Blob([res.data], { type: 'application/pdf' }));
                    a.download = `${c.fatturaNumero || 'fattura'}.pdf`;
                    a.click();
                  } catch { alert('Fattura non disponibile'); }
                }, '#f3e8ff', '#7e22ce', 'Scarica la fattura emessa')}
              </>
            ))}
            {contratti.length > 0 && attesa.length + accettati.length + daFatturare.length + fatturati.length === 0 && (
              <p className="ab-empty">Tutti i contratti risultano in un percorso completo.</p>
            )}
          </>
        )}
      </div>
    </div>
  );
}
