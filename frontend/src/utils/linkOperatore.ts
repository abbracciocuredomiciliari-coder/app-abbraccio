import api from '../api/api';

// ══════════════════════════════════════════════════════════════════════════
// Link diretto operatore (/accessi-diretti/<jwt>) — helper condivisi per
// ottenerlo/generarlo e condividerlo via WhatsApp o email.
// Usato da Piano di lavoro e Centro Prenotazioni.
// ══════════════════════════════════════════════════════════════════════════

export interface InfoLinkOperatore {
  url: string;
  operatore?: string | null;
  operatoreEmail?: string | null;
  operatoreTelefono?: string | null;
  paziente?: string | null;
}

/** Recupera il link diretto del piano; se non esiste lo genera. */
export async function ottieniLinkOperatore(workPlanId: string): Promise<InfoLinkOperatore> {
  const stato = await api.get(`/workplan/${workPlanId}/link-accessi`);
  if (stato.data?.url) return { ...stato.data, url: stato.data.url };
  const gen = await api.post(`/workplan/${workPlanId}/link-accessi`, {});
  return { ...stato.data, ...gen.data, url: gen.data?.url };
}

/** Normalizza un numero italiano/internazionale per wa.me (solo cifre + prefisso). */
export function normalizzaWhatsApp(phone?: string | null): string | null {
  if (!phone) return null;
  let d = phone.replace(/\D/g, '');
  if (d.startsWith('0039')) d = d.slice(2);
  if (d.startsWith('39')) return d.length >= 11 ? d : null;
  if (d.length >= 8 && d.length <= 11) return `39${d}`;
  return null;
}

/** Apre WhatsApp (wa.me) con messaggio + link pronto da inviare. */
export async function condividiWhatsAppLinkOperatore(workPlanId: string): Promise<string | null> {
  const info = await ottieniLinkOperatore(workPlanId);
  const numero = normalizzaWhatsApp(info.operatoreTelefono);
  if (!numero) return null;
  const testo = encodeURIComponent(
    `Buongiorno ${info.operatore || ''},\n\n` +
    `ecco il link personale per registrare gli accessi e compilare il diario del paziente ${info.paziente || ''}. ` +
    `Non serve nessuna registrazione: apri il link e registra entrata/uscita, firma e diario.\n\n${info.url}`
  );
  window.open(`https://wa.me/${numero}?text=${testo}`, '_blank');
  return numero;
}

/** Genera il link e lo invia via email all'operatore (endpoint backend). */
export async function inviaEmailLinkOperatore(workPlanId: string): Promise<{ inviata: boolean; email?: string | null }> {
  const res = await api.post(`/workplan/${workPlanId}/link-accessi`, { inviaEmail: true });
  return { inviata: !!res.data?.emailInviata, email: res.data?.operatoreEmail || null };
}
