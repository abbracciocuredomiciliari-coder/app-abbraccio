import { Router, Request, Response } from 'express';
import DocumentoFatturazione from '../models/DocumentoFatturazione';
import Patient from '../models/Patient';
import User from '../models/User';
import { authenticateToken, AuthRequest } from '../middleware/auth';
import { authorizeRole } from '../middleware/roles';
import { auditLog } from '../middleware/audit';
import { generaDocumentoPDF, BANCA } from '../utils/fatturazionePdf';
import { inviaEmail } from '../utils/email';
import crypto from 'crypto';

const router = Router();

const RUOLI_GESTIONE = ['admin', 'coordinator', 'direttore'];

// ─── Numerazione progressiva per tipo + anno ───────────────────────────────────
// Le fatture dell'area Intermediazioni usano una serie dedicata (FATT-CF),
// con progressivo autonomo rispetto alla fatturazione generale.
async function generaNumeroPrefisso(prefisso: string): Promise<string> {
  const anno = new Date().getFullYear();
  const base = `${prefisso}-${anno}-`;
  // Il progressivo riparte sempre dall'ULTIMO numero presente in archivio per la serie,
  // non dal conteggio: così rispetta rinumerazioni manuali (es. fatture cartacee)
  // ed eliminazioni senza creare salti o sovrapposizioni.
  const esistenti = await DocumentoFatturazione.find({ numero: { $regex: `^${base}` } })
    .select('numero')
    .lean();
  const maxProgressivo = esistenti.reduce((max: number, d: any) => {
    const m = String(d.numero || '').match(/-(\d+)$/);
    return m ? Math.max(max, parseInt(m[1], 10)) : max;
  }, 0);
  let progressivo = maxProgressivo + 1;
  let numero = `${base}${String(progressivo).padStart(5, '0')}`;
  while (await DocumentoFatturazione.exists({ numero })) {
    progressivo++;
    numero = `${base}${String(progressivo).padStart(5, '0')}`;
  }
  return numero;
}

export async function generaNumero(tipo: 'preventivo' | 'fattura', consulenza = false): Promise<string> {
  const prefisso = consulenza
    ? (tipo === 'preventivo' ? 'PREV-CF' : 'FATT-CF')
    : (tipo === 'preventivo' ? 'PREV' : 'FATT');
  return generaNumeroPrefisso(prefisso);
}

// Serie dedicata per le note di credito (NC / NC-CF per l'area consulenza)
export async function generaNumeroNC(consulenza = false): Promise<string> {
  return generaNumeroPrefisso(consulenza ? 'NC-CF' : 'NC');
}

// Un documento appartiene all'area Intermediazioni se nasce dal flusso
// intermediazione badanti (riferimentoTipo 'badante') o se il paziente è
// di tipo consulenza / legacy intermediazione_badanti.
function isPazienteConsulenza(paziente: any): boolean {
  return paziente?.tipoGestione === 'consulenza' || paziente?.categoriaPrivata === 'intermediazione_badanti';
}

function isDocConsulenza(doc: any): boolean {
  return doc.riferimentoTipo === 'badante' || isPazienteConsulenza(doc.patient);
}

// Imposta di bollo €2,00: dovuta sulle fatture esenti IVA di importo > €77,47.
// Voce a parte nel totale (non entra nell'imponibile). applicaBollo:
// true = forzata, false = esclusa, undefined = automatica per legge.
const SOGLIA_BOLLO = 77.47;
function calcolaBollo(tipoDoc: string, iva: number, imp: number, applicaBollo?: boolean): number {
  if (tipoDoc !== 'fattura') return 0;
  if (applicaBollo === true) return 2;
  if (applicaBollo === false) return 0;
  return iva === 0 && imp > SOGLIA_BOLLO ? 2 : 0;
}

// GET /api/fatturazione-documenti — lista (filtri: paziente, tipo, area)
// area=consulenza → solo documenti Intermediazioni
// area=gestionale → tutti i documenti tranne quelli Intermediazioni
router.get('/', authenticateToken, async (req: Request, res: Response) => {
  try {
    const { patient, tipo, area } = req.query;
    const filtro: any = {};
    if (patient) filtro.patient = patient;
    if (tipo) filtro.tipo = tipo;
    let documenti = await DocumentoFatturazione.find(filtro)
      .populate('patient', 'firstName lastName codiceFiscale address email contactPhone tipoGestione categoriaPrivata')
      .sort({ data: -1 });
    if (area === 'consulenza') {
      documenti = documenti.filter((d: any) => isDocConsulenza(d));
    } else if (area === 'gestionale') {
      documenti = documenti.filter((d: any) => !isDocConsulenza(d));
    }
    return res.json(documenti);
  } catch (error: any) {
    return res.status(500).json({ message: 'Errore nel caricamento dei documenti', error: error.message });
  }
});

// GET /api/fatturazione-documenti/:id — dettaglio singolo documento
router.get('/:id', authenticateToken, async (req: Request, res: Response) => {
  try {
    const doc = await DocumentoFatturazione.findById(req.params.id).populate('patient', 'firstName lastName codiceFiscale address email');
    if (!doc) return res.status(404).json({ message: 'Documento non trovato' });
    return res.json(doc);
  } catch (error: any) {
    return res.status(500).json({ message: 'Errore nel caricamento del documento', error: error.message });
  }
});

