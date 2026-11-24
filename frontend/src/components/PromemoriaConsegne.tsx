import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import api from '../api/api';

// ═══════════════════════════════════════════════════════════════════════════
// PROMEMORIA CONSEGNE — un solo alert a orario su tutto il gestionale.
// Se la consegna ha orarioPromemoria (es. riunione 15:00, persona da
// chiamare), all'ora indicata appare un avviso evidente in pagina.
// Niente notifiche del browser, niente banner "oggi da fare".
// Polling ogni 60s; nessun dato viene modificato, solo lettura.
// ═══════════════════════════════════════════════════════════════════════════

interface PromItem {
  id: string; source: string; titolo: string; tipo: string;
  quando?: string; orario?: string; paziente?: string; urgente?: boolean; link?: string;
}

function chiaveOggi() {
  const d = new Date();
  return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
}

export default function PromemoriaConsegne() {
  const navigate = useNavigate();
  const [alertOrario, setAlertOrario] = useState<PromItem[]>([]);
  const notificati = useRef<Set<string>>(new Set());

  const carica = useCallback(async () => {
    try {
      const { data } = await api.get('/hub-consegne/promemoria');
      const lista: PromItem[] = data.items || [];

      // Scala dal popup e dai "già notificati" le lavorazioni chiuse/gestite
      // altrove: l'alert di una consegna gestita non deve restare aperto.
      const ancoraAperte = new Set(lista.map(p => `${p.source}:${p.id}`));
      const chiaviOggi = new Set(lista.map(p => `${chiaveOggi()}:${p.source}:${p.id}`));
      setAlertOrario(v => v.filter(p => ancoraAperte.has(`${p.source}:${p.id}`)));
      notificati.current.forEach(k => { if (!chiaviOggi.has(k)) notificati.current.delete(k); });

      // Alert a orario: orario <= adesso e non ancora notificato oggi
      const adesso = new Date();
      const hhmm = `${String(adesso.getHours()).padStart(2, '0')}:${String(adesso.getMinutes()).padStart(2, '0')}`;
      const daAvvisare = lista.filter(p => {
        if (!p.orario || p.orario > hhmm) return false;
        const k = `${chiaveOggi()}:${p.source}:${p.id}`;
        if (notificati.current.has(k)) return false;
        notificati.current.add(k);
        return true;
      });
      if (daAvvisare.length) setAlertOrario(v => [...v, ...daAvvisare]);
    } catch { /* rete/auth: riprova al prossimo giro */ }
  }, []);

  useEffect(() => {
    carica();
    const t = setInterval(carica, 60_000);
    return () => clearInterval(t);
  }, [carica]);

  const chiudiAlert = (p: PromItem) => setAlertOrario(v => v.filter(x => `${x.source}:${x.id}` !== `${p.source}:${p.id}`));
  const apriAlert = (p: PromItem) => {
    chiudiAlert(p);
    navigate(p.link || '/consegne');
  };

  return (
    <>
      {/* Alert a orario — riunioni, persone da chiamare, appuntamenti */}
      {alertOrario.length > 0 && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(15,23,42,0.45)', zIndex: 9500, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
          <div style={{ background: '#fff', borderRadius: 16, padding: '22px 24px', maxWidth: 480, width: '100%', boxShadow: '0 20px 50px rgba(0,0,0,0.3)', border: '3px solid #f59e0b' }}>
            <h3 style={{ margin: '0 0 10px', fontSize: '1.15rem', color: '#92400e' }}>🔔 Promemoria — è ora!</h3>
            <div style={{ display: 'grid', gap: 8 }}>
              {alertOrario.map(p => (
                <div key={`${p.source}:${p.id}`} style={{ background: '#fffbeb', border: '1px solid #fde68a', borderRadius: 10, padding: '10px 12px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
                  <div>
                    <div style={{ fontWeight: 700, fontSize: '0.95rem', color: '#78350f' }}>{p.orario} — {p.titolo}</div>
                    {p.paziente && <div style={{ fontSize: '0.8rem', color: '#92400e' }}>{p.paziente}</div>}
                  </div>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <button onClick={() => apriAlert(p)} style={{ border: 'none', background: '#1d4ed8', color: '#fff', borderRadius: 8, padding: '8px 12px', fontWeight: 700, cursor: 'pointer', whiteSpace: 'nowrap' }}>Apri</button>
                    <button onClick={() => chiudiAlert(p)} style={{ border: 'none', background: '#f59e0b', color: '#fff', borderRadius: 8, padding: '8px 12px', fontWeight: 700, cursor: 'pointer', whiteSpace: 'nowrap' }}>Ok</button>
                  </div>
                </div>
              ))}
            </div>
            <button onClick={() => { setAlertOrario([]); navigate('/consegne'); }} style={{ marginTop: 12, width: '100%', padding: '10px', borderRadius: 10, border: 'none', background: '#1d4ed8', color: '#fff', fontWeight: 700, cursor: 'pointer' }}>
              Apri Consegne e attività
            </button>
          </div>
        </div>
      )}
    </>
  );
}
