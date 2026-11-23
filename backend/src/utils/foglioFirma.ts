import { randomBytes, createHash, timingSafeEqual } from 'crypto';
import path from 'path';
import fs from 'fs';
import PDFDocument from 'pdfkit';
import FoglioFirma, { IFoglioFirma, IFoglioFirmaSheet } from '../models/FoglioFirma';
import WorkPlanAccess from '../models/WorkPlanAccess';
import { inviaEmail } from './email';

// ═══════════════════════════════════════════════════════════════════════════
// Servizio "foglio firma professionista" — adattato dal dominio di riferimento
// (kit firma) al nostro stack: Mongoose, WorkPlanAccess, inviaEmail, PDFKit.
// Token nel frammento URL, solo hash nel DB; OTP sul recapito dello staff;
// sessione httpOnly breve + CSRF; PDF firmato in storage privato.
// ═══════════════════════════════════════════════════════════════════════════

const FRONTEND_URL = process.env.FRONTEND_URL || 'https://app.abbracciocuredomiciliari.it';
const STORAGE_DIR = path.join(__dirname, '..', '..', 'storage', 'firme');

const digest = (v: string | Buffer) => createHash('sha256').update(v).digest('hex');
const randomSecret = () => randomBytes(32).toString('base64url');
const MIN = 60000, HOUR = 3600000;

export class ErroreFirma extends Error {
  code: string; status: number;
  constructor(code: string, status = 400) { super(code); this.code = code; this.status = status; }
}
const fail = (c: string, s = 400): never => { throw new ErroreFirma(c, s); };

const sameHash = (a: string, b: string) =>
  /^[a-f0-9]{64}$/.test(a) && /^[a-f0-9]{64}$/.test(b) && timingSafeEqual(Buffer.from(a, 'hex'), Buffer.from(b, 'hex'));

