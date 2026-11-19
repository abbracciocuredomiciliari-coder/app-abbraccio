import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import WorkPlan from '../models/WorkPlan';

const jwtSecret = process.env.JWT_SECRET as string;
const FRONTEND_URL = process.env.FRONTEND_URL || 'https://app.abbracciocuredomiciliari.it';

/**
 * Genera (o rigenera) il link diretto per la registrazione accessi/diaria.
 * Il token e' un JWT scoped al piano: chi lo possiede puo' operare SOLO su quel
 * piano (entrata/uscita, diario, allegati, consensi del paziente collegato).
 * Rigenerare o revocare invalida tutti i link precedenti (confronto jti).
 */
export async function generaLinkAccessi(workPlanId: string) {
  const wp = await WorkPlan.findById(workPlanId)
    .populate('staff', 'firstName lastName email role')
    .populate('patient', 'firstName lastName');
  if (!wp) throw new Error('Piano di lavoro non trovato');

  const staff = wp.staff as any;
  const jti = crypto.randomBytes(16).toString('hex');
  const token = jwt.sign(
    {
      accessoLink: String(wp._id),
      linkJti: jti,
      userId: `link:${staff?._id || 'sconosciuto'}`,
      linkStaffId: staff?._id ? String(staff._id) : undefined,
      email: staff?.email,
      name: staff ? `${staff.firstName} ${staff.lastName}`.trim() : 'Operatore',
      role: 'operatore',
    },
    jwtSecret,
    { expiresIn: '180d' }
  );

  wp.linkAccessiJti = jti;
  wp.linkAccessiUrl = token;
  wp.linkAccessiCreatoIl = new Date();
  await wp.save();

  return { url: `${FRONTEND_URL}/accessi-diretti/${token}`, wp, staff };
}

export function urlLinkAccessi(wp: { linkAccessiUrl?: string }): string | null {
  return wp.linkAccessiUrl ? `${FRONTEND_URL}/accessi-diretti/${wp.linkAccessiUrl}` : null;
}

/** Ritorna un messaggio di errore se il link non copre questo piano (o e' revocato), altrimenti null. */
export async function verificaLinkPiano(req: any, workPlanId: unknown): Promise<string | null> {
  const u = req.user;
  if (!u?.accessoLink) return null; // utente autenticato normale: nessun vincolo
  if (String(u.accessoLink) !== String(workPlanId)) {
    return 'Questo link non è valido per questo piano di lavoro.';
  }
  const wp = await WorkPlan.findById(u.accessoLink).select('linkAccessiJti').lean();
  if (!wp || wp.linkAccessiJti !== u.linkJti) {
    return 'Link revocato o non più valido — richiedi un nuovo link alla segreteria.';
  }
  return null;
}

/** Come sopra, ma per route indicizzate per paziente (consensi GDPR/prestazione). */
export async function verificaLinkPaziente(req: any, patientId: unknown): Promise<string | null> {
  const u = req.user;
  if (!u?.accessoLink) return null;
  const wp = await WorkPlan.findById(u.accessoLink).select('linkAccessiJti patient').lean();
  if (!wp || wp.linkAccessiJti !== u.linkJti) {
    return 'Link revocato o non più valido — richiedi un nuovo link alla segreteria.';
  }
  if (String(wp.patient) !== String(patientId)) {
    return 'Questo link non è valido per questo paziente.';
  }
  return null;
}
