import { useEffect, useRef, useState } from 'react';
import FirmaCanvas from '../components/FirmaCanvas';

// ═══════════════════════════════════════════════════════════════════════════
// PAGINA PUBBLICA FOGLIO FIRMA — il professionista apre /firma-presenze#TOKEN
// senza account: verifica OTP sulla sua email → vede SOLO il suo foglio →
// conferma e firma → scarica il PDF. Il token resta nel frammento (mai inviato
// in path/query/log). fetch diretta: niente interceptor auth del gestionale.
// ═══════════════════════════════════════════════════════════════════════════

interface Sheet { title: string; reference: string; professionalLabel: string; patientLabel?: string; periodLabel: string; rows: { date: string; start: string; end: string; endDate?: string }[]; }

const MESSAGGI: Record<string, string> = {
  link_non_valido_o_scaduto: 'Il link è scaduto o è stato revocato. Chiedi un nuovo link all\'ufficio.',
  verifica_destinatario_richiesta: 'Il codice di verifica manca o non è valido. Controlla e riprova.',
  documento_modificato_richiedere_nuovo_link: 'Il foglio è cambiato rispetto a quando è stato creato il link: chiedi un nuovo link all\'ufficio.',
  sessione_scaduta: 'La sessione è scaduta. Riapri il link ricevuto e inserisci di nuovo il codice.',
  gia_firmato: 'Questo foglio risulta già firmato. L\'ufficio conserva il PDF.',
  troppi_tentativi_richiedi_un_nuovo_codice: 'Troppi tentativi: richiedi un nuovo codice di verifica.',
  attendi_prima_di_richiedere_un_altro_codice: 'Attendi un minuto prima di richiedere un altro codice.',
  troppi_codici_richiesti: 'Hai richiesto troppi codici. Chiedi assistenza all\'ufficio.',
  consenso_richiesto: 'Devi confermare la dichiarazione prima di firmare.',
  nome_non_valido: 'Inserisci nome e cognome del firmatario.',
  firma_non_valida: 'Traccia una firma leggibile nel riquadro prima di confermare.',
  csrf_non_valido: 'Sessione non valida: riapri il link.',
  pdf_non_disponibile: 'Il PDF non è ancora disponibile.',
};

