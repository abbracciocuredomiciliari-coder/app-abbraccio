import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import api from '../api/api';
import { Search, MapPin, UserCheck, Calendar, AlertTriangle, X, MessageCircle } from 'lucide-react';
import WhatsAppDisponibilita from '../components/WhatsAppDisponibilita';
import WhatsAppDisponibilitaMultipla from '../components/WhatsAppDisponibilitaMultipla';

// ═══════════════════════════════════════════════════════════════════════════
// TROVA OPERATORI PER ZONA — motore di ricerca unificato per tutte le aree.
// Accessibile dal menu e dalla pratica (parametri URL precompilati).
// Regola chiave: una PROPOSTA non è un incarico — crea un'attività di verifica.
// ═══════════════════════════════════════════════════════════════════════════

interface Operatore {
  _id: string;
  nome: string;
  qualifica: string;
  ruolo: string;
  email: string;
  phone: string;
  areeAbilitate: string[];
  areaIntermediazione: boolean;
  zona: string;
  raggioAzioneKm: number;
  coordinateMancanti: boolean;
  distanzaKm: number | null;
  disponibilita: string | null;
  disponibilitaStato?: 'compatibile' | 'non_compatibile' | 'non_verificata';
  tipoLavoro: string | null;
  residenzaPressoFamiglia: boolean;
  professionista: boolean;
}

const DISPONIBILITA_STATO: Record<string, { testo: string; bg: string; color: string }> = {
  compatibile: { testo: 'fascia dichiarata compatibile — da confermare', bg: '#dcfce7', color: '#166534' },
  non_compatibile: { testo: 'fascia dichiarata NON compatibile', bg: '#fee2e2', color: '#b91c1c' },
  non_verificata: { testo: 'disponibilità non verificata', bg: '#fef3c7', color: '#92400e' },
};

const QUALIFICHE = [
  '', 'infermieristico', 'oss', 'osa', 'riabilitativo', 'medico', 'sociale',
  'assistente-familiare', 'badante', 'colf', 'coordinamento', 'privato',
];

const QUALIFICA_LABEL: Record<string, string> = {
  infermieristico: 'Infermiere', oss: 'OSS', osa: 'OSA', riabilitativo: 'Riabilitativo',
  medico: 'Medico', sociale: 'Sociale', 'assistente-familiare': 'Assistente familiare',
  badante: 'Badante', colf: 'Colf', coordinamento: 'Coordinamento', privato: 'Privato',
  direzione: 'Direzione',
};

