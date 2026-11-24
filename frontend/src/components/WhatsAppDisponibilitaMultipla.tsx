import { useMemo, useState } from 'react';
import { MessageCircle, X, Send, CheckCircle, PhoneOff } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { numeroWhatsApp } from './WhatsAppDisponibilita';

export interface DestinatarioWhatsApp {
  id: string;
  nome: string;
  phone?: string | null;
}

interface Props {
  destinatari: DestinatarioWhatsApp[];
  /** Riga extra nel messaggio, es. "per un incarico a Roma" */
  contesto?: string;
  onClose: () => void;
}

/**
 * Invio multiplo "Chiedi disponibilità" via WhatsApp.
 * WhatsApp non permette invii di massa da link: qui si manda UN messaggio
 * personalizzato alla volta (coda guidata — un click per operatore), così
 * ognuno riceve il saluto col proprio nome e resta traccia di chi è stato
 * contattato.
 */
export default function WhatsAppDisponibilitaMultipla({ destinatari, contesto, onClose }: Props) {
  const { user } = useAuth();
  const mittente = user?.name ? `${user.name} di ` : '';
  const [testo, setTesto] = useState(
    `Buongiorno {nome}, sono ${mittente}Abbraccio Cure Domiciliari. ` +
    `Ti contatto per verificare la tua disponibilità lavorativa${contesto ? ` ${contesto}` : ' per una possibile collaborazione'}. ` +
    `Puoi farmi sapere se sei disponibile? Grazie.`
  );
  const [inviati, setInviati] = useState<Set<string>>(new Set());

  const { raggiungibili, senzaNumero } = useMemo(() => {
    const r: DestinatarioWhatsApp[] = [];
    const s: DestinatarioWhatsApp[] = [];
    for (const d of destinatari) (numeroWhatsApp(d.phone || '') ? r : s).push(d);
    return { raggiungibili: r, senzaNumero: s };
  }, [destinatari]);

  const prossimo = raggiungibili.find(d => !inviati.has(d.id)) || null;
  const personalizza = (d: DestinatarioWhatsApp) =>
    testo.split('{nome}').join(d.nome.trim().split(/\s+/)[0] || d.nome);

  const apri = (d: DestinatarioWhatsApp) => {
    const num = numeroWhatsApp(d.phone || '');
    if (!num) return;
    window.open(`https://wa.me/${num}?text=${encodeURIComponent(personalizza(d))}`, '_blank');
    setInviati(prev => new Set(prev).add(d.id));
  };

  return (
    <div onClick={onClose} style={{ position: 'fixed', inset: 0, background: 'rgba(15,23,42,0.55)', zIndex: 1200, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '16px' }}>
      <div onClick={e => e.stopPropagation()} style={{ background: '#fff', borderRadius: '14px', maxWidth: '560px', width: '100%', maxHeight: '90vh', display: 'flex', flexDirection: 'column', padding: '20px', boxShadow: '0 10px 40px rgba(0,0,0,0.25)' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px' }}>
          <strong style={{ fontSize: '1.02rem', color: '#0f172a', display: 'flex', alignItems: 'center', gap: '8px' }}>
            <MessageCircle size={20} color="#25d366" /> Disponibilità a {raggiungibili.length} professionisti
          </strong>
          <button type="button" onClick={onClose} style={{ background: '#f1f5f9', border: 'none', borderRadius: '8px', width: '32px', height: '32px', cursor: 'pointer', color: '#64748b' }}><X size={16} /></button>
        </div>

        <p style={{ fontSize: '0.8rem', color: '#64748b', margin: '0 0 8px' }}>
          WhatsApp non invia a gruppi da link: si apre una chat alla volta con il messaggio già personalizzato
          (<code>{'{nome}'}</code> = nome di chi riceve). Un click per persona, in ordine.
        </p>

        <textarea
          value={testo}
          onChange={e => setTesto(e.target.value)}
          rows={5}
          style={{ width: '100%', boxSizing: 'border-box', border: '1px solid #cbd5e1', borderRadius: '10px', padding: '10px 12px', fontSize: '0.88rem', lineHeight: 1.5, fontFamily: 'inherit', resize: 'vertical' }}
        />

        {/* Lista destinatari */}
        <div style={{ flex: 1, overflowY: 'auto', marginTop: '10px', display: 'flex', flexDirection: 'column', gap: '5px', minHeight: '80px' }}>
          {raggiungibili.map(d => {
            const fatto = inviati.has(d.id);
            const isNext = prossimo?.id === d.id;
            return (
              <div key={d.id} style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '7px 10px', borderRadius: '8px', border: `1px solid ${isNext ? '#25d366' : '#e2e8f0'}`, background: fatto ? '#f0fdf4' : isNext ? '#f0fdf4' : '#f8fafc' }}>
                {fatto
                  ? <CheckCircle size={16} color="#16a34a" style={{ flexShrink: 0 }} />
                  : <span style={{ width: 16, height: 16, borderRadius: '50%', border: `2px solid ${isNext ? '#25d366' : '#cbd5e1'}`, flexShrink: 0, boxSizing: 'border-box' }} />}
                <span style={{ flex: 1, fontSize: '0.87rem', color: '#0f172a', fontWeight: isNext ? 700 : 500, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {d.nome}
                </span>
                <span style={{ fontSize: '0.75rem', color: '#94a3b8' }}>{d.phone}</span>
                <button
                  type="button"
                  onClick={() => apri(d)}
                  style={{ background: fatto ? '#dcfce7' : '#25d366', color: fatto ? '#166534' : '#fff', border: 'none', borderRadius: '6px', padding: '5px 10px', fontSize: '0.75rem', fontWeight: 700, cursor: 'pointer', whiteSpace: 'nowrap' }}
                >
                  {fatto ? 'Riapri' : 'Apri'}
                </button>
              </div>
            );
          })}
          {senzaNumero.map(d => (
            <div key={d.id} style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '7px 10px', borderRadius: '8px', border: '1px dashed #e2e8f0', background: '#fafafa', opacity: 0.7 }}>
              <PhoneOff size={14} color="#94a3b8" style={{ flexShrink: 0 }} />
              <span style={{ flex: 1, fontSize: '0.85rem', color: '#64748b' }}>{d.nome}</span>
              <span style={{ fontSize: '0.72rem', color: '#b45309' }}>n. telefono mancante</span>
            </div>
          ))}
        </div>

        {/* Pulsante coda */}
        <div style={{ display: 'flex', gap: '8px', marginTop: '12px', alignItems: 'center' }}>
          <span style={{ fontSize: '0.8rem', color: '#64748b', fontWeight: 700, minWidth: '70px' }}>
            {inviati.size}/{raggiungibili.length} inviati
          </span>
          {prossimo ? (
            <button
              type="button"
              onClick={() => apri(prossimo)}
              style={{ flex: 1, padding: '11px', border: 'none', borderRadius: '10px', background: '#25d366', color: '#fff', fontWeight: 800, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px', fontSize: '0.9rem' }}
            >
              <Send size={16} /> Apri WhatsApp → {prossimo.nome.trim().split(/\s+/)[0]}
            </button>
          ) : (
            <div style={{ flex: 1, padding: '11px', borderRadius: '10px', background: '#f0fdf4', color: '#166534', fontWeight: 800, textAlign: 'center', fontSize: '0.9rem', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px' }}>
              <CheckCircle size={17} /> Tutti contattati — chiudi pure
            </div>
          )}
          <button type="button" onClick={onClose}
            style={{ padding: '11px 14px', border: '1px solid #cbd5e1', borderRadius: '10px', background: '#fff', color: '#475569', fontWeight: 700, cursor: 'pointer' }}>
            Chiudi
          </button>
        </div>
      </div>
    </div>
  );
}
