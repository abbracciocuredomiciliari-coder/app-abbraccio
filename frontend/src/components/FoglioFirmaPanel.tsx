import { useCallback, useEffect, useState } from 'react';
import api from '../api/api';
import { PenLine, Copy, MessageCircle, Mail, Download, Trash2 } from 'lucide-react';
import { normalizzaWhatsApp } from '../utils/linkOperatore';

// ═══════════════════════════════════════════════════════════════════════════
// Pannello "Foglio firma professionista" — crea/gestisce il link breve che
// l'operatore apre SENZA account per verificare e firmare il foglio delle
// prestazioni (accessi confermati di un periodo). OTP via email sul recapito
// già presente in anagrafica.
// ═══════════════════════════════════════════════════════════════════════════

interface Stato {
  presente: boolean;
  grantId?: string;
  status?: string;
  firmato?: boolean;
  signedAt?: string;
  expiresAt?: string;
  apertoIl?: string;
  pdfPronto?: boolean;
  periodo?: string;
  accessi?: number;
  professionista?: string;
  operatoreEmail?: string | null;
  operatoreTelefono?: string | null;
  accessiConfermatiPeriodo?: number | null;
}

const STATO_LABEL: Record<string, { t: string; c: string }> = {
  issued: { t: '🔗 Link pronto', c: '#1d4ed8' },
  opened: { t: '👁️ Aperto dal professionista', c: '#7c3aed' },
  signed: { t: '✅ Firmato', c: '#15803d' },
  revoked: { t: '⛔ Revocato', c: '#b91c1c' },
  scaduto: { t: '⌛ Scaduto', c: '#b45309' },
};