// ── Costruzione foglio: SOLO accessi con entrata+uscita confermati nel periodo ──
function dataLocale(d: Date) {
  const it = new Intl.DateTimeFormat('it-IT', { timeZone: 'Europe/Rome', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
  const [gg, mm, aa] = it.split('/');
  return `${aa}-${mm}-${gg}`;
}
function oraLocale(d: Date) {
  return new Intl.DateTimeFormat('it-IT', { timeZone: 'Europe/Rome', hour: '2-digit', minute: '2-digit' }).format(d);
}

export async function costruisciFoglio(wp: any, da: Date, a: Date): Promise<IFoglioFirmaSheet> {
  const accessi = await WorkPlanAccess.find({
    workPlan: wp._id,
    oraEntrata: { $gte: da, $lte: a },
    oraUscita: { $exists: true, $ne: null },
  }).sort({ oraEntrata: 1 }).lean();

  if (!accessi.length) fail('foglio_senza_accessi_confermati');
  if (accessi.length > 366) fail('troppi_accessi_nel_periodo');

  const rows = accessi.map(x => {
    const entr = new Date(x.oraEntrata), usc = new Date(x.oraUscita!);
    const date = dataLocale(entr), endDate = dataLocale(usc);
    return { date, start: oraLocale(entr), end: oraLocale(usc), ...(endDate !== date ? { endDate } : {}) };
  });

  const staff = wp.staff as any;
  const patient = wp.patient as any;
  const fmtD = (d: Date) => new Intl.DateTimeFormat('it-IT', { dateStyle: 'long', timeZone: 'Europe/Rome' }).format(d);
  return {
    title: 'Foglio firma delle prestazioni',
    reference: `Piano ${String(wp._id).slice(-8).toUpperCase()}`,
    professionalLabel: staff ? `${staff.firstName} ${staff.lastName}` : wp.staffName || 'Professionista assegnato',
    patientLabel: patient ? `${patient.firstName} ${patient.lastName}` : undefined,
    periodLabel: `${fmtD(da)} — ${fmtD(a)}`,
    rows,
  };
}

// ── Emissione link (ufficio) ────────────────────────────────────────────────
export async function issueGrant(user: any, workPlanId: string, da: Date, a: Date, ttlHours: number) {
  if (!Number.isFinite(ttlHours) || ttlHours < 1 || ttlHours > 168) fail('scadenza_non_valida');
  const WorkPlan = (await import('../models/WorkPlan')).default;
  const wp = await WorkPlan.findById(workPlanId).populate('staff', 'firstName lastName email').populate('patient', 'firstName lastName');
  if (!wp) fail('incarico_non_trovato', 404);
  const staff = wp.staff as any;
  if (!staff) fail('incarico_senza_professionista');
  if (!staff.email) fail('professionista_senza_recapito');
  const sheet = await costruisciFoglio(wp, da, a);
  const sheetHash = digest(JSON.stringify(sheet));
  const secret = randomSecret();
  const now = Date.now();

  // Revoca i link attivi precedenti sullo stesso piano (rigenerazione = revoca)
  await FoglioFirma.updateMany(
    { workPlan: wp._id, status: { $in: ['issued', 'opened'] } },
    { $set: { status: 'revoked' }, $push: { audit: { event: 'link_sostituito', at: new Date(), by: user?.email || user?.userId } } }
  );

  const grant = await FoglioFirma.create({
    workPlan: wp._id,
    staff: staff._id,
    staffName: `${staff.firstName} ${staff.lastName}`,
    staffEmail: staff.email,
    periodoDa: da, periodoA: a,
    sheet, sheetHash,
    tokenHash: digest(secret),
    status: 'issued',
    expiresAt: new Date(now + ttlHours * HOUR),
    createdById: user?.userId, createdByName: user?.name || user?.email,
    sessions: [],
    audit: [{ event: 'link_creato', at: new Date(), by: user?.email || user?.userId }],
  });

  return { grantId: String(grant._id), url: `${FRONTEND_URL}/firma-presenze#${secret}`, expiresAt: grant.expiresAt };
}

// ── Lookup grant valido da token grezzo ─────────────────────────────────────
async function grantDaToken(raw: string, { allowSigned = false } = {}) {
  if (typeof raw !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(raw)) fail('link_non_valido_o_scaduto', 410);
  const g = await FoglioFirma.findOne({ tokenHash: digest(raw) });
  if (!g || g.status === 'revoked' || g.expiresAt.getTime() <= Date.now()) fail('link_non_valido_o_scaduto', 410);
  if (g.status === 'signed' && !allowSigned) fail('gia_firmato', 409);
  // Il foglio è cambiato rispetto allo snapshot? (revisione = hash contenuto)
  const wp = await (await import('../models/WorkPlan')).default.findById(g.workPlan).populate('staff', 'firstName lastName email').populate('patient', 'firstName lastName');
  if (!wp || String((wp.staff as any)?._id) !== String(g.staff)) fail('documento_modificato_richiedere_nuovo_link', 409);
  try {
    const attuale = await costruisciFoglio(wp, g.periodoDa, g.periodoA);
    if (digest(JSON.stringify(attuale)) !== g.sheetHash) fail('documento_modificato_richiedere_nuovo_link', 409);
  } catch (e: any) {
    if (e instanceof ErroreFirma) {
      if (e.code === 'foglio_senza_accessi_confermati') fail('documento_modificato_richiedere_nuovo_link', 409);
      throw e;
    }
    throw e;
  }
  return g;
}

// ── OTP sul recapito del professionista (email) ─────────────────────────────
export async function requestProof(token: string) {
  const g = await grantDaToken(token);
  if (!g.staffEmail) fail('professionista_senza_recapito');
  // Cooldown reinvio 60s, max 5 invii
  if (g.otpSentAt && Date.now() - g.otpSentAt.getTime() < MIN) fail('attendi_prima_di_richiedere_un_altro_codice', 429);
  if ((g as any).audit?.filter((e: any) => e.event === 'codice_inviato').length >= 5) fail('troppi_codici_richiesti', 429);
  const code = String(randomBytes(4).readUInt32BE(0) % 1000000).padStart(6, '0');
  g.otpCodeHash = digest(code);
  g.otpExpiresAt = new Date(Date.now() + 10 * MIN);
  g.otpAttempts = 0;
  g.otpSentAt = new Date();
  g.audit.push({ event: 'codice_inviato', at: new Date() });
  await g.save();
  await inviaEmail({
    to: g.staffEmail,
    subject: 'Abbraccio — codice di verifica per firmare il foglio',
    html: `
      <div style="font-family:Segoe UI,Arial,sans-serif;max-width:520px;margin:auto;padding:24px;border:1px solid #d9e2ec;border-radius:14px">
        <h2 style="color:#146e72;margin-top:0">Codice di verifica</h2>
        <p>Buongiorno ${g.staffName},</p>
        <p>hai ricevuto un link per <strong>controllare e firmare il tuo foglio delle prestazioni</strong>. Per aprirlo inserisci questo codice:</p>
        <p style="font-size:2rem;font-weight:800;letter-spacing:6px;text-align:center;background:#f1f5f9;border-radius:10px;padding:14px 0">${code}</p>
        <p style="color:#64748b;font-size:0.85rem">Il codice vale 10 minuti. Se non hai richiesto tu questo accesso, ignora il messaggio e avvisa l'ufficio.</p>
        <p style="color:#94a3b8;font-size:0.78rem;margin-bottom:0">Abbraccio Cure Domiciliari — non rispondere a questa email</p>
      </div>`,
  });
  return { sent: true };
}

// ── Scambio token+codice → sessione breve ───────────────────────────────────
export async function redeem(token: string, proof: string) {
  const g = await grantDaToken(token);
  if (!g.otpCodeHash || !g.otpExpiresAt || g.otpExpiresAt.getTime() <= Date.now()) fail('verifica_destinatario_richiesta', 403);
  g.otpAttempts = (g.otpAttempts || 0) + 1;
  if (g.otpAttempts > 5) { await g.save(); fail('troppi_tentativi_richiedi_un_nuovo_codice', 429); }
  const ok = typeof proof === 'string' && /^\d{6}$/.test(proof) && sameHash(g.otpCodeHash, digest(proof));
  await g.save();
  if (!ok) fail('verifica_destinatario_richiesta', 403);

  const secret = randomSecret(), csrf = randomSecret();
  const expiresAt = new Date(Math.min(Date.now() + 30 * MIN, g.expiresAt.getTime()));
  g.sessions.push({ secretHash: digest(secret), csrfHash: digest(csrf), expiresAt });
  if (!g.openedAt) { g.openedAt = new Date(); g.status = 'opened'; }
  g.audit.push({ event: 'foglio_aperto', at: new Date() });
  await g.save();
  return { sessionSecret: secret, csrf, expiresAt };
}

async function grantDaSessione(raw: string | undefined, { allowSigned = false, requireCsrf = false, csrf = '' } = {}) {
  if (typeof raw !== 'string' || raw.length > 100) fail('sessione_non_valida', 401);
  const g = await FoglioFirma.findOne({ 'sessions.secretHash': digest(raw) });
  const sess = g?.sessions.find(s => sameHash(s.secretHash, digest(raw)));
  if (!g || !sess || sess.expiresAt.getTime() <= Date.now()) fail('sessione_scaduta', 401);
  if (requireCsrf && !(typeof csrf === 'string' && csrf && sameHash(sess.csrfHash, digest(csrf)))) fail('csrf_non_valido', 403);
  if (g.status === 'revoked' || g.expiresAt.getTime() <= Date.now()) fail('link_non_valido_o_scaduto', 410);
  if (g.status === 'signed' && !allowSigned) fail('gia_firmato', 409);
  return { g, sess };
}

export async function viewFoglio(sessionSecret?: string) {
  const { g } = await grantDaSessione(sessionSecret, { allowSigned: true });
  return { sheet: g.sheet, expiresAt: g.expiresAt, signed: g.status === 'signed', signedAt: g.signedAt };
}

export async function resumeSessione(sessionSecret?: string) {
  const { g, sess } = await grantDaSessione(sessionSecret, { allowSigned: true });
  const csrf = randomSecret();
  sess.csrfHash = digest(csrf);
  await g.save();
  return { csrf, expiresAt: sess.expiresAt };
}

// ── Firma + PDF ─────────────────────────────────────────────────────────────
function validaFirma(body: any): { name: string; firmaBase64: string } {
  if (body?.consent !== true) fail('consenso_richiesto');
  const name = typeof body?.name === 'string' ? body.name.trim() : '';
  if (name.length < 2 || name.length > 100 || /[-]/.test(name)) fail('nome_non_valido');
  const b64 = typeof body?.firmaBase64 === 'string' ? body.firmaBase64 : '';
  const m = /^data:image\/png;base64,([A-Za-z0-9+/=]+)$/.exec(b64);
  if (!m) fail('firma_non_valida');
  const bytes = Buffer.from(m[1], 'base64');
  // PNG reale, dimensione sensata e non vuota (firma a tratto > ~400 byte)
  if (bytes.length < 400 || bytes.length > 1024 * 1024 || bytes.subarray(0, 8).toString('hex') !== '89504e470d0a1a0a') fail('firma_non_valida');
  return { name, firmaBase64: b64 };
}

async function renderPdf(sheet: IFoglioFirmaSheet, firmaB64: string, name: string, signedAt: Date, grantId: string): Promise<Buffer> {
  const doc = new PDFDocument({ size: 'A4', margin: 42, info: { Title: 'Foglio firme Abbraccio', Author: 'Abbraccio Cure Domiciliari' } });
  const chunks: Buffer[] = [];
  const done = new Promise<Buffer>((resolve, reject) => {
    doc.on('data', (b: Buffer) => chunks.push(b));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
  });
  const text = (s: string, size = 11, bold = false) => doc.font(bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(size).fillColor('#142d43').text(String(s ?? ''), { width: 510 });
  text('ABBRACCIO CURE DOMICILIARI', 16, true); doc.moveDown(0.3);
  text(sheet.title || 'Foglio firma delle prestazioni', 14, true);
  text(`Riferimento: ${sheet.reference}`);
  text(`Professionista: ${sheet.professionalLabel}`);
  if (sheet.patientLabel) text(`Assistito: ${sheet.patientLabel}`);
  text(`Periodo: ${sheet.periodLabel}`); doc.moveDown(0.5);
  const header = () => {
    const y = doc.y;
    doc.font('Helvetica-Bold').fontSize(10);
    doc.text('Data', 42, y, { width: 150 }); doc.text('Entrata', 210, y, { width: 120 }); doc.text('Uscita', 365, y, { width: 120 });
    doc.moveTo(42, y + 16).lineTo(553, y + 16).strokeColor('#d5dce0').stroke(); doc.y = y + 26;
  };
  header();
  for (const row of sheet.rows || []) {
    if (doc.y > 700) { doc.addPage(); header(); }
    const y = doc.y;
    doc.font('Helvetica').fontSize(10);
    doc.text(String(row.date), 42, y, { width: 150 });
    doc.text(String(row.start), 210, y, { width: 120 });
    doc.text(`${row.endDate && row.endDate !== row.date ? row.endDate + ' ' : ''}${row.end}`, 365, y, { width: 175 });
    doc.y = y + 24;
  }
  if (doc.y > 560) doc.addPage();
  doc.moveDown();
  text('Firma del professionista', 12, true);
  text(name);
  const y = doc.y + 6;
  doc.rect(42, y, 480, 144).lineWidth(0.5).strokeColor('#d5dce0').stroke();
  try {
    const img = Buffer.from(firmaB64.split(',')[1], 'base64');
    doc.image(img, 42, y, { fit: [480, 140], align: 'center', valign: 'center' });
  } catch { /* firma mancante nel PDF solo se illeggibile: non bloccare */ }
  doc.y = y + 156;
  text(`Firma registrata il ${new Intl.DateTimeFormat('it-IT', { dateStyle: 'short', timeStyle: 'short', timeZone: 'Europe/Rome' }).format(signedAt)}`, 9);
  text(`Riferimento firma ${grantId} — ${sheet.rows.length} accessi`, 8);
  text('Il firmatario ha confermato le date e gli orari riportati prima di apporre la firma.', 9);
  doc.end();
  return done;
}

export async function submitFirma(sessionSecret: string | undefined, csrf: string | undefined, body: any, ip?: string) {
  const { name, firmaBase64 } = validaFirma(body);
  const { g } = await grantDaSessione(sessionSecret, { allowSigned: true, requireCsrf: true, csrf });
  if (g.status === 'signed') return { signed: true, pdfReady: true, alreadySigned: true }; // idempotente

  // Atomicità: una sola firma per grant anche con doppio tap/race
  const preso = await FoglioFirma.updateOne(
    { _id: g._id, status: { $ne: 'signed' } },
    { $set: { status: 'signed' } }
  );
  if (!preso.modifiedCount) return { signed: true, pdfReady: true, alreadySigned: true };

  try {
    const signedAt = new Date();
    const pdf = await renderPdf(g.sheet as IFoglioFirmaSheet, firmaBase64, name, signedAt, String(g._id));
    const pdfHash = digest(pdf);
    fs.mkdirSync(STORAGE_DIR, { recursive: true });
    const pdfPath = path.join(STORAGE_DIR, `${g._id}-${pdfHash.slice(0, 12)}.pdf`);
    fs.writeFileSync(pdfPath, pdf);

    await FoglioFirma.updateOne({ _id: g._id }, {
      $set: {
        signedAt, signatureName: name, signatureBase64: firmaBase64,
        pdfPath, pdfHash,
      },
      $push: { audit: { event: 'foglio_firmato', at: signedAt, by: ip || 'pubblico' } },
    });
    return { signed: true, pdfReady: true, alreadySigned: false };
  } catch (e) {
    // PDF fallito: torna ad 'opened', la firma non risulta acquisita
    await FoglioFirma.updateOne({ _id: g._id }, { $set: { status: 'opened' } });
    throw e;
  }
}

export async function pdfFirmato(sessionSecret: string | undefined): Promise<Buffer> {
  const { g } = await grantDaSessione(sessionSecret, { allowSigned: true });
  if (g.status !== 'signed' || !g.pdfPath || !g.pdfHash) fail('pdf_non_disponibile', 404);
  const bytes = fs.readFileSync(g.pdfPath);
  if (digest(bytes) !== g.pdfHash) fail('pdf_non_verificabile', 500);
  return bytes;
}

// ── Ufficio: stato, revoca, download ────────────────────────────────────────
export async function statoGrant(workPlanId: string) {
  const g = await FoglioFirma.findOne({ workPlan: workPlanId }).sort({ createdAt: -1 }).lean();
  if (!g) return { presente: false };
  return {
    presente: true,
    grantId: String(g._id),
    status: g.status === 'revoked' ? 'revocato' : g.expiresAt.getTime() <= Date.now() && g.status !== 'signed' ? 'scaduto' : g.status,
    firmato: g.status === 'signed',
    signedAt: g.signedAt,
    expiresAt: g.expiresAt,
    apertoIl: g.openedAt,
    pdfPronto: !!(g.pdfPath && g.pdfHash),
    periodo: g.sheet?.periodLabel,
    accessi: g.sheet?.rows?.length || 0,
    professionista: g.staffName,
  };
}

export async function revocaGrant(workPlanId: string, grantId: string) {
  const g = await FoglioFirma.findOne({ _id: grantId, workPlan: workPlanId });
  if (!g) fail('non_trovato', 404);
  g.status = 'revoked';
  g.audit.push({ event: 'link_revocato', at: new Date() });
  await g.save();
  return { revoked: true };
}

export async function pdfUfficio(workPlanId: string): Promise<Buffer> {
  const g = await FoglioFirma.findOne({ workPlan: workPlanId, status: 'signed' }).sort({ signedAt: -1 }).lean();
  if (!g?.pdfPath || !g.pdfHash) fail('pdf_non_disponibile', 404);
  const bytes = fs.readFileSync(g.pdfPath);
  if (digest(bytes) !== g.pdfHash) fail('pdf_non_verificabile', 500);
  return bytes;
}

export function conteggioAccessi(workPlanId: string, da: Date, a: Date) {
  return WorkPlanAccess.countDocuments({ workPlan: workPlanId, oraEntrata: { $gte: da, $lte: a }, oraUscita: { $exists: true, $ne: null } });
}