export default function TrovaOperatori() {
  const [searchParams] = useSearchParams();
  const contesto = {
    praticaTipo: searchParams.get('praticaTipo') || '',
    praticaId: searchParams.get('praticaId') || '',
    praticaLabel: searchParams.get('praticaLabel') || '',
  };

  const [qualifica, setQualifica] = useState(searchParams.get('qualifica') || '');
  const [area, setArea] = useState(searchParams.get('area') || '');
  const [zona, setZona] = useState(searchParams.get('zona') || '');
  const [disponibilita, setDisponibilita] = useState('');
  const [tipoLavoro, setTipoLavoro] = useState('');
  const [q, setQ] = useState('');
  const [lat, setLat] = useState(searchParams.get('lat') || '');
  const [lng, setLng] = useState(searchParams.get('lng') || '');
  const [raggioKm, setRaggioKm] = useState('15');
  const [dataRichiesta, setDataRichiesta] = useState('');
  const [oraInizio, setOraInizio] = useState('');
  const [oraFine, setOraFine] = useState('');
  const [senzaPosizione, setSenzaPosizione] = useState<{ totale: number; operatori: any[] } | null>(null);
  const [posizioniOpen, setPosizioniOpen] = useState(false);

  const [risultati, setRisultati] = useState<Operatore[]>([]);
  const [senzaZonaEsclusi, setSenzaZonaEsclusi] = useState(0);
  const [loading, setLoading] = useState(false);
  const [cercato, setCercato] = useState(false);

  const [modalProposta, setModalProposta] = useState<Operatore | null>(null);
  const [modalColloquio, setModalColloquio] = useState<Operatore | null>(null);
  const [notaProposta, setNotaProposta] = useState('');
  const [dataColloquio, setDataColloquio] = useState('');
  const [modalitaColloquio, setModalitaColloquio] = useState('');
  const [salvando, setSalvando] = useState(false);

  // Selezione multipla → invio WhatsApp disponibilità a più operatori
  const [selezionati, setSelezionati] = useState<Set<string>>(new Set());
  const [multiWhatsApp, setMultiWhatsApp] = useState(false);
  const toggleSelezionato = (id: string) =>
    setSelezionati(prev => { const s = new Set(prev); s.has(id) ? s.delete(id) : s.add(id); return s; });

  const cerca = async () => {
    setLoading(true);
    setCercato(true);
    try {
      const params: any = {};
      if (qualifica) params.qualifica = qualifica;
      if (area) params.area = area;
      if (zona) params.zona = zona;
      if (disponibilita) params.disponibilita = disponibilita;
      if (tipoLavoro) params.tipoLavoro = tipoLavoro;
      if (q) params.q = q;
      if (lat && lng) { params.lat = lat; params.lng = lng; params.raggioKm = raggioKm; }
      if (dataRichiesta && oraInizio && oraFine) { params.data = dataRichiesta; params.oraInizio = oraInizio; params.oraFine = oraFine; }
      const res = await api.get('/ricerca-operatori', { params });
      setRisultati(res.data.risultati || []);
      setSenzaZonaEsclusi(res.data.senzaZonaEsclusi || 0);
    } catch {
      setRisultati([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    cerca(); /* ricerca iniziale con eventuali parametri URL */
    api.get('/ricerca-operatori/senza-posizione').then(r => setSenzaPosizione(r.data)).catch(() => {});
  }, []);

  const registraProposta = async () => {
    if (!modalProposta || !notaProposta.trim()) return;
    setSalvando(true);
    try {
      await api.post('/ricerca-operatori/proposta', {
        staffId: modalProposta._id,
        ...contesto,
        area: area || undefined,
        note: notaProposta,
      });
      alert(`Proposta per ${modalProposta.nome} registrata: è stata creata un'attività di verifica. Nessun incarico inviato.`);
      setModalProposta(null);
      setNotaProposta('');
    } catch (err: any) {
      alert(err?.response?.data?.message || 'Errore nella registrazione della proposta');
    } finally {
      setSalvando(false);
    }
  };

  const registraColloquio = async () => {
    if (!modalColloquio || !dataColloquio) return;
    setSalvando(true);
    try {
      await api.post('/ricerca-operatori/colloquio', {
        staffId: modalColloquio._id,
        dataOra: dataColloquio,
        modalita: modalitaColloquio,
        ...contesto,
        area: area || undefined,
      });
      alert(`Colloquio con ${modalColloquio.nome} registrato in attività. Nessun invito inviato.`);
      setModalColloquio(null);
      setDataColloquio('');
      setModalitaColloquio('');
    } catch (err: any) {
      alert(err?.response?.data?.message || 'Errore nella registrazione del colloquio');
    } finally {
      setSalvando(false);
    }
  };

  const inputStyle: React.CSSProperties = { padding: '8px 10px', border: '1px solid #cbd5e1', borderRadius: '6px', fontSize: '0.88rem' };
  const labelStyle: React.CSSProperties = { fontSize: '0.75rem', fontWeight: 700, color: '#475569', textTransform: 'uppercase', letterSpacing: '0.04em' };

  return (
    <div style={{ maxWidth: '1100px', margin: '0 auto', padding: '16px' }}>
      <h2 style={{ margin: '0 0 4px', color: 'var(--brand-700)' }}>Trova operatori per zona</h2>
      <p style={{ margin: '0 0 16px', color: '#64748b', fontSize: '0.9rem' }}>
        Un'unica ricerca per assistenza privata, intermediazione e convenzione SIAT.
      </p>

      {contesto.praticaLabel && (
        <div style={{ background: 'var(--brand-50)', border: '1px solid var(--brand-200)', borderRadius: '8px', padding: '10px 14px', marginBottom: '14px', fontSize: '0.88rem', color: 'var(--brand-700)' }}>
          Contesto pratica: <strong>{contesto.praticaLabel}</strong>. Le proposte e i colloqui registrati saranno collegati a questa pratica.
        </div>
      )}

      {/* Filtri */}
      <div style={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: '10px', padding: '14px', marginBottom: '16px' }}>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: '10px' }}>
          <label style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
            <span style={labelStyle}>Qualifica</span>
            <select value={qualifica} onChange={e => setQualifica(e.target.value)} style={inputStyle}>
              <option value="">Tutte le qualifiche</option>
              {QUALIFICHE.filter(Boolean).map(qf => <option key={qf} value={qf}>{QUALIFICA_LABEL[qf] || qf}</option>)}
            </select>
          </label>
          <label style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
            <span style={labelStyle}>Area operativa</span>
            <select value={area} onChange={e => setArea(e.target.value)} style={inputStyle}>
              <option value="">Tutte le aree</option>
              <option value="privato">Gestione Privata</option>
              <option value="convenzione">Convenzione SIAT</option>
              <option value="intermediazione">Intermediazioni</option>
            </select>
          </label>
          <label style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
            <span style={labelStyle}>Zona / città</span>
            <input value={zona} onChange={e => setZona(e.target.value)} placeholder="Es. Tuscolana, Appia…" style={inputStyle} />
          </label>
          <label style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
            <span style={labelStyle}>Disponibilità</span>
            <select value={disponibilita} onChange={e => setDisponibilita(e.target.value)} style={inputStyle}>
              <option value="">Tutte</option>
              <option value="diurno">Diurno</option>
              <option value="notturno">Notturno</option>
              <option value="h24">H24</option>
            </select>
          </label>
          <label style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
            <span style={labelStyle}>Tipo lavoro</span>
            <select value={tipoLavoro} onChange={e => setTipoLavoro(e.target.value)} style={inputStyle}>
              <option value="">Tutti</option>
              <option value="ore">A ore</option>
              <option value="convivenza">Convivenza</option>
            </select>
          </label>
          <label style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
            <span style={labelStyle}>Nome / email</span>
            <input value={q} onChange={e => setQ(e.target.value)} placeholder="Cerca per nome…" style={inputStyle} />
          </label>
          <label style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
            <span style={labelStyle}>Data richiesta</span>
            <input type="date" value={dataRichiesta} onChange={e => setDataRichiesta(e.target.value)} style={inputStyle} />
          </label>
          <label style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
            <span style={labelStyle}>Dalle</span>
            <input type="time" value={oraInizio} onChange={e => setOraInizio(e.target.value)} style={inputStyle} />
          </label>
          <label style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
            <span style={labelStyle}>Alle</span>
            <input type="time" value={oraFine} onChange={e => setOraFine(e.target.value)} style={inputStyle} />
          </label>
        </div>
        {(dataRichiesta || oraInizio || oraFine) && (
          <p style={{ margin: '8px 0 0', fontSize: '0.78rem', color: '#92400e' }}>
            La verifica orario confronta la fascia con la disponibilità <em>dichiarata</em> dall'operatore — non è una conferma di disponibilità effettiva sulla data.
          </p>
        )}
        <details style={{ marginTop: '10px' }}>
          <summary style={{ cursor: 'pointer', fontSize: '0.82rem', color: '#475569', fontWeight: 600 }}>Ricerca geografica (coordinate + raggio)</summary>
          <div style={{ display: 'flex', gap: '10px', marginTop: '8px', flexWrap: 'wrap' }}>
            <input value={lat} onChange={e => setLat(e.target.value)} placeholder="Latitudine" style={{ ...inputStyle, width: '110px' }} />
            <input value={lng} onChange={e => setLng(e.target.value)} placeholder="Longitudine" style={{ ...inputStyle, width: '110px' }} />
            <input value={raggioKm} onChange={e => setRaggioKm(e.target.value)} placeholder="Raggio km" type="number" style={{ ...inputStyle, width: '90px' }} />
            <span style={{ fontSize: '0.78rem', color: '#94a3b8', alignSelf: 'center' }}>
              Con coordinate attive, gli operatori senza zona impostata vengono esclusi e conteggiati.
            </span>
          </div>
        </details>
        <div style={{ marginTop: '12px', display: 'flex', gap: '8px' }}>
          <button onClick={cerca} disabled={loading}
            style={{ background: 'var(--brand-700)', color: '#fff', border: 'none', borderRadius: '6px', padding: '9px 20px', fontWeight: 700, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '6px' }}>
            <Search size={15} /> {loading ? 'Ricerca…' : 'Cerca operatori'}
          </button>
        </div>
      </div>

      {senzaZonaEsclusi > 0 && (
        <div style={{ background: '#fffbeb', border: '1px solid #fde68a', borderRadius: '8px', padding: '8px 14px', marginBottom: '12px', fontSize: '0.82rem', color: '#92400e', display: 'flex', gap: '6px', alignItems: 'center' }}>
          <AlertTriangle size={14} /> {senzaZonaEsclusi} operatori senza zona impostata esclusi dalla ricerca geografica — restano trovabili con la ricerca non geografica.
        </div>
      )}

      {/* Posizioni da completare */}
      {senzaPosizione && senzaPosizione.totale > 0 && (
        <div style={{ background: 'white', border: '1px solid #fde68a', borderLeft: '4px solid #d97706', borderRadius: '8px', marginBottom: '14px' }}>
          <div onClick={() => setPosizioniOpen(v => !v)} style={{ padding: '10px 14px', cursor: 'pointer', display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.86rem' }}>
            <span style={{ color: '#92400e', fontWeight: 700 }}>
              <AlertTriangle size={14} style={{ verticalAlign: '-2px' }} /> {senzaPosizione.totale} operatori senza posizione di partenza — ricercabili solo per nome/qualifica
            </span>
            <span style={{ color: '#94a3b8' }}>{posizioniOpen ? '▲' : '▼'}</span>
          </div>
          {posizioniOpen && (
            <div style={{ borderTop: '1px solid #fef3c7', padding: '10px 14px', maxHeight: '260px', overflowY: 'auto' }}>
              <p style={{ fontSize: '0.8rem', color: '#64748b', margin: '0 0 8px' }}>
                Completa domicilio di partenza e coordinate in <a href="/staff" style={{ color: 'var(--brand-700)', fontWeight: 700 }}>Personale</a> per renderli visibili nella ricerca geografica.
              </p>
              {senzaPosizione.operatori.map((o: any) => (
                <div key={o._id} style={{ display: 'flex', gap: '10px', alignItems: 'center', padding: '5px 0', fontSize: '0.82rem', borderTop: '1px solid #f8fafc', flexWrap: 'wrap' }}>
                  <strong>{o.nome}</strong>
                  <span style={{ color: '#64748b' }}>{QUALIFICA_LABEL[o.qualifica] || o.qualifica}</span>
                  {o.zonaDichiarata && <span style={{ color: '#64748b' }}>· {o.zonaDichiarata}</span>}
                  <a href="/staff" style={{ marginLeft: 'auto', color: 'var(--brand-700)', fontSize: '0.78rem', fontWeight: 700 }}>completa in Personale →</a>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Risultati */}
      {cercato && !loading && (
        <p style={{ fontSize: '0.85rem', color: '#64748b', margin: '0 0 10px' }}>
          {risultati.length} operator{risultati.length === 1 ? 'e trovato' : 'i trovati'}
        </p>
      )}

      <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
        {risultati.map(op => (
          <div key={op._id} style={{ background: '#fff', border: `1px solid ${selezionati.has(op._id) ? '#25d366' : '#e2e8f0'}`, borderRadius: '10px', padding: '12px 16px', display: 'flex', gap: '14px', alignItems: 'flex-start', flexWrap: 'wrap' }}>
            <label
              title="Seleziona per l'invio WhatsApp multiplo"
              onClick={e => e.stopPropagation()}
              style={{ paddingTop: '4px', cursor: 'pointer', flexShrink: 0 }}
            >
              <input
                type="checkbox"
                checked={selezionati.has(op._id)}
                onChange={() => toggleSelezionato(op._id)}
                style={{ width: '18px', height: '18px', accentColor: '#25d366', cursor: 'pointer' }}
              />
            </label>
            <div style={{ flex: 1, minWidth: '220px' }}>
              <div style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' }}>
                <strong style={{ fontSize: '0.95rem' }}>{op.nome}</strong>
                <span style={{ background: '#e0f2fe', color: '#0369a1', borderRadius: '10px', padding: '1px 8px', fontSize: '0.74rem', fontWeight: 700 }}>
                  {QUALIFICA_LABEL[op.qualifica] || op.qualifica}
                </span>
                {op.professionista && <span style={{ background: '#f5f3ff', color: '#6d28d9', borderRadius: '10px', padding: '1px 8px', fontSize: '0.74rem', fontWeight: 700 }}>P.IVA</span>}
                {op.coordinateMancanti && (
                  <span style={{ background: '#fee2e2', color: '#b91c1c', borderRadius: '10px', padding: '1px 8px', fontSize: '0.74rem', fontWeight: 700 }}>
                    ⚠ posizione mancante
                  </span>
                )}
                {op.disponibilitaStato && dataRichiesta && oraInizio && oraFine && (
                  <span style={{ background: DISPONIBILITA_STATO[op.disponibilitaStato].bg, color: DISPONIBILITA_STATO[op.disponibilitaStato].color, borderRadius: '10px', padding: '1px 8px', fontSize: '0.74rem', fontWeight: 700 }}>
                    {DISPONIBILITA_STATO[op.disponibilitaStato].testo}
                  </span>
                )}
              </div>
              <div style={{ fontSize: '0.82rem', color: '#475569', marginTop: '4px' }}>
                {op.ruolo} · aree: {op.areeAbilitate.join(', ')}{op.areaIntermediazione ? ' + intermediazioni' : ''}
              </div>
              <div style={{ fontSize: '0.8rem', color: '#64748b', marginTop: '2px', display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
                {op.zona && <span><MapPin size={11} style={{ verticalAlign: '-1px' }} /> {op.zona}</span>}
                {op.distanzaKm !== null && <span><strong>{op.distanzaKm} km</strong> (raggio {op.raggioAzioneKm} km)</span>}
                {op.coordinateMancanti && <span style={{ color: '#b45309' }}>distanza non calcolabile</span>}
                {op.disponibilita && <span>disp: {op.disponibilita}</span>}
                {op.tipoLavoro && <span>{op.tipoLavoro === 'convivenza' ? 'convivenza' : 'a ore'}</span>}
                {op.residenzaPressoFamiglia && <span>residente possibile</span>}
              </div>
            </div>
            <div style={{ display: 'flex', gap: '6px', flexShrink: 0, flexWrap: 'wrap' }}>
              <button onClick={() => setModalProposta(op)}
                style={{ background: '#059669', color: '#fff', border: 'none', borderRadius: '6px', padding: '7px 12px', fontSize: '0.8rem', fontWeight: 700, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '4px' }}>
                <UserCheck size={13} /> Proposta
              </button>
              <button onClick={() => setModalColloquio(op)}
                style={{ background: '#f1f5f9', color: '#334155', border: '1px solid #cbd5e1', borderRadius: '6px', padding: '7px 12px', fontSize: '0.8rem', fontWeight: 700, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '4px' }}>
                <Calendar size={13} /> Colloquio
              </button>
              <WhatsAppDisponibilita phone={op.phone} nome={op.nome} />
            </div>
          </div>
        ))}
      </div>

      {/* Barra selezione multipla → WhatsApp */}
      {selezionati.size > 0 && (
        <div style={{ position: 'fixed', bottom: '16px', left: '50%', transform: 'translateX(-50%)', zIndex: 900, background: '#0f172a', color: '#fff', borderRadius: '12px', padding: '10px 16px', display: 'flex', alignItems: 'center', gap: '12px', boxShadow: '0 8px 30px rgba(0,0,0,0.35)', flexWrap: 'wrap', justifyContent: 'center' }}>
          <span style={{ fontSize: '0.88rem', fontWeight: 700 }}>{selezionati.size} professionist{selezionati.size === 1 ? 'a selezionata' : 'i selezionati'}</span>
          <button
            type="button"
            onClick={() => setMultiWhatsApp(true)}
            style={{ background: '#25d366', color: '#fff', border: 'none', borderRadius: '8px', padding: '9px 14px', fontSize: '0.85rem', fontWeight: 800, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '6px' }}
          >
            <MessageCircle size={16} /> Chiedi disponibilità a tutti
          </button>
          <button type="button" onClick={() => setSelezionati(new Set())}
            style={{ background: 'transparent', color: '#94a3b8', border: 'none', cursor: 'pointer', fontSize: '0.82rem', textDecoration: 'underline' }}>
            Deseleziona
          </button>
        </div>
      )}

      {multiWhatsApp && (
        <WhatsAppDisponibilitaMultipla
          destinatari={risultati.filter(op => selezionati.has(op._id)).map(op => ({ id: op._id, nome: op.nome, phone: op.phone }))}
          contesto={contesto.praticaLabel ? `per la pratica ${contesto.praticaLabel}` : undefined}
          onClose={() => { setMultiWhatsApp(false); setSelezionati(new Set()); }}
        />
      )}

      {/* Modal proposta */}
      {modalProposta && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000, padding: '16px' }} onClick={() => setModalProposta(null)}>
          <div style={{ background: '#fff', borderRadius: '12px', padding: '22px', maxWidth: '480px', width: '100%' }} onClick={e => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '12px' }}>
              <div>
                <h3 style={{ margin: 0, fontSize: '1rem' }}>Proposta operatore</h3>
                <p style={{ margin: '4px 0 0', fontSize: '0.85rem', color: '#64748b' }}>{modalProposta.nome} · {QUALIFICA_LABEL[modalProposta.qualifica] || modalProposta.qualifica}</p>
              </div>
              <button onClick={() => setModalProposta(null)} style={{ background: 'none', border: 'none', cursor: 'pointer' }}><X size={18} /></button>
            </div>
            <div style={{ background: '#fffbeb', border: '1px solid #fde68a', borderRadius: '8px', padding: '8px 12px', fontSize: '0.8rem', color: '#92400e', marginBottom: '12px' }}>
              Una proposta non è un incarico accettato. Verrà creata un'attività di verifica{contesto.praticaLabel ? ` collegata a ${contesto.praticaLabel}` : ''}. Nessuna notifica all'operatore.
            </div>
            <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 600, marginBottom: '6px' }}>
              Nota e verifiche da eseguire *
              <textarea value={notaProposta} onChange={e => setNotaProposta(e.target.value)} rows={3} required
                placeholder="Es. verificare disponibilità serali e documenti…"
                style={{ width: '100%', marginTop: '6px', padding: '8px', border: '1px solid #cbd5e1', borderRadius: '6px', fontSize: '0.88rem', boxSizing: 'border-box', resize: 'vertical' }} />
            </label>
            <button onClick={registraProposta} disabled={salvando || !notaProposta.trim()}
              style={{ width: '100%', marginTop: '10px', background: '#059669', color: '#fff', border: 'none', borderRadius: '6px', padding: '10px', fontWeight: 700, cursor: 'pointer' }}>
              {salvando ? 'Registrazione…' : 'Registra proposta'}
            </button>
          </div>
        </div>
      )}

      {/* Modal colloquio */}
      {modalColloquio && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000, padding: '16px' }} onClick={() => setModalColloquio(null)}>
          <div style={{ background: '#fff', borderRadius: '12px', padding: '22px', maxWidth: '480px', width: '100%' }} onClick={e => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '12px' }}>
              <div>
                <h3 style={{ margin: 0, fontSize: '1rem' }}>Colloquio</h3>
                <p style={{ margin: '4px 0 0', fontSize: '0.85rem', color: '#64748b' }}>{modalColloquio.nome}</p>
              </div>
              <button onClick={() => setModalColloquio(null)} style={{ background: 'none', border: 'none', cursor: 'pointer' }}><X size={18} /></button>
            </div>
            <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 600, marginBottom: '10px' }}>
              Data e ora *
              <input type="datetime-local" value={dataColloquio} onChange={e => setDataColloquio(e.target.value)} required
                style={{ width: '100%', marginTop: '6px', padding: '8px', border: '1px solid #cbd5e1', borderRadius: '6px', fontSize: '0.88rem', boxSizing: 'border-box' }} />
            </label>
            <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 600 }}>
              Modalità / nota
              <input value={modalitaColloquio} onChange={e => setModalitaColloquio(e.target.value)} placeholder="Es. telefonico, da confermare"
                style={{ width: '100%', marginTop: '6px', padding: '8px', border: '1px solid #cbd5e1', borderRadius: '6px', fontSize: '0.88rem', boxSizing: 'border-box' }} />
            </label>
            <button onClick={registraColloquio} disabled={salvando || !dataColloquio}
              style={{ width: '100%', marginTop: '14px', background: 'var(--brand-700)', color: '#fff', border: 'none', borderRadius: '6px', padding: '10px', fontWeight: 700, cursor: 'pointer' }}>
              {salvando ? 'Registrazione…' : 'Aggiungi ad attività (nessun invito)'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