export default function FoglioFirmaPanel({ workPlanId }: { workPlanId: string }) {
  const [stato, setStato] = useState<Stato | null>(null);
  const [url, setUrl] = useState('');
  const [da, setDa] = useState(() => new Date(Date.now() - 30 * 86400000).toISOString().slice(0, 10));
  const [a, setA] = useState(() => new Date().toISOString().slice(0, 10));
  const [ore, setOre] = useState(48);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');

  const carica = useCallback(async () => {
    try {
      const { data } = await api.get(`/workplan/${workPlanId}/foglio-firma`, { params: { da, a } });
      setStato(data);
    } catch { /* pannello tollerante */ }
  }, [workPlanId, da, a]);

  useEffect(() => { carica(); }, [carica]);

  const crea = async () => {
    setBusy(true); setMsg('');
    try {
      const { data } = await api.post(`/workplan/${workPlanId}/foglio-firma`, { da, a, ttlHours: ore });
      setUrl(data.url);
      setMsg('Link pronto: condividilo con WhatsApp o email. All\'apertura il professionista riceverà un codice sulla sua email.');
      await carica();
    } catch (e: any) {
      const code = e?.response?.data?.message;
      setMsg(code === 'foglio_senza_accessi_confermati'
        ? 'Nel periodo scelto non ci sono accessi con entrata e uscita confermati.'
        : code === 'professionista_senza_recapito'
          ? 'Il professionista non ha un indirizzo email in anagrafica: il codice di verifica non potrebbe arrivare.'
          : code === 'incarico_senza_professionista'
            ? 'Assegna il professionista al piano prima di creare il link.'
            : code || 'Creazione non riuscita. Riprova.');
    } finally { setBusy(false); }
  };

  const revoca = async () => {
    if (!stato?.grantId) return;
    setBusy(true); setMsg('');
    try {
      await api.delete(`/workplan/${workPlanId}/foglio-firma/${stato.grantId}`);
      setUrl('');
      setMsg('Link revocato. Il documento già firmato resta in archivio.');
      await carica();
    } catch { setMsg('Revoca non riuscita.'); } finally { setBusy(false); }
  };

  const copia = async () => {
    try { await navigator.clipboard.writeText(url); setMsg('Link copiato.'); }
    catch { setMsg('Copia non disponibile: seleziona il link a mano.'); }
  };

  const testoLink = `Abbraccio Cure Domiciliari — ${stato?.professionista || 'Professionista'}, puoi controllare e firmare il foglio delle prestazioni da questo link personale: ${url}. All'apertura riceverai un codice di verifica sulla tua email. Non serve un account del gestionale.`;
  const waPhone = normalizzaWhatsApp(stato?.operatoreTelefono || '') || '';

  const inviaEmail = async () => {
    setBusy(true); setMsg('');
    try {
      await api.post(`/workplan/${workPlanId}/foglio-firma/invia`, { url });
      setMsg('Email con il link inviata al professionista.');
    } catch (e: any) {
      setMsg(e?.response?.data?.message || 'Invio email non riuscito.');
    } finally { setBusy(false); }
  };

  const scaricaPdf = async () => {
    try {
      const { data } = await api.get(`/workplan/${workPlanId}/foglio-firma/pdf`, { responseType: 'blob' });
      const blobUrl = URL.createObjectURL(new Blob([data], { type: 'application/pdf' }));
      window.open(blobUrl, '_blank');
    } catch { setMsg('PDF firmato non ancora disponibile.'); }
  };

  const st = STATO_LABEL[stato?.status || ''] || null;
  const stile = { input: { padding: '9px 10px', borderRadius: 8, border: '1px solid #cbd5e1', fontSize: '0.86rem', width: '100%', boxSizing: 'border-box' } as React.CSSProperties };
  const btn = (bg: string, extra: React.CSSProperties = {}): React.CSSProperties => ({ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '9px 14px', borderRadius: 9, border: 'none', background: bg, color: '#fff', fontWeight: 700, fontSize: '0.82rem', cursor: 'pointer', minHeight: 42, ...extra });

  return (
    <div style={{ border: '1px solid #c7d9e8', borderRadius: 12, padding: 14, background: '#fafdff' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 800, color: '#146e72', marginBottom: 6 }}>
        <PenLine size={17} /> Foglio firma professionista
      </div>
      <p style={{ margin: '0 0 10px', fontSize: '0.78rem', color: '#475569', lineHeight: 1.45 }}>
        Link breve per firmare il foglio delle prestazioni <strong>solo degli accessi confermati</strong> nel periodo — senza account.
        All'apertura il professionista riceve un <strong>codice di verifica sulla sua email</strong>.
      </p>

      {st && (
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', marginBottom: 10 }}>
          <span style={{ background: `${st.c}18`, color: st.c, fontWeight: 800, fontSize: '0.78rem', padding: '4px 10px', borderRadius: 8 }}>{st.t}</span>
          {stato?.periodo && <span style={{ fontSize: '0.75rem', color: '#64748b' }}>{stato.periodo} · {stato.accessi} accessi</span>}
          {stato?.signedAt && <span style={{ fontSize: '0.75rem', color: '#64748b' }}>firmato il {new Date(stato.signedAt).toLocaleString('it-IT')}</span>}
        </div>
      )}

      {!stato?.firmato && (
        <>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'flex-end', marginBottom: 10 }}>
            <label style={{ fontSize: '0.72rem', fontWeight: 700, color: '#64748b' }}>Da
              <input type="date" value={da} onChange={e => setDa(e.target.value)} style={stile.input} />
            </label>
            <label style={{ fontSize: '0.72rem', fontWeight: 700, color: '#64748b' }}>A
              <input type="date" value={a} onChange={e => setA(e.target.value)} style={stile.input} />
            </label>
            <label style={{ fontSize: '0.72rem', fontWeight: 700, color: '#64748b' }}>Validità
              <select value={ore} onChange={e => setOre(Number(e.target.value))} style={stile.input}>
                <option value={24}>24 ore</option>
                <option value={48}>48 ore</option>
                <option value={72}>72 ore</option>
              </select>
            </label>
            <button type="button" onClick={crea} disabled={busy} style={btn('#146e72')}>
              {stato?.presente && ['issued', 'opened'].includes(stato.status || '') ? 'Rigenera link' : 'Crea link firma'}
            </button>
          </div>
          {stato?.accessiConfermatiPeriodo != null && (
            <p style={{ margin: '-4px 0 10px', fontSize: '0.75rem', color: stato.accessiConfermatiPeriodo > 0 ? '#15803d' : '#b45309' }}>
              {stato.accessiConfermatiPeriodo} accessi confermati nel periodo selezionato
            </p>
          )}
        </>
      )}

      {url && !stato?.firmato && (
        <div style={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: 9, padding: 10, marginBottom: 10 }}>
          <input readOnly value={url} onFocus={e => e.target.select()} style={{ ...stile.input, fontSize: '0.75rem', color: '#1d4ed8', marginBottom: 8 }} />
          <div style={{ display: 'flex', gap: 7, flexWrap: 'wrap' }}>
            <button type="button" onClick={copia} style={btn('#475569')}><Copy size={14} /> Copia</button>
            {waPhone && (
              <a href={`https://wa.me/${waPhone}?text=${encodeURIComponent(testoLink)}`} target="_blank" rel="noopener noreferrer" style={{ ...btn('#16a34a'), textDecoration: 'none' }}>
                <MessageCircle size={14} /> WhatsApp
              </a>
            )}
            {stato?.operatoreEmail && (
              <button type="button" onClick={inviaEmail} disabled={busy} style={btn('#1d4ed8')}><Mail size={14} /> Email</button>
            )}
            {stato?.grantId && <button type="button" onClick={revoca} disabled={busy} style={btn('#b91c1c')}><Trash2 size={14} /> Revoca</button>}
          </div>
        </div>
      )}

      {stato?.firmato && stato.pdfPronto && (
        <div style={{ display: 'flex', gap: 7, flexWrap: 'wrap', marginBottom: 6 }}>
          <button type="button" onClick={scaricaPdf} style={btn('#146e72')}><Download size={14} /> Scarica PDF firmato</button>
        </div>
      )}
      {stato?.firmato && (
        <p style={{ margin: '0 0 4px', fontSize: '0.75rem', color: '#64748b' }}>
          Firmato da {stato.professionista}. Il PDF resta in archivio anche dopo la scadenza del link.
        </p>
      )}

      {msg && <p role="status" style={{ margin: '6px 0 0', fontSize: '0.8rem', fontWeight: 600, color: '#334155' }}>{msg}</p>}
    </div>
  );
}