// POST /api/fatturazione-documenti — crea un preventivo o una fattura (solo gestione)
router.post('/', authenticateToken, authorizeRole(...RUOLI_GESTIONE), auditLog('fatturazione_documenti', 'CREATE'), async (req: AuthRequest, res: Response) => {
  try {
    const { tipo, patient, prestazioni, riferimentoTipo, riferimentoId, dataPrestazione, note, numero: numeroManuale, applicaBollo } = req.body;

    if (!tipo || !['preventivo', 'fattura'].includes(tipo)) {
      return res.status(400).json({ message: "Il campo 'tipo' deve essere 'preventivo' o 'fattura'" });
    }
    if (!patient) return res.status(400).json({ message: 'Paziente obbligatorio' });
    if (!Array.isArray(prestazioni) || prestazioni.length === 0) {
      return res.status(400).json({ message: 'Specificare almeno una prestazione' });
    }

    const pazienteEsiste = await Patient.findById(patient);
    if (!pazienteEsiste) return res.status(404).json({ message: 'Paziente non trovato' });

    const prestazioniNormalizzate = prestazioni.map((p: any) => {
      const quantita = Number(p.quantita) > 0 ? Number(p.quantita) : 1;
      const prezzoUnitario = Number(p.prezzoUnitario) || 0;
      return {
        descrizione: String(p.descrizione || '').trim(),
        quantita,
        prezzoUnitario,
        importo: Math.round(quantita * prezzoUnitario * 100) / 100,
        tipo: p.tipo ? String(p.tipo) : undefined,
        aliquotaIva: Number(p.aliquotaIva) >= 0 ? Number(p.aliquotaIva) : 0,
        tipoProfessionista: p.tipoProfessionista ? String(p.tipoProfessionista).trim() : undefined,
      };
    }).filter((p: any) => p.descrizione);

    if (prestazioniNormalizzate.length === 0) {
      return res.status(400).json({ message: 'Le prestazioni indicate non sono valide' });
    }

    const imponibile = Math.round(prestazioniNormalizzate.reduce((acc: number, p: any) => acc + p.importo, 0) * 100) / 100;
    const totaleIva = Math.round(prestazioniNormalizzate.reduce((acc: number, p: any) => acc + p.importo * ((p.aliquotaIva || 0) / 100), 0) * 100) / 100;
    const importoBollo = calcolaBollo(tipo, totaleIva, imponibile, applicaBollo);
    const totale = Math.round((imponibile + totaleIva + importoBollo) * 100) / 100;
    const user = req.user as { name?: string; email?: string } | undefined;
    const consulenza = isPazienteConsulenza(pazienteEsiste);
    const numero = numeroManuale && numeroManuale.trim() ? String(numeroManuale).trim().toUpperCase() : await generaNumero(tipo, consulenza);

    const doc = await DocumentoFatturazione.create({
      numero,
      tipo,
      patient,
      riferimentoTipo,
      riferimentoId: riferimentoId || undefined,
      prestazioni: prestazioniNormalizzate,
      imponibile,
      totaleIva,
      importoBollo,
      totale,
      data: new Date(),
      dataPrestazione: dataPrestazione ? new Date(dataPrestazione) : undefined,
      stato: 'emesso',
      note: note,
      creatoDa: user?.name || user?.email || 'Sistema',
    });

    const docPopolato = await DocumentoFatturazione.findById(doc._id).populate('patient', 'firstName lastName codiceFiscale address email');
    return res.status(201).json(docPopolato);
  } catch (error: any) {
    console.error('[Fatturazione POST] Errore creazione documento:', error);
    return res.status(500).json({ message: `Errore nella creazione del documento: ${error?.message || 'sconosciuto'}`, error: error.message });
  }
});

// POST /api/fatturazione-documenti/:id/converti-in-fattura — genera una fattura a partire da un preventivo accettato
router.post('/:id/converti-in-fattura', authenticateToken, authorizeRole(...RUOLI_GESTIONE), auditLog('fatturazione_documenti', 'CREATE'), async (req: AuthRequest, res: Response) => {
  try {
    const preventivo = await DocumentoFatturazione.findById(req.params.id);
    if (!preventivo) return res.status(404).json({ message: 'Preventivo non trovato' });
    if (preventivo.tipo !== 'preventivo') return res.status(400).json({ message: 'Il documento indicato non è un preventivo' });

    const accettato = preventivo.stato === 'firmato' || !!preventivo.accettazione?.accettato;
    if (!accettato) {
      return res.status(400).json({ message: 'Il preventivo non è ancora stato accettato (firma paziente o accettazione ufficio). Primo l\'accettazione, poi la fattura.' });
    }

    const pazientePrev = await Patient.findById(preventivo.patient);
    const numero = await generaNumero('fattura', isPazienteConsulenza(pazientePrev) || preventivo.riferimentoTipo === 'badante');
    const user = req.user as { name?: string; email?: string } | undefined;

    // Copia tutte le voci del preventivo preservando aliquote IVA e professionista
    const prestazioniFattura = preventivo.prestazioni.map((p: any, i: number) => ({
      descrizione: i === 0
        ? `${p.descrizione || 'Prestazioni'} (rif. preventivo ${preventivo.numero})`
        : String(p.descrizione || ''),
      quantita: Number(p.quantita) || 1,
      prezzoUnitario: Number(p.prezzoUnitario) || 0,
      importo: Math.round((Number(p.quantita) || 1) * (Number(p.prezzoUnitario) || 0) * 100) / 100,
      tipo: p.tipo,
      aliquotaIva: Number(p.aliquotaIva) || 0,
      tipoProfessionista: p.tipoProfessionista,
    }));
    const imponibile = Math.round(prestazioniFattura.reduce((acc: number, p: any) => acc + p.importo, 0) * 100) / 100;
    const totaleIva = Math.round(prestazioniFattura.reduce((acc: number, p: any) => acc + p.importo * ((p.aliquotaIva || 0) / 100), 0) * 100) / 100;
    const importoBollo = calcolaBollo('fattura', totaleIva, imponibile, req.body?.applicaBollo);
    const totaleFattura = Math.round((imponibile + totaleIva + importoBollo) * 100) / 100;

    const fattura = await DocumentoFatturazione.create({
      numero,
      tipo: 'fattura',
      patient: preventivo.patient,
      riferimentoTipo: preventivo.riferimentoTipo,
      riferimentoId: preventivo.riferimentoId,
      prestazioni: prestazioniFattura,
      imponibile,
      totaleIva,
      importoBollo,
      totale: totaleFattura,
      data: new Date(),
      dataPrestazione: preventivo.dataPrestazione,
      stato: 'emesso',
      note: preventivo.note,
      creatoDa: user?.name || user?.email || 'Sistema',
      documentoOrigineId: preventivo._id,
      firma: {
        rifiutoRegistro: preventivo.firma?.rifiutoRegistro ?? false,
      },
    });

    const fatturaPopolata = await DocumentoFatturazione.findById(fattura._id).populate('patient', 'firstName lastName codiceFiscale address email');
    return res.status(201).json(fatturaPopolata);
  } catch (error: any) {
    return res.status(500).json({ message: 'Errore nella conversione in fattura', error: error.message });
  }
});

