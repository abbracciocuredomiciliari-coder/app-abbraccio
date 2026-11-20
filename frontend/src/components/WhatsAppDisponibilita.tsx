import { useState } from 'react';
import { MessageCircle, X, Send } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { DictationMicButton } from './DictationMicButton';

interface Props {
  phone?: string | null;
  nome: string;
  /** Riga extra nel messaggio, es. "per un incarico a Roma dal lunedì" */
  contesto?: string;
  /** true = bottone largo come i pulsanti principali; false = compatto da riga azioni */
  fullWidth?: boolean;
}

/** Normalizza un numero italiano/internazionale per wa.me (solo cifre + prefisso). */
export function numeroWhatsApp(phone: string): string | null {
  let d = phone.replace(/\D/g, '');
  if (!d) return null;
  if (d.startsWith('00')) d = d.slice(2);
  if (d.startsWith('39')) return d.length >= 11 ? d : null;
  // numero nazionale italiano (fisso o mobile): aggiungi prefisso 39
  if (d.length >= 8 && d.length <= 11) return `39${d}`;
  return d.length >= 10 ? d : null;
}

/**
 * Bottone "Chiedi disponibilità" → finestra con messaggio modificabile →
 * apre WhatsApp (wa.me) con il testo pronto. Il messaggio resta
 * modificabile anche dentro WhatsApp prima dell'invio.
 */
export default function WhatsAppDisponibilita({ phone, nome, contesto, fullWidth }: Props) {
  const { user } = useAuth();
  const numero = phone ? numeroWhatsApp(phone) : null;
  const primoNome = nome.trim().split(/\s+/)[0] || '';
  const mittente = user?.name ? `${user.name} di ` : '';
  const testoIniziale =
    `Buongiorno ${primoNome}, sono ${mittente}Abbraccio Cure Domiciliari. ` +
    `Ti contatto per verificare la tua disponibilità lavorativa${contesto ? ` ${contesto}` : ' per una possibile collaborazione'}. ` +
    `Puoi farmi sapere se sei disponibile? Grazie.`;

  const [aperto, setAperto] = useState(false);
  const [testo, setTesto] = useState(testoIniziale);

  if (!numero) return null;

  const apriWhatsApp = () => {
    window.open(`https://wa.me/${numero}?text=${encodeURIComponent(testo)}`, '_blank');
    setAperto(false);
  };

  return (
    <>
      <button
        type="button"
        onClick={() => { setTesto(testoIniziale); setAperto(true); }}
        title={`Chiedi disponibilità a ${nome} su WhatsApp (${phone})`}
        style={{
          display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: '6px',
          background: '#25d366', color: '#fff', border: 'none', borderRadius: '8px',
          padding: fullWidth ? '11px 14px' : '7px 12px',
          fontSize: fullWidth ? '0.9rem' : '0.8rem', fontWeight: 700,
          cursor: 'pointer', width: fullWidth ? '100%' : undefined, whiteSpace: 'nowrap',
        }}
      >
        <MessageCircle size={fullWidth ? 17 : 14} /> Disponibilità
      </button>

      {aperto && (
        <div onClick={() => setAperto(false)} style={{ position: 'fixed', inset: 0, background: 'rgba(15,23,42,0.5)', zIndex: 1200, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '16px' }}>
          <div onClick={e => e.stopPropagation()} style={{ background: '#fff', borderRadius: '14px', maxWidth: '440px', width: '100%', padding: '20px', boxShadow: '0 10px 40px rgba(0,0,0,0.25)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px' }}>
              <strong style={{ fontSize: '1rem', color: '#0f172a', display: 'flex', alignItems: 'center', gap: '8px' }}>
                <MessageCircle size={19} color="#25d366" /> Chiedi disponibilità
              </strong>
              <button type="button" onClick={() => setAperto(false)} style={{ background: '#f1f5f9', border: 'none', borderRadius: '8px', width: '32px', height: '32px', cursor: 'pointer', color: '#64748b' }}><X size={16} /></button>
            </div>
            <p style={{ fontSize: '0.82rem', color: '#64748b', margin: '0 0 10px' }}>
              A <strong>{nome}</strong> — {phone}. Modifica il messaggio, poi si apre WhatsApp pronto per l'invio.
            </p>
            <textarea
              value={testo}
              onChange={e => setTesto(e.target.value)}
              rows={6}
              style={{ width: '100%', boxSizing: 'border-box', border: '1px solid #cbd5e1', borderRadius: '10px', padding: '10px 12px', fontSize: '0.9rem', lineHeight: 1.5, fontFamily: 'inherit', resize: 'vertical' }}
            />
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginTop: '8px' }}>
              <DictationMicButton
                onTranscribed={t => setTesto(prev => prev ? `${prev.trimEnd()} ${t}` : t)}
              />
              <span style={{ fontSize: '0.72rem', color: '#94a3b8' }}>detta il messaggio a voce — il testo si aggiunge in coda</span>
            </div>
            <div style={{ display: 'flex', gap: '8px', marginTop: '12px' }}>
              <button type="button" onClick={() => setAperto(false)}
                style={{ padding: '11px 14px', border: '1px solid #cbd5e1', borderRadius: '10px', background: '#fff', color: '#475569', fontWeight: 700, cursor: 'pointer' }}>
                Annulla
              </button>
              <button type="button" onClick={apriWhatsApp}
                style={{ flex: 1, padding: '11px', border: 'none', borderRadius: '10px', background: '#25d366', color: '#fff', fontWeight: 800, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px' }}>
                <Send size={16} /> Apri WhatsApp
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