export default function FirmaPresenze() {
  const [token] = useState(() => window.location.hash.slice(1));
  const [csrf, setCsrf] = useState('');
  const [sheet, setSheet] = useState<Sheet | null>(null);
  const [signed, setSigned] = useState(false);
  const [expiresAt, setExpiresAt] = useState<number>(0);
  const [proof, setProof] = useState('');
  const [name, setName] = useState('');
  const [consent, setConsent] = useState(false);
  const [firmaBase64, setFirmaBase64] = useState('');
  const [firmaKey, setFirmaKey] = useState(0); // reset canvas
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ testo: string; errore?: boolean }>({ testo: '' });
  const [fase, setFase] = useState<'verifica' | 'foglio'>('verifica');
  const avviato = useRef(false);

  const call = async (path: string, body?: any) => {
    const res = await fetch(`/api/firma-pubblica/${path}`, {
      method: body ? 'POST' : 'GET',
      credentials: 'same-origin',
      cache: 'no-store',
      headers: body ? { 'Content-Type': 'application/json', 'X-Signing-CSRF': csrf } : {},
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(MESSAGGI[data.error] || 'Operazione non riuscita. Riprova o contatta l\'ufficio.');
    return data;
  };

  const mostra = (data: any) => {
    setSheet(data.sheet); setSigned(!!data.signed); setExpiresAt(new Date(data.expiresAt).getTime());
    setFase('foglio');
  };

  // Pulizia: il token resta solo in memoria, fuori dalla barra indirizzi/history
  useEffect(() => {
    if (window.location.hash) history.replaceState(null, '', window.location.pathname);
  }, []);

  // Riapertura dopo refresh: ripristina sessione esistente (cookie httpOnly)
  useEffect(() => {
    if (avviato.current) return;
    avviato.current = true;
    if (token) return; // il flusso parte dal pulsante "Invia codice"
    (async () => {
      try {
        const s = await call('riprendi', {});
        setCsrf(s.csrf);
        mostra(await call('foglio'));
      } catch {
        setMsg({ testo: 'Apri il link completo ricevuto dall\'ufficio. Se è scaduto, chiedine uno nuovo.', errore: true });
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const inviaCodice = async () => {
    if (busy) return;
    setBusy(true); setMsg({ testo: '' });
    try {
      await call('codice', { token });
      setMsg({ testo: 'Codice inviato sull\'email associata al tuo incarico. Controlla la posta (anche spam).' });
    } catch (e: any) { setMsg({ testo: e.message, errore: true }); }
    finally { setBusy(false); }
  };

  const apriFoglio = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true); setMsg({ testo: 'Verifica in corso…' });
    try {
      const s = await call('scambia', { token, proof });
      setCsrf(s.csrf); setProof('');
      mostra(await call('foglio'));
      setMsg({ testo: 'Controlla il foglio prima di firmare.' });
    } catch (err: any) { setMsg({ testo: err.message, errore: true }); }
    finally { setBusy(false); }
  };

  const firma = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    if (!firmaBase64) { setMsg({ testo: 'Traccia la firma nel riquadro prima di confermare.', errore: true }); return; }
    setBusy(true); setMsg({ testo: 'Firma e archiviazione in corso…' });
    try {
      await call('firma', { name, consent, firmaBase64 });
      mostra(await call('foglio'));
      setMsg({ testo: 'Firma acquisita: il PDF è pronto.' });
    } catch (err: any) { setMsg({ testo: err.message, errore: true }); }
    finally { setBusy(false); }
  };

  const scaricaPdf = () => { window.open('/api/firma-pubblica/pdf', '_blank'); };

  const stile = {
    input: { width: '100%', padding: '12px 14px', borderRadius: 10, border: '1px solid #cbd5e1', fontSize: '1rem', boxSizing: 'border-box' } as React.CSSProperties,
    btn: (bg: string): React.CSSProperties => ({ width: '100%', padding: '13px', borderRadius: 10, border: 'none', background: bg, color: '#fff', fontWeight: 800, fontSize: '0.95rem', cursor: 'pointer', minHeight: 48 }),
  };

  return (
    <main style={{ maxWidth: 620, margin: '0 auto', padding: '24px 16px', fontFamily: "'Segoe UI', system-ui, sans-serif", minHeight: '100vh', boxSizing: 'border-box' }}>
      <header style={{ marginBottom: 18 }}>
        <p style={{ margin: 0, fontSize: '0.72rem', fontWeight: 800, letterSpacing: 2, color: '#146e72' }}>ABBRACCIO CURE DOMICILIARI</p>
        <h1 style={{ margin: '6px 0 4px', fontSize: '1.45rem', color: '#0f172a' }}>Firma il foglio delle prestazioni</h1>
        <p style={{ margin: 0, fontSize: '0.85rem', color: '#64748b' }}>Un accesso dedicato al tuo foglio — non serve un account del gestionale.</p>
      </header>

      {msg.testo && (
        <p role="status" style={{ padding: '11px 14px', borderRadius: 10, fontSize: '0.88rem', fontWeight: 600, background: msg.errore ? '#fef2f2' : '#f0f9ff', color: msg.errore ? '#b91c1c' : '#075985', border: `1px solid ${msg.errore ? '#fecaca' : '#bae6fd'}` }}>
          {msg.testo}
        </p>
      )}

      {fase === 'verifica' && token && (
        <form onSubmit={apriFoglio} style={{ background: '#fff', border: '1px solid #d9e2ec', borderRadius: 14, padding: 20, display: 'grid', gap: 12 }}>
          <h2 style={{ margin: 0, fontSize: '1.05rem', color: '#0f172a' }}>Verifica il destinatario</h2>
          <p style={{ margin: 0, fontSize: '0.85rem', color: '#475569', lineHeight: 1.5 }}>
            Richiedi il codice sull'email associata al tuo incarico, poi inseriscilo qui.
          </p>
          <button type="button" onClick={inviaCodice} disabled={busy} style={{ ...stile.btn('#475569'), width: 'auto', justifySelf: 'start', padding: '11px 18px' }}>
            Invia codice di verifica
          </button>
          <label htmlFor="proof" style={{ fontSize: '0.82rem', fontWeight: 700, color: '#334155' }}>Codice di verifica</label>
          <input id="proof" inputMode="numeric" autoComplete="one-time-code" maxLength={12} required value={proof} onChange={e => setProof(e.target.value)} style={{ ...stile.input, letterSpacing: 4, fontWeight: 700 }} placeholder="000000" />
          <button type="submit" disabled={busy} style={stile.btn('#146e72')}>Apri il mio foglio</button>
        </form>
      )}

      {fase === 'verifica' && !token && !sheet && !msg.testo && (
        <p style={{ color: '#64748b' }}>Caricamento…</p>
      )}

      {fase === 'foglio' && sheet && (
        <section style={{ background: '#fff', border: '1px solid #d9e2ec', borderRadius: 14, padding: 20 }}>
          <h2 style={{ margin: '0 0 4px', fontSize: '1.1rem', color: '#0f172a' }}>{sheet.title}</h2>
          <p style={{ margin: 0, fontSize: '0.82rem', color: '#64748b' }}>Riferimento: {sheet.reference}</p>
          <p style={{ margin: 0, fontSize: '0.82rem', color: '#334155', fontWeight: 700 }}>Professionista: {sheet.professionalLabel}</p>
          {sheet.patientLabel && <p style={{ margin: 0, fontSize: '0.82rem', color: '#475569' }}>Assistito: {sheet.patientLabel}</p>}
          <p style={{ margin: '2px 0 0', fontSize: '0.82rem', color: '#475569' }}>Periodo: {sheet.periodLabel}</p>
          {expiresAt > 0 && <p style={{ margin: '2px 0 10px', fontSize: '0.75rem', color: '#b45309' }}>Link valido fino al {new Date(expiresAt).toLocaleString('it-IT')}</p>}

          <div style={{ border: '1px solid #e2e8f0', borderRadius: 10, overflow: 'hidden', margin: '10px 0 16px' }}>
            {sheet.rows.map((r, i) => (
              <div key={i} style={{ display: 'flex', gap: 12, padding: '9px 12px', fontSize: '0.85rem', background: i % 2 ? '#f8fafc' : '#fff', flexWrap: 'wrap' }}>
                <span style={{ fontWeight: 700, minWidth: 92 }}>{r.date}</span>
                <span>Entrata {r.start}</span>
                <span>Uscita {r.endDate && r.endDate !== r.date ? `${r.endDate} ` : ''}{r.end}</span>
              </div>
            ))}
          </div>

          {!signed ? (
            <form onSubmit={firma} style={{ display: 'grid', gap: 12 }}>
              <h2 style={{ margin: 0, fontSize: '1.05rem', color: '#0f172a' }}>Conferma e firma</h2>
              <label htmlFor="fname" style={{ fontSize: '0.82rem', fontWeight: 700, color: '#334155' }}>Nome e cognome del firmatario</label>
              <input id="fname" autoComplete="name" maxLength={100} required value={name} onChange={e => setName(e.target.value)} style={stile.input} />
              <FirmaCanvas
                key={firmaKey}
                label="Firma del professionista"
                sublabel="Traccia la firma con il dito o il mouse"
                onFirmaCompleta={setFirmaBase64}
                onCancella={() => { setFirmaBase64(''); setFirmaKey(k => k + 1); }}
              />
              <label style={{ display: 'flex', gap: 10, alignItems: 'flex-start', fontSize: '0.85rem', color: '#334155', lineHeight: 1.45 }}>
                <input type="checkbox" required checked={consent} onChange={e => setConsent(e.target.checked)} style={{ marginTop: 3, width: 18, height: 18 }} />
                Confermo che le date e gli orari riportati corrispondono alle prestazioni svolte e confermo la firma di questo foglio.
              </label>
              <button type="submit" disabled={busy} style={stile.btn('#146e72')}>Conferma firma e prepara PDF</button>
              <p style={{ margin: 0, fontSize: '0.75rem', color: '#64748b' }}>Per correggere gli orari prima di firmare, contatta l'ufficio.</p>
            </form>
          ) : (
            <div style={{ background: '#f0fdf4', border: '1px solid #bbf7d0', borderRadius: 12, padding: 16 }}>
              <h2 style={{ margin: '0 0 6px', fontSize: '1.05rem', color: '#15803d' }}>✅ Foglio firmato</h2>
              <p style={{ margin: '0 0 12px', fontSize: '0.85rem', color: '#166534' }}>Il documento è archiviato nella pratica. Puoi scaricarlo e stamparlo.</p>
              <button type="button" onClick={scaricaPdf} style={stile.btn('#15803d')}>Scarica PDF firmato</button>
              <p style={{ margin: '10px 0 0', fontSize: '0.75rem', color: '#64748b' }}>Questo accesso al download termina con la sessione o alla scadenza del link.</p>
            </div>
          )}
        </section>
      )}
    </main>
  );
}