// GET /api/fatturazione-documenti/firma/:token — verifica link firma
router.get('/firma/:token', async (req: Request, res: Response) => {
  try {
    const doc = await DocumentoFatturazione.findOne({ 'firma.token': req.params.token })
      .populate('patient', 'firstName lastName codiceFiscale address email')
      .lean();
    if (!doc) return res.status(404).json({ message: 'Link non valido o scaduto' });
    if (doc.firma?.firmato) return res.status(400).json({ message: 'Documento già firmato', giaFirmato: true });
    if (doc.stato === 'rifiutato') return res.status(400).json({ message: 'Preventivo già rifiutato', giaRifiutato: true });
    return res.json({
      tipo: doc.tipo,
      numero: doc.numero,
      totale: doc.totale,
      data: doc.data,
      dataPrestazione: doc.dataPrestazione,
      patient: doc.patient,
      note: doc.note,
      giaFirmato: false,
      rifiutoRegistro: doc.firma?.rifiutoRegistro ?? null,
    });
  } catch (error: any) {
    return res.status(500).json({ message: 'Errore verifica link', error: error.message });
  }
});

// GET /api/fatturazione-documenti/firma/:token/pdf — scarica PDF del link firma (pubblico con token)
router.get('/firma/:token/pdf', async (req: Request, res: Response) => {
  try {
    const doc = await DocumentoFatturazione.findOne({ 'firma.token': req.params.token })
      .populate('patient', 'firstName lastName codiceFiscale address email')
      .lean();
    if (!doc) {
      res.setHeader('Content-Type', 'text/plain');
      return res.status(404).end('Documento non trovato');
    }

    const buffer = await generaDocumentoPDF(doc);
    const filename = `${doc.tipo === 'fattura' ? 'FATTURA' : 'PREVENTIVO'}-${doc.numero}.pdf`;
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="${filename}"`);
    return res.send(buffer);
  } catch (error: any) {
    console.error('[Fatturazione firma PDF] Errore:', error);
    res.setHeader('Content-Type', 'text/plain');
    return res.status(500).end('Errore nella generazione del PDF');
  }
});

// POST /api/fatturazione-documenti/firma/:token — salva firma e rifiuto
router.post('/firma/:token', async (req: Request, res: Response) => {
  try {
    const { firmaImg, rifiutoRegistro, nome } = req.body;
    if (!firmaImg) return res.status(400).json({ message: 'Firma obbligatoria' });

    const docMongoose = await DocumentoFatturazione.findOne({ 'firma.token': req.params.token })
      .populate('patient', 'firstName lastName codiceFiscale address email');
    if (!docMongoose) return res.status(404).json({ message: 'Link non valido o scaduto' });
    if (docMongoose.firma?.firmato) return res.status(400).json({ message: 'Documento già firmato' });

    docMongoose.firma = {
      ...((docMongoose.firma as any) || {}),
      firmato: true,
      firmatoIl: new Date(),
      firmaImg,
      rifiutoRegistro: rifiutoRegistro !== undefined ? !!rifiutoRegistro : (docMongoose.firma?.rifiutoRegistro ?? false),
      nome: nome || docMongoose.firma?.nome,
    };
    docMongoose.stato = 'firmato';
    if (docMongoose.tipo === 'preventivo') {
      // La firma del paziente = accettazione → pronto per fatturazione
      docMongoose.accettazione = { accettato: true, il: new Date(), da: 'firma' };
    }
    await docMongoose.save();

    // Il paziente ha accettato il documento: esce dalla fase di accettazione
    try {
      const patientId = (docMongoose.patient as any)?._id || docMongoose.patient;
      if (patientId) {
        const paz = await Patient.findById(patientId);
        if (paz && (paz.inAccettazione || !paz.accettatoIl)) {
          paz.inAccettazione = false;
          if (!paz.accettatoIl) paz.accettatoIl = new Date();
          paz.alertAccettazioneVisto = undefined; // riapri segnale dashboard
          await paz.save();
        }
      }
    } catch (pErr) {
      console.warn('⚠️ Errore aggiornamento stato accettazione paziente:', pErr);
    }

    const doc: any = docMongoose.toJSON();
    const signedBuffer = await generaDocumentoPDF(doc);
    const label = doc.tipo === 'fattura' ? 'Fattura' : 'Preventivo';
    const filename = `${label.toUpperCase()}-${doc.numero}-firmato.pdf`;
    const nomeDestinatario = doc.firma?.nome || 'Cliente';

    // Estremi per il pagamento con bonifico: inviati al cliente dopo la firma del preventivo
    const bloccoPagamento = doc.tipo === 'preventivo' ? `
      <div style="margin:16px 0;padding:16px;background:#eff6ff;border-left:4px solid #1e4d8c;border-radius:6px;">
        <strong>Estremi per il pagamento con bonifico bancario</strong><br/>
        Intestatario: <strong>${BANCA.intestatario}</strong><br/>
        Banca: ${BANCA.istituto}<br/>
        IBAN: <strong>${BANCA.iban}</strong><br/>
        BIC/SWIFT: ${BANCA.bic}<br/>
        Causale: Preventivo n. ${doc.numero}<br/>
        Importo da pagare: <strong>€${Number(doc.totale).toFixed(2)}</strong>
      </div>` : '';

    if (doc.firma?.email) {
      const html = `<div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;padding:24px;border:1px solid #e2e8f0;border-radius:8px;">
        <h2 style="color:#1e4d8c;margin-top:0;">${label} ${doc.numero}</h2>
        <p>Gentile <strong>${nomeDestinatario}</strong>,</p>
        <p>in allegato trovi la copia del <strong>${label.toLowerCase()}</strong> n. ${doc.numero} del ${new Date(doc.data).toLocaleDateString('it-IT')}.</p>
        ${bloccoPagamento}
        <p style="margin-top:24px;font-size:12px;color:#888;">Abbraccio Cure Domiciliari S.R.L.S.</p>
      </div>`;

      const copiaInviata = await inviaEmail({
        to: doc.firma.email,
        subject: `Copia ${label} ${doc.numero} — Abbraccio Cure Domiciliari`,
        html,
        attachments: [{ filename, content: signedBuffer, contentType: 'application/pdf' }],
        log: { tipo: doc.tipo, area: isDocConsulenza(doc) ? 'intermediazione' : 'privato', riferimento: doc.numero },
      });
      if (!copiaInviata) console.warn(`⚠️ Copia firmata ${doc.numero} NON inviata a ${doc.firma.email} — SMTP non disponibile`);
    }

    // Notifica operatore: contratto arrivato e firmato
    let operatoreEmail = doc.creatoDa && doc.creatoDa.includes('@') ? doc.creatoDa : '';
    if (!operatoreEmail && doc.creatoDa) {
      const userDoc = await User.findOne({ name: doc.creatoDa });
      if (userDoc) operatoreEmail = userDoc.email;
    }
    if (operatoreEmail) {
      const nomePaziente = doc.patient?.firstName && doc.patient?.lastName
        ? `${doc.patient.firstName} ${doc.patient.lastName}`
        : 'Paziente';
      const html = `<div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;padding:24px;border:1px solid #e2e8f0;border-radius:8px;">
        <h2 style="color:#16a34a;margin-top:0;">Contratto arrivato — ${label} ${doc.numero}</h2>
        <p>Il ${label.toLowerCase()} n. <strong>${doc.numero}</strong> relativo a <strong>${nomePaziente}</strong> è stato firmato ed archiviato.</p>
        <p>Totale: <strong>€${Number(doc.totale).toFixed(2)}</strong></p>
        <p style="margin-top:24px;font-size:12px;color:#888;">Abbraccio Cure Domiciliari S.R.L.S.</p>
      </div>`;
      await inviaEmail({
        to: operatoreEmail,
        subject: `Contratto arrivato — ${label} ${doc.numero} firmato`,
        html,
        log: { tipo: 'notifica_firma', area: isDocConsulenza(doc) ? 'intermediazione' : 'privato', riferimento: doc.numero },
      });
    }

    return res.json({ message: 'Documento firmato con successo' });
  } catch (error: any) {
    console.error('[Fatturazione firma] Errore:', error);
    return res.status(500).json({ message: 'Errore salvataggio firma', error: error.message });
  }
});

// POST /api/fatturazione-documenti/firma/:token/rifiuta — rifiuta preventivo con motivazione (pubblico con token)
router.post('/firma/:token/rifiuta', async (req: Request, res: Response) => {
  try {
    const { motivazione, nome } = req.body;
    if (!motivazione || !String(motivazione).trim()) {
      return res.status(400).json({ message: 'Indicare la motivazione del rifiuto' });
    }

    const doc = await DocumentoFatturazione.findOne({ 'firma.token': req.params.token })
      .populate('patient', 'firstName lastName codiceFiscale address email');
    if (!doc) return res.status(404).json({ message: 'Link non valido o scaduto' });
    if (doc.firma?.firmato) return res.status(400).json({ message: 'Documento già firmato' });
    if (doc.stato === 'rifiutato') return res.status(400).json({ message: 'Preventivo già rifiutato' });
    if (doc.tipo !== 'preventivo') return res.status(400).json({ message: 'Solo i preventivi possono essere rifiutati' });

    doc.stato = 'rifiutato';
    doc.motivazioneRifiuto = String(motivazione).trim();
    doc.rifiutatoIl = new Date();
    if (nome && doc.firma) doc.firma.nome = String(nome).trim();
    await doc.save();

    // Notifica admin + creatore del documento
    const docJson: any = doc.toJSON();
    const nomePaziente = docJson.patient?.firstName && docJson.patient?.lastName
      ? `${docJson.patient.firstName} ${docJson.patient.lastName}`
      : 'Paziente';
    const destinatari = new Set<string>();
    const adminEmail = process.env.ADMIN_EMAIL || 'abbracciocuredomiciliari@gmail.com';
    if (adminEmail) destinatari.add(adminEmail);
    let operatoreEmail = docJson.creatoDa && docJson.creatoDa.includes('@') ? docJson.creatoDa : '';
    if (!operatoreEmail && docJson.creatoDa) {
      const userDoc = await User.findOne({ name: docJson.creatoDa });
      if (userDoc) operatoreEmail = userDoc.email;
    }
    if (operatoreEmail) destinatari.add(operatoreEmail);

    const html = `<div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;padding:24px;border:1px solid #e2e8f0;border-radius:8px;">
      <h2 style="color:#dc2626;margin-top:0;">Preventivo rifiutato — ${doc.numero}</h2>
      <p>Il preventivo n. <strong>${doc.numero}</strong> relativo a <strong>${nomePaziente}</strong> è stato <strong>rifiutato</strong>${nome ? ` da <strong>${nome}</strong>` : ''}.</p>
      <p>Totale: <strong>€${Number(doc.totale).toFixed(2)}</strong></p>
      <div style="background:#fef2f2;border:1px solid #fecaca;border-radius:8px;padding:12px;margin-top:12px;">
        <strong>Motivazione:</strong><br>${String(motivazione).trim().replace(/\n/g, '<br>')}
      </div>
      <p style="margin-top:24px;font-size:12px;color:#888;">Abbraccio Cure Domiciliari S.R.L.S.</p>
    </div>`;

    for (const to of destinatari) {
      try {
        await inviaEmail({ to, subject: `Preventivo ${doc.numero} rifiutato — ${nomePaziente}`, html, log: { tipo: 'notifica_rifiuto', area: isDocConsulenza(doc) ? 'intermediazione' : 'privato', riferimento: doc.numero } });
      } catch (emailErr) {
        console.warn('⚠️ Errore invio notifica rifiuto preventivo:', emailErr);
      }
    }

    return res.json({ message: 'Preventivo rifiutato. La motivazione è stata inviata.' });
  } catch (error: any) {
    console.error('[Fatturazione rifiuto] Errore:', error);
    return res.status(500).json({ message: 'Errore nel rifiuto del preventivo', error: error.message });
  }
});

// GET /api/fatturazione-documenti/:id/pdf — scarica il PDF
router.get('/:id/pdf', authenticateToken, async (req: Request, res: Response) => {
  try {
    const doc = await DocumentoFatturazione.findById(req.params.id)
      .populate('patient', 'firstName lastName codiceFiscale address email')
      .populate('notaCreditoDiId', 'numero')
      .lean();
    if (!doc) return res.status(404).json({ message: 'Documento non trovato' });

    const buffer = await generaDocumentoPDF(doc);
    const filename = `${doc.tipoDocumentoFiscale === 'nota_credito' ? 'NOTA-CREDITO' : doc.tipo === 'fattura' ? 'FATTURA' : 'PREVENTIVO'}-${doc.numero}.pdf`;
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    return res.send(buffer);
  } catch (error: any) {
    console.error('[Fatturazione PDF] Errore:', error);
    return res.status(500).json({ message: 'Errore nella generazione del PDF', error: error.message });
  }
});

// GET /api/fatturazione-documenti/:id/firmato — scarica il PDF firmato
router.get('/:id/firmato', authenticateToken, async (req: Request, res: Response) => {
  try {
    const doc = await DocumentoFatturazione.findById(req.params.id)
      .populate('patient', 'firstName lastName codiceFiscale address email')
      .populate('notaCreditoDiId', 'numero')
      .lean();
    if (!doc) return res.status(404).json({ message: 'Documento non trovato' });
    if (!doc.firma?.firmato && doc.stato !== 'firmato') {
      return res.status(400).json({ message: 'Documento non ancora firmato' });
    }

    // Tolleranza per documenti con stato 'firmato' ma flag firma.firmato azzerato
    // dal vecchio re-invio email: il PDF viene comunque reso in versione firmata.
    const docFirmato = doc.firma?.firmato
      ? doc
      : { ...doc, firma: { ...(doc.firma || {}), firmato: true, firmatoIl: doc.firma?.firmatoIl || (doc as any).updatedAt } };
    const buffer = await generaDocumentoPDF(docFirmato);
    const filename = `${doc.tipoDocumentoFiscale === 'nota_credito' ? 'NOTA-CREDITO' : doc.tipo === 'fattura' ? 'FATTURA' : 'PREVENTIVO'}-${doc.numero}-firmato.pdf`;
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    return res.send(buffer);
  } catch (error: any) {
    console.error('[Fatturazione firmato] Errore:', error);
    return res.status(500).json({ message: 'Errore nella generazione del PDF firmato', error: error.message });
  }
});

// POST /api/fatturazione-documenti/:id/link-condivisione — link pubblico del documento
// per condividerlo via WhatsApp/SMS (firma inclusa per i documenti non firmati)
router.post('/:id/link-condivisione', authenticateToken, authorizeRole(...RUOLI_GESTIONE), auditLog('fatturazione_documenti', 'UPDATE'), async (req: Request, res: Response) => {
  try {
    const doc = await DocumentoFatturazione.findById(req.params.id);
    if (!doc) return res.status(404).json({ message: 'Documento non trovato' });
    if (doc.tipoDocumentoFiscale === 'nota_credito') {
      // La NC non si firma: il link firma non serve, si allega solo il PDF via email
      return res.status(400).json({ message: 'La nota di credito va inviata come allegato email, non con link firma' });
    }
    if (!doc.firma?.token) {
      doc.firma = { ...(doc.firma || {}), token: crypto.randomBytes(32).toString('hex') } as any;
      await doc.save();
    }
    const frontendUrl = process.env.FRONTEND_URL || 'https://app.abbracciocuredomiciliari.it';
    return res.json({ token: doc.firma.token, url: `${frontendUrl}/firma-documento?token=${doc.firma.token}`, firmato: !!doc.firma.firmato });
  } catch (error: any) {
    return res.status(500).json({ message: 'Errore nella generazione del link', error: error.message });
  }
});

// POST /api/fatturazione-documenti/:id/invia-email — invia PDF a paziente/caregiver
router.post('/:id/invia-email', authenticateToken, authorizeRole(...RUOLI_GESTIONE), auditLog('fatturazione_documenti', 'UPDATE'), async (req: AuthRequest, res: Response) => {
  try {
    const { email, nome } = req.body;
    if (!email) return res.status(400).json({ message: 'Email obbligatoria' });

    const docMongoose = await DocumentoFatturazione.findById(req.params.id)
      .populate('patient', 'firstName lastName codiceFiscale address email')
      .populate('notaCreditoDiId', 'numero');
    if (!docMongoose) return res.status(404).json({ message: 'Documento non trovato' });

    // Se il documento è già firmato NON si tocca la firma: si rispedisce la copia firmata.
    // Solo se non ancora firmato si genera un nuovo token di firma.
    // Il token/email firma vengono persistiti SOLO se l'invio riesce: in caso di errore SMTP
    // il documento non deve risultare "già inviato".
    const giaFirmato = !!docMongoose.firma?.firmato;
    const token = giaFirmato ? docMongoose.firma!.token : crypto.randomBytes(32).toString('hex');
    const firmaDaSalvare = {
      ...(docMongoose.firma || {}),
      firmato: docMongoose.firma?.firmato ?? false,
      token,
      email,
      nome: nome || docMongoose.firma?.nome || `${(docMongoose.patient as any)?.firstName || ''} ${(docMongoose.patient as any)?.lastName || ''}`.trim() || 'Cliente',
      inviatoIl: new Date(),
    };

    const doc: any = docMongoose.toJSON();
    doc.firma = firmaDaSalvare;
    const buffer = await generaDocumentoPDF(doc);
    const isNC = doc.tipoDocumentoFiscale === 'nota_credito';
    const filename = `${isNC ? 'NOTA-CREDITO' : doc.tipo === 'fattura' ? 'FATTURA' : 'PREVENTIVO'}-${doc.numero}${doc.firma?.firmato ? '-firmato' : ''}.pdf`;
    const label = isNC ? 'Nota di credito' : doc.tipo === 'fattura' ? 'Fattura' : 'Preventivo';
    const nomeDestinatario = doc.firma?.nome || 'Cliente';
    const frontendUrl = process.env.FRONTEND_URL || 'https://app.abbracciocuredomiciliari.it';
    const aziendaPec = process.env.AZIENDA_PEC || 'abbracciocuredomiciliari@facilepec.com';
    const html = `<div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;padding:24px;border:1px solid #e2e8f0;border-radius:8px;">
      <h2 style="color:#1e4d8c;margin-top:0;">${label} ${doc.numero}</h2>
      <p>Gentile <strong>${nomeDestinatario}</strong>,</p>
      <p>in allegato trovi la copia del <strong>${label.toLowerCase()}</strong> emesso il ${new Date(doc.data).toLocaleDateString('it-IT')}.</p>
      ${isNC ? '' : giaFirmato ? `<p style="margin:16px 0;padding:16px;background:#f0fdf4;border-left:4px solid #16a34a;border-radius:6px;">Il documento risulta già <strong>firmato digitalmente</strong>: in allegato trovi la copia firmata.</p>` : `<p style="margin:16px 0;padding:16px;background:#eff6ff;border-left:4px solid #1e4d8c;border-radius:6px;">
        Per firmare il documento <strong>online con dito o penna</strong> clicca qui:<br/>
        <a href="${frontendUrl}/firma-documento?token=${token}" style="display:inline-block;margin-top:8px;background:#1e4d8c;color:#fff;padding:12px 20px;border-radius:6px;text-decoration:none;font-weight:bold;">Firma ${label}</a>
      </p>`}
      <p>Per qualsiasi informazione puoi contattarci all'indirizzo PEC ${aziendaPec}.</p>
      <p style="margin-top:24px;font-size:12px;color:#888;">Abbraccio Cure Domiciliari S.R.L.S.</p>
    </div>`;

    const inviata = await inviaEmail({
      to: email,
      subject: `${label} ${doc.numero} — Abbraccio Cure Domiciliari`,
      html,
      attachments: [{ filename, content: buffer, contentType: 'application/pdf' }],
      log: { tipo: doc.tipo, area: isDocConsulenza(doc) ? 'intermediazione' : 'privato', riferimento: doc.numero, inviataDaNome: (req as any).user?.name },
    });
    if (!inviata) {
      return res.status(502).json({
        message: 'Email NON inviata: il server di posta non è raggiungibile o ha rifiutato il messaggio. Controllare la configurazione SMTP sul server.',
      });
    }

    docMongoose.firma = firmaDaSalvare;
    await docMongoose.save();

    return res.json({ message: `${label} inviata con successo a ${email}` });
  } catch (error: any) {
    console.error('[Fatturazione invia-email] Errore:', error);
    return res.status(500).json({ message: "Errore nell'invio dell'email", error: error.message });
  }
});

// POST /api/fatturazione-documenti/:id/rinvia-email — rispedisce la copia senza firma
router.post('/:id/rinvia-email', authenticateToken, authorizeRole(...RUOLI_GESTIONE), auditLog('fatturazione_documenti', 'UPDATE'), async (req: AuthRequest, res: Response) => {
  try {
    const { email } = req.body;
    const docMongoose = await DocumentoFatturazione.findById(req.params.id)
      .populate('patient', 'firstName lastName codiceFiscale address email')
      .populate('notaCreditoDiId', 'numero');
    if (!docMongoose) return res.status(404).json({ message: 'Documento non trovato' });

    const toEmail = email || docMongoose.firma?.email;
    if (!toEmail) return res.status(400).json({ message: 'Email destinatario obbligatoria' });

    const doc: any = docMongoose.toJSON();
    const buffer = await generaDocumentoPDF(doc);
    const label = doc.tipoDocumentoFiscale === 'nota_credito' ? 'Nota di credito' : doc.tipo === 'fattura' ? 'Fattura' : 'Preventivo';
    const filename = `${label.toUpperCase().replace(/ /g, '-')}-${doc.numero}${doc.firma?.firmato ? '-firmato' : ''}.pdf`;
    const nomeDestinatario = doc.firma?.nome || 'Cliente';

    const html = `<div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;padding:24px;border:1px solid #e2e8f0;border-radius:8px;">
      <h2 style="color:#1e4d8c;margin-top:0;">${label} ${doc.numero}</h2>
      <p>Gentile <strong>${nomeDestinatario}</strong>,</p>
      <p>in allegato trovi la copia del <strong>${label.toLowerCase()}</strong> n. ${doc.numero} del ${new Date(doc.data).toLocaleDateString('it-IT')}.</p>
      <p style="margin-top:24px;font-size:12px;color:#888;">Abbraccio Cure Domiciliari S.R.L.S.</p>
    </div>`;

    const inviata = await inviaEmail({
      to: toEmail,
      subject: `Copia ${label} ${doc.numero} — Abbraccio Cure Domiciliari`,
      html,
      attachments: [{ filename, content: buffer, contentType: 'application/pdf' }],
      log: { tipo: doc.tipo, area: isDocConsulenza(doc) ? 'intermediazione' : 'privato', riferimento: doc.numero, inviataDaNome: (req as any).user?.name },
    });
    if (!inviata) {
      return res.status(502).json({
        message: 'Email NON inviata: il server di posta non è raggiungibile o ha rifiutato il messaggio. Controllare la configurazione SMTP sul server.',
      });
    }

    // Traccia l'ultimo invio riuscito
    docMongoose.firma = { ...(docMongoose.firma || {}), email: toEmail, inviatoIl: new Date() } as any;
    await docMongoose.save();

    return res.json({ message: `${label} rispedita con successo a ${toEmail}` });
  } catch (error: any) {
    console.error('[Fatturazione rinvia-email] Errore:', error);
    return res.status(500).json({ message: "Errore nell'invio dell'email", error: error.message });
  }
});

// PATCH /api/fatturazione-documenti/:id/numero — modifica il numero progressivo
router.patch('/:id/numero', authenticateToken, authorizeRole(...RUOLI_GESTIONE), auditLog('fatturazione_documenti', 'UPDATE'), async (req: Request, res: Response) => {
  try {
    const { numero } = req.body;
    if (!numero || !String(numero).trim()) {
      return res.status(400).json({ message: 'Numero obbligatorio' });
    }
    const nuovoNumero = String(numero).trim().toUpperCase();
    const esiste = await DocumentoFatturazione.findOne({ numero: nuovoNumero, _id: { $ne: req.params.id } });
    if (esiste) {
      return res.status(409).json({ message: 'Numero già in uso' });
    }
    const doc = await DocumentoFatturazione.findByIdAndUpdate(req.params.id, { numero: nuovoNumero }, { new: true });
    if (!doc) return res.status(404).json({ message: 'Documento non trovato' });
    return res.json(doc);
  } catch (error: any) {
    return res.status(500).json({ message: 'Errore nella modifica del numero', error: error.message });
  }
});

// PUT /api/fatturazione-documenti/:id — modifica voci e totale (solo gestione, documento emesso)
router.put('/:id', authenticateToken, authorizeRole(...RUOLI_GESTIONE), auditLog('fatturazione_documenti', 'UPDATE'), async (req: Request, res: Response) => {
  try {
    const { prestazioni, note, applicaBollo } = req.body;
    const doc = await DocumentoFatturazione.findById(req.params.id);
    if (!doc) return res.status(404).json({ message: 'Documento non trovato' });
    if (doc.stato !== 'emesso') {
      return res.status(400).json({ message: 'Solo i documenti emessi possono essere modificati' });
    }
    if (!Array.isArray(prestazioni) || prestazioni.length === 0) {
      return res.status(400).json({ message: 'Specificare almeno una prestazione' });
    }
    const prestazioniNormalizzate = prestazioni.map((p: any) => {
      const quantita = Number(p.quantita) > 0 ? Number(p.quantita) : 1;
      const prezzoUnitario = Number(p.prezzoUnitario) || 0;
      return {
        descrizione: String(p.descrizione || '').trim(),
        quantita,
        prezzoUnitario,
        importo: Math.round(quantita * prezzoUnitario * 100) / 100,
        tipo: p.tipo ? String(p.tipo) : undefined,
        aliquotaIva: Number(p.aliquotaIva) >= 0 ? Number(p.aliquotaIva) : 0,
        tipoProfessionista: p.tipoProfessionista ? String(p.tipoProfessionista).trim() : undefined,
      };
    }).filter((p: any) => p.descrizione);
    if (prestazioniNormalizzate.length === 0) {
      return res.status(400).json({ message: 'Le prestazioni indicate non sono valide' });
    }
    const imponibile = Math.round(prestazioniNormalizzate.reduce((acc: number, p: any) => acc + p.importo, 0) * 100) / 100;
    const totaleIva = Math.round(prestazioniNormalizzate.reduce((acc: number, p: any) => acc + p.importo * ((p.aliquotaIva || 0) / 100), 0) * 100) / 100;
    doc.prestazioni = prestazioniNormalizzate;
    doc.imponibile = imponibile;
    doc.totaleIva = totaleIva;
    doc.importoBollo = calcolaBollo(doc.tipo, totaleIva, imponibile, applicaBollo);
    doc.totale = Math.round((imponibile + totaleIva + (doc.importoBollo || 0)) * 100) / 100;
    if (note !== undefined) doc.note = note;
    await doc.save();
    const docPopolato = await DocumentoFatturazione.findById(doc._id).populate('patient', 'firstName lastName codiceFiscale address email');
    return res.json(docPopolato);
  } catch (error: any) {
    return res.status(500).json({ message: 'Errore nella modifica del documento', error: error.message });
  }
});

// POST /api/fatturazione-documenti/:id/storna — emette la nota di credito che storna la fattura
router.post('/:id/storna', authenticateToken, authorizeRole(...RUOLI_GESTIONE), auditLog('fatturazione_documenti', 'CREATE'), async (req: AuthRequest, res: Response) => {
  try {
    const fattura = await DocumentoFatturazione.findById(req.params.id)
      .populate('patient', 'firstName lastName codiceFiscale address email tipoGestione categoriaPrivata');
    if (!fattura) return res.status(404).json({ message: 'Documento non trovato' });
    if (fattura.tipo !== 'fattura') return res.status(400).json({ message: 'Lo storno vale solo per le fatture' });
    if (fattura.tipoDocumentoFiscale === 'nota_credito') return res.status(400).json({ message: 'Una nota di credito non si può stornare' });
    if (fattura.stato === 'annullato') return res.status(400).json({ message: 'La fattura è già annullata' });
    const ncEsistente = await DocumentoFatturazione.findOne({ notaCreditoDiId: fattura._id, stato: { $ne: 'annullato' } }).select('numero').lean();
    if (ncEsistente) return res.status(409).json({ message: `La fattura è già stornata con la nota di credito ${ncEsistente.numero}` });

    const { motivo, invia } = req.body || {};
    const user = req.user as { name?: string; email?: string } | undefined;
    const consulenza = isDocConsulenza(fattura);
    const numero = await generaNumeroNC(consulenza);
    const nc = await DocumentoFatturazione.create({
      numero,
      tipo: 'fattura',
      tipoDocumentoFiscale: 'nota_credito',
      notaCreditoDiId: fattura._id,
      patient: (fattura.patient as any)?._id || fattura.patient,
      riferimentoTipo: fattura.riferimentoTipo,
      riferimentoId: fattura.riferimentoId,
      prestazioni: fattura.prestazioni,
      imponibile: fattura.imponibile,
      totaleIva: fattura.totaleIva,
      importoBollo: fattura.importoBollo || 0,
      totale: fattura.totale,
      data: new Date(),
      dataPrestazione: fattura.dataPrestazione,
      stato: 'emesso',
      note: `Storno della fattura ${fattura.numero}${motivo ? ` — ${String(motivo).trim()}` : ''}`,
      creatoDa: user?.name || user?.email || 'Sistema',
    });

    // Invio opzionale della NC al cliente (email del paziente o quella già usata per la fattura)
    let emailInviata = false;
    if (invia) {
      const destinatario = fattura.firma?.email || (fattura.patient as any)?.email;
      if (destinatario) {
        try {
          const ncPopolata = await DocumentoFatturazione.findById(nc._id)
            .populate('patient', 'firstName lastName codiceFiscale address email')
            .populate('notaCreditoDiId', 'numero');
          const buffer = await generaDocumentoPDF(ncPopolata!.toJSON());
          const nomeDest = `${(fattura.patient as any)?.firstName || ''} ${(fattura.patient as any)?.lastName || ''}`.trim() || 'Cliente';
          emailInviata = await inviaEmail({
            to: destinatario,
            subject: `Nota di credito ${nc.numero} — Abbraccio Cure Domiciliari`,
            html: `<div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;padding:24px;border:1px solid #e2e8f0;border-radius:8px;">
              <h2 style="color:#1e4d8c;margin-top:0;">Nota di credito ${nc.numero}</h2>
              <p>Gentile <strong>${nomeDest}</strong>,</p>
              <p>in allegato trovi la <strong>nota di credito</strong> che storna la fattura ${fattura.numero} del ${new Date(fattura.data).toLocaleDateString('it-IT')}${motivo ? ` (${String(motivo).trim()})` : ''}.</p>
              <p>Per qualsiasi informazione puoi contattarci.</p>
              <p style="margin-top:24px;font-size:12px;color:#888;">Abbraccio Cure Domiciliari S.R.L.S.</p>
            </div>`,
            attachments: [{ filename: `NOTA-CREDITO-${nc.numero}.pdf`, content: buffer, contentType: 'application/pdf' }],
            log: { tipo: 'nota_credito', area: consulenza ? 'intermediazione' : 'privato', riferimento: nc.numero, inviataDaNome: user?.name },
          });
          if (emailInviata) {
            nc.firma = { ...(nc.firma || {}), email: destinatario, inviatoIl: new Date() } as any;
            await nc.save();
          }
        } catch (emailErr) {
          console.warn('⚠️ NC creata ma email non inviata:', emailErr);
        }
      }
    }

    const ncPopolata = await DocumentoFatturazione.findById(nc._id)
      .populate('patient', 'firstName lastName codiceFiscale address email')
      .populate('notaCreditoDiId', 'numero');
    return res.status(201).json({ documento: ncPopolata, emailInviata });
  } catch (error: any) {
    console.error('[Fatturazione storna] Errore:', error);
    return res.status(500).json({ message: 'Errore nello storno della fattura', error: error.message });
  }
});

// POST /api/fatturazione-documenti/:id/duplica — copia il documento in un nuovo doc emesso
// (es. riemissione corretta dopo lo storno: anagrafica/voci si modificano prima dell'invio)
router.post('/:id/duplica', authenticateToken, authorizeRole(...RUOLI_GESTIONE), auditLog('fatturazione_documenti', 'CREATE'), async (req: AuthRequest, res: Response) => {
  try {
    const orig = await DocumentoFatturazione.findById(req.params.id)
      .populate('patient', 'firstName lastName codiceFiscale address email tipoGestione categoriaPrivata');
    if (!orig) return res.status(404).json({ message: 'Documento non trovato' });
    const user = req.user as { name?: string; email?: string } | undefined;
    const consulenza = isDocConsulenza(orig);
    const numero = await generaNumero(orig.tipo, consulenza);
    const copia = await DocumentoFatturazione.create({
      numero,
      tipo: orig.tipo,
      patient: (orig.patient as any)?._id || orig.patient,
      riferimentoTipo: orig.riferimentoTipo,
      riferimentoId: orig.riferimentoId,
      prestazioni: orig.prestazioni,
      imponibile: orig.imponibile,
      totaleIva: orig.totaleIva,
      importoBollo: orig.importoBollo || 0,
      totale: orig.totale,
      data: new Date(),
      dataPrestazione: orig.dataPrestazione,
      stato: 'emesso',
      note: orig.note ? `${orig.note} (riemissione di ${orig.numero})` : `Riemissione di ${orig.numero}`,
      creatoDa: user?.name || user?.email || 'Sistema',
    });
    const popolato = await DocumentoFatturazione.findById(copia._id).populate('patient', 'firstName lastName codiceFiscale address email');
    return res.status(201).json(popolato);
  } catch (error: any) {
    console.error('[Fatturazione duplica] Errore:', error);
    return res.status(500).json({ message: 'Errore nella duplicazione del documento', error: error.message });
  }
});

// PATCH /api/fatturazione-documenti/:id/annulla — annulla un documento (solo gestione)
// PATCH /api/fatturazione-documenti/:id/accetta — accettazione manuale preventivo da ufficio
router.patch('/:id/accetta', authenticateToken, authorizeRole(...RUOLI_GESTIONE), auditLog('fatturazione_documenti', 'UPDATE'), async (req: AuthRequest, res: Response) => {
  try {
    const doc = await DocumentoFatturazione.findById(req.params.id);
    if (!doc) return res.status(404).json({ message: 'Documento non trovato' });
    if (doc.tipo !== 'preventivo') return res.status(400).json({ message: 'L\'accettazione manuale vale solo per i preventivi' });
    if (doc.stato === 'annullato' || doc.stato === 'rifiutato') return res.status(400).json({ message: `Il documento è ${doc.stato}` });

    const accetta = req.body.accettato !== false;
    if (!accetta) {
      if (doc.firma?.firmato || doc.accettazione?.da === 'firma') {
        return res.status(400).json({ message: 'Il preventivo è stato accettato con firma del paziente: non è revocabile da ufficio' });
      }
      doc.accettazione = { accettato: false };
    } else {
      if (doc.accettazione?.accettato) return res.json(doc);
      const user = req.user as { name?: string; email?: string } | undefined;
      doc.accettazione = { accettato: true, il: new Date(), da: 'ufficio', utente: user?.name || user?.email };
    }
    await doc.save();
    return res.json(doc);
  } catch (error: any) {
    return res.status(500).json({ message: "Errore nell'aggiornamento dell'accettazione", error: error.message });
  }
});

router.patch('/:id/annulla', authenticateToken, authorizeRole(...RUOLI_GESTIONE), auditLog('fatturazione_documenti', 'UPDATE'), async (req: Request, res: Response) => {
  try {
    const doc = await DocumentoFatturazione.findById(req.params.id);
    if (!doc) return res.status(404).json({ message: 'Documento non trovato' });
    if (doc.stato !== 'emesso' && doc.stato !== 'firmato') {
      return res.status(400).json({ message: 'Documento non annullabile: stato non valido' });
    }
    doc.stato = 'annullato';
    await doc.save();
    return res.json(doc);
  } catch (error: any) {
    return res.status(500).json({ message: "Errore nell'annnullamento del documento", error: error.message });
  }
});

// DELETE /api/fatturazione-documenti/:id — elimina fisicamente un documento (solo admin)
router.delete('/:id', authenticateToken, authorizeRole('admin'), auditLog('fatturazione_documenti', 'DELETE'), async (req: Request, res: Response) => {
  try {
    const doc = await DocumentoFatturazione.findById(req.params.id);
    if (!doc) return res.status(404).json({ message: 'Documento non trovato' });
    await DocumentoFatturazione.findByIdAndDelete(req.params.id);
    return res.json({ message: 'Documento eliminato definitivamente' });
  } catch (error: any) {
    return res.status(500).json({ message: "Errore nell'eliminazione del documento", error: error.message });
  }
});

export default router;
