import { Router, Request, Response } from 'express';
import mongoose from 'mongoose';
import { authenticateToken, AuthRequest } from '../middleware/auth';
import { authorizeRole } from '../middleware/roles';
import { auditLog } from '../middleware/audit';
import DocumentoFatturazione from '../models/DocumentoFatturazione';
import PreventivoInviato from '../models/PreventivoInviato';
import RitenutaAcconto from '../models/RitenutaAcconto';
import FatturaRicevuta from '../models/FatturaRicevuta';
import ConsegnaCommercialista from '../models/ConsegnaCommercialista';
import Attivita from '../models/Attivita';
import generaDocumentoPDF from '../utils/fatturazionePdf';
import generaRitenutaPDF from '../utils/ritenutaPdf';
import { buildZip, ZipEntry } from '../utils/zipStore';

const router = Router();
const RUOLI_AMM = ['admin', 'coordinator', 'direttore'];

// ═════════════════════════════════════════════════════════════════════════════
// AMMINISTRAZIONE CENTRALE — archivio unico dei documenti economici di tutte
// le aree (privato, intermediazione, convenzione, trasversale).
// Ogni riga conserva: area di provenienza, soggetto, stato documento e stato
// pagamento — distinti: emesso ≠ trasmesso ≠ pagato ≠ archiviato.
// ═════════════════════════════════════════════════════════════════════════════

function areaDiDocumento(doc: any): string {
  const p = doc.patient || {};
  if (doc.riferimentoTipo === 'badante' || p.tipoGestione === 'consulenza' || p.categoriaPrivata === 'intermediazione_badanti') return 'intermediazione';
  if (p.tipoGestione === 'convenzione') return 'convenzione';
  return 'privato';
}

function inPeriodo(data: any, dal?: string, al?: string): boolean {
  if (!data) return false;
  const t = new Date(data).getTime();
  if (dal && t < new Date(dal).getTime()) return false;
  if (al) { const fine = new Date(al); fine.setHours(23, 59, 59, 999); if (t > fine.getTime()) return false; }
  return true;
}

// Raccolta unificata dei documenti economici di tutte le aree — usata sia
// dall'archivio sia dalla preparazione commercialista.
async function raccogliRighe(filtroOrigine?: string): Promise<any[]> {
    const origine = filtroOrigine || '';
    const righe: any[] = [];

    if (!origine || origine === 'fattura' || origine === 'preventivo' || origine === 'nota_credito') {
      const docs = await DocumentoFatturazione.find()
        .populate('patient', 'firstName lastName codiceFiscale tipoGestione categoriaPrivata')
        .sort({ data: -1 }).limit(600).lean();
      // L'incasso vive sulla FATTURA: il preventivo eredita lo stato della fattura
      // generata da lui (documentoOrigineId). Senza fattura → nessuno stato di incasso.
      const prevIds = docs.filter((d: any) => d.tipo === 'preventivo').map((d: any) => d._id);
      const fattureDaPrev = prevIds.length
        ? await DocumentoFatturazione.find({ tipo: 'fattura', documentoOrigineId: { $in: prevIds } })
            .select('documentoOrigineId numero stato pagamento totale data').lean()
        : [];
      // Un preventivo può avere più fatture collegate (es. riemissione dopo
      // annullamento): conservo TUTTE le fatture per distinguere "già
      // fatturato" (attiva), "annullata → da verificare", "multiple → incerto".
      const fattPerPrev = new Map<string, any[]>();
      fattureDaPrev.forEach((f: any) => {
        const k = String(f.documentoOrigineId);
        if (!fattPerPrev.has(k)) fattPerPrev.set(k, []);
        fattPerPrev.get(k)!.push(f);
      });
      docs.forEach((d: any) => {
        const orig = d.tipoDocumentoFiscale === 'nota_credito' ? 'nota_credito' : d.tipo;
        if (origine && orig !== origine) return;
        const fatture = d.tipo === 'preventivo' ? (fattPerPrev.get(String(d._id)) || []) : [];
        const fattAttive = fatture.filter((f: any) => f.stato !== 'annullato');
        const fatt = (fattAttive[0] || fatture[0]) as any;
        const incassi = (fattAttive[0] || d).pagamento?.incassi || [];
        righe.push({
          id: String(d._id), origine: orig, area: areaDiDocumento(d),
          numero: d.numero, soggetto: `${d.patient?.firstName || ''} ${d.patient?.lastName || ''}`.trim() || '—',
          data: d.data, totale: d.totale,
          statoDoc: d.stato, dataTrasmissione: d.dataTrasmissione,
          statoPagamento: d.tipo === 'preventivo'
            ? (fattAttive[0] ? (fattAttive[0].pagamento?.stato || 'da_incassare') : undefined)
            : (d.pagamento?.stato || (d.tipo === 'fattura' ? 'da_incassare' : undefined)),
          scadenzaPagamento: (fattAttive[0] || d).pagamento?.scadenza,
          incassato: incassi.reduce((s: number, i: any) => s + (i.importo || 0), 0),
          praticaTipo: 'paziente', praticaId: String(d.patient?._id || ''),
          collegato: d.documentoOrigineId ? String(d.documentoOrigineId) : (fatt ? String(fatt._id) : undefined),
          nota: fattAttive[0]
            ? (fattAttive.length > 1 ? `Fatturato con ${fattAttive[0].numero} (+${fattAttive.length - 1} altre — verifica)` : `Fatturato con ${fattAttive[0].numero}`)
            : fatt ? `Collegata ${fatt.numero} ANNULLATA — verifica` : undefined,
          // Vista preventivi: accettazione, stato fatturazione reale, segnali
          accettato: d.tipo === 'preventivo' ? !!d.accettazione?.accettato : undefined,
          fatturato: d.tipo === 'preventivo' ? fattAttive.length > 0 : undefined,
          verificaFattura: d.tipo === 'preventivo' && (fattAttive.length > 1 || (fatture.length > 0 && fattAttive.length === 0)),
          fatture: d.tipo === 'preventivo' && fatture.length ? fatture.map((f: any) => ({ numero: f.numero, stato: f.stato })) : undefined,
          cfMancante: d.tipo === 'fattura' && !d.patient?.codiceFiscale,
          aggiornatoIl: d.updatedAt, creatoIl: d.createdAt,
        });
      });
    }

    if (!origine || origine === 'invio') {
      const invii = await PreventivoInviato.find().sort({ _id: -1 }).limit(400).lean();
      invii.forEach((i: any) => {
        if (origine && origine !== 'invio') return;
        righe.push({
          id: String(i._id), origine: 'invio', area: i.area === 'intermediazione' ? 'intermediazione' : 'privato',
          numero: `INV-${String(i._id).slice(-6)}`, soggetto: i.nomeCliente || i.email || i.telefono || '—',
          data: i.createdAt, totale: i.totale,
          statoDoc: i.stato || 'inviato', statoPagamento: undefined,
          praticaTipo: undefined, praticaId: undefined,
          nota: `${i.tipo === 'costo_badante' ? 'Costo badante' : i.tipo === 'contratto_firma' ? 'Contratto per firma' : 'Preventivo veloce'} · ${i.canale}`,
          aggiornatoIl: i.updatedAt, creatoIl: i.createdAt,
        });
      });
    }

    if (!origine || origine === 'ritenuta') {
      const ritenute = await RitenutaAcconto.find().sort({ data: -1 }).limit(300).lean();
      ritenute.forEach((r: any) => {
        righe.push({
          id: String(r._id), origine: 'ritenuta', area: 'trasversale',
          numero: r.numero, soggetto: `${r.datiProfessionista?.firstName || ''} ${r.datiProfessionista?.lastName || ''}`.trim() || '—',
          data: r.data, totale: r.nettoAPagare,
          statoDoc: r.stato, statoPagamento: undefined,
          nota: `Ritenuta ${r.percentualeRitenuta}% · lordo €${(r.importoLordo || 0).toFixed(2)}`,
          aggiornatoIl: (r as any).updatedAt, creatoIl: (r as any).createdAt,
        });
      });
    }

    if (!origine || origine === 'fattura_ricevuta') {
      const ricevute = await FatturaRicevuta.find().select('-allegato.contenuto').sort({ data: -1 }).limit(300).lean();
      ricevute.forEach((f: any) => {
        righe.push({
          id: String(f._id), origine: 'fattura_ricevuta', area: f.area,
          numero: f.numero, soggetto: f.fornitore?.nome || '—',
          data: f.data, totale: f.totale,
          statoDoc: 'ricevuta', statoPagamento: f.pagamento?.stato || 'da_pagare',
          scadenzaPagamento: f.scadenzaPagamento,
          pagato: (f.pagamento?.pagamenti || []).reduce((s: number, p: any) => s + (p.importo || 0), 0),
          praticaTipo: f.praticaTipo, praticaId: f.praticaId ? String(f.praticaId) : undefined,
          nota: f.descrizione, hasAllegato: !!f.allegato?.fileName,
          aggiornatoIl: f.updatedAt, creatoIl: f.createdAt,
        });
      });
    }

    righe.sort((a, b) => new Date(b.data).getTime() - new Date(a.data).getTime());
    return righe;
}

// GET /api/amministrazione/documenti — archivio unico normalizzato
// filtri: area, origine, statoDoc, statoPagamento, dal, al, q
router.get('/documenti', authenticateToken, authorizeRole(...RUOLI_AMM), async (req: Request, res: Response) => {
  try {
    const { area, origine, dal, al } = req.query as Record<string, string>;
    const q = String(req.query.q || '').trim().toLowerCase();
    const statoDoc = String(req.query.statoDoc || '');
    const statoPag = String(req.query.statoPagamento || '');
    const righe = await raccogliRighe(origine);

    // Filtri applicati alla vista unificata
    let out = righe;
    if (area && area !== 'tutte') out = out.filter(r => r.area === area);
    if (dal || al) out = out.filter(r => inPeriodo(r.data, dal, al));
    if (statoDoc) out = out.filter(r => r.statoDoc === statoDoc);
    if (statoPag) out = out.filter(r => r.statoPagamento === statoPag);
    if (q) out = out.filter(r =>
      r.soggetto.toLowerCase().includes(q) || String(r.numero).toLowerCase().includes(q) ||
      (r.nota || '').toLowerCase().includes(q));
    return res.json(out.slice(0, 500));
  } catch (error: any) {
    console.error('[Amministrazione documenti] Errore:', error);
    return res.status(500).json({ message: 'Errore caricamento archivio amministrativo', error: error.message });
  }
});

// GET /api/amministrazione/conteggi — widget direzione
router.get('/conteggi', authenticateToken, authorizeRole(...RUOLI_AMM), async (_req: Request, res: Response) => {
  try {
    const adesso = new Date();
    const [fatture, ricevute] = await Promise.all([
      DocumentoFatturazione.find({ tipo: 'fattura', stato: { $nin: ['annullato'] } })
        .select('totale totaleIva importoBollo tipoDocumentoFiscale notaCreditoDiId pagamento.scadenza pagamento.stato pagamento.incassi').lean(),
      FatturaRicevuta.find().select('totale scadenzaPagamento pagamento').lean(),
    ]);
    let daIncassare = 0, scadute = 0, incassatoTot = 0, fatturatoTot = 0, ivaTot = 0, bolloTot = 0;
    // Residuo delle note di credito per fattura stornata: il da-incassare della fattura
    // originale si riduce di quanto la NC copre (storno = niente più da riscuotere)
    const residuoNcPerOrigine = new Map<string, number>();
    fatture.forEach((f: any) => {
      if (f.tipoDocumentoFiscale !== 'nota_credito') return;
      const residuoNc = Math.max(0, (f.totale || 0) - (f.pagamento?.incassi || []).reduce((s: number, i: any) => s + (i.importo || 0), 0));
      const orig = f.notaCreditoDiId ? String(f.notaCreditoDiId) : '';
      if (orig) residuoNcPerOrigine.set(orig, (residuoNcPerOrigine.get(orig) || 0) + residuoNc);
    });
    fatture.forEach((f: any) => {
      const isNC = f.tipoDocumentoFiscale === 'nota_credito';
      const incassato = (f.pagamento?.incassi || []).reduce((s: number, i: any) => s + (i.importo || 0), 0);
      if (!isNC) {
        const residuo = Math.max(0, (f.totale || 0) - incassato - (residuoNcPerOrigine.get(String(f._id)) || 0));
        daIncassare += residuo;
        incassatoTot += incassato;
        if (residuo > 0 && f.pagamento?.scadenza && new Date(f.pagamento.scadenza) < adesso) scadute++;
      }
      // Le note di credito sono tipo 'fattura' ma diminuiscono il fatturato e l'IVA
      const segno = isNC ? -1 : 1;
      fatturatoTot += segno * (f.totale || 0);
      ivaTot += segno * (f.totaleIva || 0);
      bolloTot += f.importoBollo || 0;
    });
    let daPagare = 0;
    ricevute.forEach((f: any) => {
      const pagato = (f.pagamento?.pagamenti || []).reduce((s: number, p: any) => s + (p.importo || 0), 0);
      daPagare += Math.max(0, (f.totale || 0) - pagato);
    });
    return res.json({
      daIncassare: Math.round(daIncassare * 100) / 100,
      incassato: Math.round(incassatoTot * 100) / 100,
      fatturato: Math.round(fatturatoTot * 100) / 100,
      ivaFatture: Math.round(ivaTot * 100) / 100,
      bolloFatture: Math.round(bolloTot * 100) / 100,
      daPagare: Math.round(daPagare * 100) / 100,
      fattureScadute: scadute,
      fattureRicevute: ricevute.length,
    });
  } catch (error: any) {
    return res.status(500).json({ message: 'Errore conteggi', error: error.message });
  }
});

// ─── Incassi sui documenti emessi ────────────────────────────────────────────

// PATCH /api/amministrazione/documenti-emessi/:id — trasmissione, scadenza,
// tipo fiscale (nota_credito), collegamento nota di credito
router.patch('/documenti-emessi/:id', authenticateToken, authorizeRole(...RUOLI_AMM), async (req: AuthRequest, res: Response) => {
  try {
    const doc = await DocumentoFatturazione.findById(req.params.id);
    if (!doc) return res.status(404).json({ message: 'Documento non trovato' });
    const b = req.body || {};
    if (b.dataTrasmissione !== undefined) {
      const d = b.dataTrasmissione ? new Date(b.dataTrasmissione) : undefined;
      doc.dataTrasmissione = d && !isNaN(d.getTime()) ? d : undefined;
    }
    if (b.scadenzaPagamento !== undefined) {
      const d = b.scadenzaPagamento ? new Date(b.scadenzaPagamento) : undefined;
      doc.pagamento = doc.pagamento || {};
      doc.pagamento.scadenza = d && !isNaN(d.getTime()) ? d : undefined;
    }
    if (b.tipoDocumentoFiscale && ['standard', 'nota_credito', 'acconto'].includes(b.tipoDocumentoFiscale)) {
      doc.tipoDocumentoFiscale = b.tipoDocumentoFiscale;
    }
    if (b.notaCreditoDiId && mongoose.isValidObjectId(b.notaCreditoDiId)) {
      doc.notaCreditoDiId = new mongoose.Types.ObjectId(b.notaCreditoDiId);
    }
    await doc.save();
    return res.json(doc);
  } catch (error: any) {
    return res.status(500).json({ message: 'Errore aggiornamento amministrativo', error: error.message });
  }
});

// POST /api/amministrazione/documenti-emessi/:id/incasso — registra un incasso
// (totale o acconto). Lo stato pagamento si ricalcola da solo.
router.post('/documenti-emessi/:id/incasso', authenticateToken, authorizeRole(...RUOLI_AMM), auditLog('amministrazione', 'UPDATE', req => req.params.id), async (req: AuthRequest, res: Response) => {
  try {
    const doc = await DocumentoFatturazione.findById(req.params.id);
    if (!doc) return res.status(404).json({ message: 'Documento non trovato' });
    const importo = Number(req.body?.importo);
    if (!Number.isFinite(importo) || importo <= 0 || importo > 1000000) {
      return res.status(400).json({ message: 'Importo incasso non valido' });
    }
    doc.pagamento = doc.pagamento || { stato: 'da_incassare', incassi: [] };
    doc.pagamento.incassi = doc.pagamento.incassi || [];
    doc.pagamento.incassi.push({
      data: req.body?.data ? new Date(req.body.data) : new Date(),
      importo: Math.round(importo * 100) / 100,
      metodo: String(req.body?.metodo || '').trim().slice(0, 60) || undefined,
      nota: String(req.body?.nota || '').trim().slice(0, 300) || undefined,
      registratoDa: (req as any).user?.name || undefined,
    });
    const incassato = doc.pagamento.incassi.reduce((s, i) => s + (i.importo || 0), 0);
    doc.pagamento.stato = incassato >= (doc.totale || 0) - 0.005 ? 'saldato' : 'parziale';
    await doc.save();
    return res.json(doc);
  } catch (error: any) {
    return res.status(500).json({ message: 'Errore registrazione incasso', error: error.message });
  }
});

// ─── Fatture ricevute (fornitori / professionisti generici) ──────────────────

// POST /api/amministrazione/fatture-ricevute — registrazione con allegato base64
router.post('/fatture-ricevute', authenticateToken, authorizeRole(...RUOLI_AMM), auditLog('amministrazione', 'CREATE'), async (req: AuthRequest, res: Response) => {
  try {
    const b = req.body || {};
    const nomeFornitore = String(b.fornitore?.nome || '').trim().slice(0, 160);
    const numero = String(b.numero || '').trim().slice(0, 60);
    const totale = Number(b.totale);
    if (!nomeFornitore || !numero || !Number.isFinite(totale) || totale < 0) {
      return res.status(400).json({ message: 'Obbligatori: fornitore, numero documento, totale' });
    }
    // Guardia duplicati: stesso fornitore + stesso numero
    const duplicata = await FatturaRicevuta.findOne({ 'fornitore.nome': nomeFornitore, numero });
    if (duplicata && !b.confermaDuplicato) {
      return res.status(409).json({ message: `Esiste già una fattura n. ${numero} di ${nomeFornitore} (${new Date(duplicata.data).toLocaleDateString('it-IT')})`, duplicato: true });
    }
    let allegato: any;
    if (b.allegato?.dataBase64 && b.allegato?.fileName) {
      const buf = Buffer.from(String(b.allegato.dataBase64), 'base64');
      if (buf.length > 7 * 1024 * 1024) return res.status(400).json({ message: 'Allegato troppo grande (max 7 MB)' });
      allegato = { fileName: String(b.allegato.fileName).slice(0, 200), contentType: String(b.allegato.contentType || 'application/pdf'), contenuto: buf };
    }
    const d = b.data ? new Date(b.data) : new Date();
    const scad = b.scadenzaPagamento ? new Date(b.scadenzaPagamento) : undefined;
    const doc = await FatturaRicevuta.create({
      fornitore: {
        nome: nomeFornitore,
        partitaIva: String(b.fornitore?.partitaIva || '').trim().slice(0, 20) || undefined,
        codiceFiscale: String(b.fornitore?.codiceFiscale || '').trim().slice(0, 20) || undefined,
        email: String(b.fornitore?.email || '').trim().slice(0, 120) || undefined,
      },
      numero, data: isNaN(d.getTime()) ? new Date() : d,
      imponibile: Number.isFinite(Number(b.imponibile)) ? Number(b.imponibile) : undefined,
      iva: Number.isFinite(Number(b.iva)) ? Number(b.iva) : undefined,
      totale, descrizione: String(b.descrizione || '').trim().slice(0, 500) || undefined,
      area: ['privato', 'intermediazione', 'convenzione', 'trasversale'].includes(b.area) ? b.area : 'trasversale',
      praticaTipo: ['richiesta', 'paziente', 'intermediazione', 'consegna', 'documento', 'generale'].includes(b.praticaTipo) ? b.praticaTipo : undefined,
      praticaId: b.praticaId && mongoose.isValidObjectId(String(b.praticaId)) ? new mongoose.Types.ObjectId(String(b.praticaId)) : undefined,
      praticaLabel: String(b.praticaLabel || '').trim().slice(0, 200) || undefined,
      scadenzaPagamento: scad && !isNaN(scad.getTime()) ? scad : undefined,
      pagamento: { stato: 'da_pagare', pagamenti: [] },
      allegato,
      creatoDa: (req as any).user?.name || undefined,
    });
    return res.status(201).json(doc);
  } catch (error: any) {
    return res.status(500).json({ message: 'Errore registrazione fattura ricevuta', error: error.message });
  }
});

// GET /api/amministrazione/fatture-ricevute/:id/allegato
router.get('/fatture-ricevute/:id/allegato', authenticateToken, authorizeRole(...RUOLI_AMM), async (req: Request, res: Response) => {
  try {
    const doc = await FatturaRicevuta.findById(req.params.id).select('allegato');
    if (!doc?.allegato?.contenuto) return res.status(404).json({ message: 'Allegato non trovato' });
    res.setHeader('Content-Type', doc.allegato.contentType || 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="${doc.allegato.fileName || 'allegato.pdf'}"`);
    return res.send(doc.allegato.contenuto);
  } catch (error: any) {
    return res.status(500).json({ message: 'Errore allegato', error: error.message });
  }
});

// POST /api/amministrazione/fatture-ricevute/:id/pagamento — registra pagamento
router.post('/fatture-ricevute/:id/pagamento', authenticateToken, authorizeRole(...RUOLI_AMM), auditLog('amministrazione', 'UPDATE', req => req.params.id), async (req: AuthRequest, res: Response) => {
  try {
    const doc = await FatturaRicevuta.findById(req.params.id);
    if (!doc) return res.status(404).json({ message: 'Documento non trovato' });
    const importo = Number(req.body?.importo);
    if (!Number.isFinite(importo) || importo <= 0 || importo > 1000000) {
      return res.status(400).json({ message: 'Importo pagamento non valido' });
    }
    doc.pagamento = doc.pagamento || { stato: 'da_pagare', pagamenti: [] };
    doc.pagamento.pagamenti = doc.pagamento.pagamenti || [];
    doc.pagamento.pagamenti.push({
      data: req.body?.data ? new Date(req.body.data) : new Date(),
      importo: Math.round(importo * 100) / 100,
      metodo: String(req.body?.metodo || '').trim().slice(0, 60) || undefined,
      nota: String(req.body?.nota || '').trim().slice(0, 300) || undefined,
      registratoDa: (req as any).user?.name || undefined,
    });
    const pagato = doc.pagamento.pagamenti.reduce((s, p) => s + (p.importo || 0), 0);
    doc.pagamento.stato = pagato >= (doc.totale || 0) - 0.005 ? 'pagata' : 'parziale';
    await doc.save();
    return res.json(doc);
  } catch (error: any) {
    return res.status(500).json({ message: 'Errore registrazione pagamento', error: error.message });
  }
});

// PATCH /api/amministrazione/fatture-ricevute/:id — correzione dati (no allegato)
router.patch('/fatture-ricevute/:id', authenticateToken, authorizeRole(...RUOLI_AMM), async (req: AuthRequest, res: Response) => {
  try {
    const b = req.body || {};
    const update: any = {};
    if (b.scadenzaPagamento !== undefined) {
      const d = b.scadenzaPagamento ? new Date(b.scadenzaPagamento) : undefined;
      update.scadenzaPagamento = d && !isNaN(d.getTime()) ? d : undefined;
    }
    if (b.descrizione !== undefined) update.descrizione = String(b.descrizione).trim().slice(0, 500);
    if (b.area && ['privato', 'intermediazione', 'convenzione', 'trasversale'].includes(b.area)) update.area = b.area;
    if (b.praticaLabel !== undefined) update.praticaLabel = String(b.praticaLabel).trim().slice(0, 200);
    const doc = await FatturaRicevuta.findByIdAndUpdate(req.params.id, update, { new: true }).select('-allegato.contenuto');
    if (!doc) return res.status(404).json({ message: 'Documento non trovato' });
    return res.json(doc);
  } catch (error: any) {
    return res.status(500).json({ message: 'Errore aggiornamento', error: error.message });
  }
});

// POST /api/amministrazione/documenti-emessi/:id/apri-attivita — crea lavorazione
// back office collegata al documento (verifica dati, incasso, anomalia…)
router.post('/documenti-emessi/:id/apri-attivita', authenticateToken, authorizeRole(...RUOLI_AMM), async (req: AuthRequest, res: Response) => {
  try {
    const user: any = req.user;
    const doc = await DocumentoFatturazione.findById(req.params.id).populate('patient', 'firstName lastName');
    if (!doc) return res.status(404).json({ message: 'Documento non trovato' });
    const esistente = await Attivita.findOne({ praticaId: doc._id, stato: { $nin: ['completata', 'annullata'] } }).lean();
    if (esistente) return res.json({ attivita: esistente, giaPresente: true });
    const paziente: any = doc.patient;
    const attivita = await Attivita.create({
      titolo: String(req.body?.titolo || `Verifica ${doc.numero}`).slice(0, 200),
      azioneRichiesta: String(req.body?.azioneRichiesta || '').slice(0, 2000) || undefined,
      praticaTipo: 'documento',
      praticaId: doc._id,
      praticaLabel: `${doc.numero} — ${paziente?.firstName || ''} ${paziente?.lastName || ''}`.trim(),
      area: 'organizzativa',
      priorita: ['bassa', 'normale', 'alta', 'urgente'].includes(req.body?.priorita) ? req.body.priorita : 'normale',
      scadenza: req.body?.scadenza ? new Date(req.body.scadenza) : undefined,
      autoreId: new mongoose.Types.ObjectId(user.userId || user.id),
      autoreNome: user.name || 'Utente',
      storico: [{ azione: 'creata', data: new Date(), autoreNome: user.name || 'Utente' }],
    });
    return res.status(201).json(attivita);
  } catch (error: any) {
    return res.status(500).json({ message: 'Errore creazione attività', error: error.message });
  }
});

// ─── Preparazione documenti per il commercialista ────────────────────────────
// L'esportazione non è un invio: la consegna va marcata esplicitamente.

// Buchi di numerazione sull'INTERA serie (non solo nel periodo filtrato):
// la numerazione fiscale non ammette salti, quindi il controllo deve vedere
// tutti i documenti della serie per anno e tipo. I documenti annullati
// occupano comunque il progressivo ma vengono segnalati a parte.
async function buchiNumerazione(): Promise<string[]> {
  const anomalie: string[] = [];
  const docs = await DocumentoFatturazione.find({ tipo: 'fattura' }).select('numero stato data').lean();
  const perSerie = new Map<string, { attivi: Set<number>; annullati: Set<number> }>();
  docs.forEach((d: any) => {
    const m = String(d.numero || '').match(/^(FATT(?:-CF)?)-(\d{4})-(\d+)$/);
    if (!m) return;
    const chiave = `${m[1]}-${m[2]}`;
    if (!perSerie.has(chiave)) perSerie.set(chiave, { attivi: new Set(), annullati: new Set() });
    const set = perSerie.get(chiave)!;
    if (d.stato === 'annullato') set.annullati.add(parseInt(m[3], 10));
    else set.attivi.add(parseInt(m[3], 10));
  });
  perSerie.forEach(({ attivi, annullati }, serie) => {
    const occupati = new Set([...attivi, ...annullati]);
    if (occupati.size === 0) return;
    const max = Math.max(...occupati);
    for (let n = 1; n <= max; n++) {
      if (!occupati.has(n)) anomalie.push(`Numerazione ${serie}: manca il progressivo ${String(n).padStart(5, '0')}`);
    }
    annullati.forEach(n => anomalie.push(`Numerazione ${serie}: progressivo ${String(n).padStart(5, '0')} usato da fattura annullata`));
  });
  return anomalie;
}

async function calcolaAnomalie(righe: any[]): Promise<string[]> {
  const anomalie: string[] = [];

  // 1. Buchi nella numerazione fatture — sull'intera serie, anno per anno
  anomalie.push(...(await buchiNumerazione()));

  // 2. Fatture senza codice fiscale intestatario
  righe.filter(r => r.origine === 'fattura' && r.cfMancante).forEach(r => {
    anomalie.push(`${r.numero}: intestatario senza codice fiscale (${r.soggetto})`);
  });

  // 3. Possibili duplicati REALI: solo tra documenti della stessa origine.
  // Una fattura e il preventivo da cui deriva (o viceversa) NON sono duplicati:
  // sono lo stesso affare in stati diversi, spesso con stesso soggetto e totale.
  const visti = new Map<string, string>();
  righe.filter(r => ['fattura', 'preventivo', 'nota_credito'].includes(r.origine) && r.statoDoc !== 'annullato').forEach(r => {
    const chiave = `${r.origine}|${r.soggetto}|${r.totale}|${new Date(r.data).toISOString().slice(0, 10)}`;
    if (visti.has(chiave)) anomalie.push(`Possibile duplicato: ${visti.get(chiave)} e ${r.numero} (${r.soggetto}, €${(r.totale || 0).toFixed(2)})`);
    else visti.set(chiave, r.numero);
  });

  // 4. Documenti a importo zero
  righe.filter(r => ['fattura', 'fattura_ricevuta'].includes(r.origine) && !(r.totale > 0)).forEach(r => {
    anomalie.push(`${r.numero}: totale a zero (${r.soggetto})`);
  });

  return anomalie.slice(0, 100);
}

// GET /api/amministrazione/commercialista/anteprima?dal&al&aree&origini —
// riepilogo + anomalie. aree/origini = liste CSV opzionali di selezione.
router.get('/commercialista/anteprima', authenticateToken, authorizeRole(...RUOLI_AMM), async (req: Request, res: Response) => {
  try {
    const { dal, al } = req.query as Record<string, string>;
    const aree = String(req.query.aree || '').split(',').map(s => s.trim()).filter(Boolean);
    const origini = String(req.query.origini || '').split(',').map(s => s.trim()).filter(Boolean);
    let righe = (await raccogliRighe()).filter(r => inPeriodo(r.data, dal, al));
    if (aree.length > 0) righe = righe.filter(r => aree.includes(r.area));
    if (origini.length > 0) righe = righe.filter(r => origini.includes(r.origine));
    const perOrigine: Record<string, number> = {};
    righe.forEach(r => { perOrigine[r.origine] = (perOrigine[r.origine] || 0) + 1; });
    return res.json({
      totaleDocumenti: righe.length,
      perOrigine,
      anomalie: await calcolaAnomalie(righe),
      ultimaConsegna: await ConsegnaCommercialista.findOne().sort({ preparataIl: -1 }).select('preparataIl stato periodoDal periodoAl').lean(),
    });
  } catch (error: any) {
    return res.status(500).json({ message: 'Errore anteprima', error: error.message });
  }
});

// POST /api/amministrazione/commercialista/consegne — registra una preparazione
// (non è un invio né un download: è lo snapshot di cosa è stato preparato)
router.post('/commercialista/consegne', authenticateToken, authorizeRole(...RUOLI_AMM), auditLog('amministrazione', 'CREATE'), async (req: AuthRequest, res: Response) => {
  try {
    const b = req.body || {};
    const dal = b.dal ? String(b.dal) : undefined;
    const al = b.al ? String(b.al) : undefined;
    const aree = Array.isArray(b.aree) ? b.aree.filter((a: any) => ['privato', 'intermediazione', 'convenzione', 'trasversale'].includes(a)) : [];
    const origini = Array.isArray(b.origini) ? b.origini.filter((o: any) => ['fattura', 'preventivo', 'nota_credito', 'fattura_ricevuta', 'invio', 'ritenuta'].includes(o)) : [];
    let righe = (await raccogliRighe()).filter(r => inPeriodo(r.data, dal, al));
    if (aree.length > 0) righe = righe.filter(r => aree.includes(r.area));
    if (origini.length > 0) righe = righe.filter(r => origini.includes(r.origine));
    if (righe.length === 0) return res.status(400).json({ message: 'Nessun documento nel periodo selezionato' });
    const tipologie = [...new Set(righe.map(r => r.origine))];
    const consegna = await ConsegnaCommercialista.create({
      periodoDal: dal ? new Date(dal) : undefined,
      periodoAl: al ? new Date(al) : undefined,
      tipologie,
      aree: aree.length > 0 ? aree : undefined,
      documenti: righe.map(r => ({ origine: r.origine, rifId: r.id, numero: r.numero, soggetto: r.soggetto, data: r.data, totale: r.totale, aggiornatoIl: r.aggiornatoIl, haOriginale: r.hasAllegato || ['fattura', 'preventivo', 'nota_credito'].includes(r.origine) })),
      anomalie: await calcolaAnomalie(righe),
      preparataDa: (req as any).user?.name || undefined,
      note: String(b.note || '').trim().slice(0, 1000) || undefined,
    });
    return res.status(201).json(consegna);
  } catch (error: any) {
    return res.status(500).json({ message: 'Errore registrazione preparazione', error: error.message });
  }
});

// GET /api/amministrazione/commercialista/consegne — registro consegne.
// Ogni voce porta `nuoviDopo`: quanti documenti dello stesso periodo/aree/tipi
// sono stati creati DOPO la preparazione (il pacchetto va rigenerato).
router.get('/commercialista/consegne', authenticateToken, authorizeRole(...RUOLI_AMM), async (_req: Request, res: Response) => {
  try {
    const consegne = await ConsegnaCommercialista.find().select('-documenti').sort({ preparataIl: -1 }).limit(50).lean();
    if (consegne.length === 0) return res.json(consegne);
    const righe = await raccogliRighe();
    const conNuovi = consegne.map((c: any) => {
      const dal = c.periodoDal ? c.periodoDal.toISOString().slice(0, 10) : undefined;
      const al = c.periodoAl ? c.periodoAl.toISOString().slice(0, 10) : undefined;
      const nuoviDopo = righe.filter(r =>
        (!c.aree?.length || c.aree.includes(r.area)) &&
        (c.tipologie || []).includes(r.origine) &&
        inPeriodo(r.data, dal, al) &&
        r.creatoIl && new Date(r.creatoIl) > new Date(c.preparataIl)
      ).length;
      return { ...c, nuoviDopo };
    });
    return res.json(conNuovi);
  } catch (error: any) {
    return res.status(500).json({ message: 'Errore caricamento consegne', error: error.message });
  }
});

// PATCH /api/amministrazione/commercialista/consegne/:id — marca consegna/verifica
router.patch('/commercialista/consegne/:id', authenticateToken, authorizeRole(...RUOLI_AMM), auditLog('amministrazione', 'UPDATE', req => req.params.id), async (req: AuthRequest, res: Response) => {
  try {
    const consegna = await ConsegnaCommercialista.findById(req.params.id);
    if (!consegna) return res.status(404).json({ message: 'Consegna non trovata' });
    const stato = String(req.body?.stato || '');
    if (!['consegnata', 'verificata'].includes(stato)) {
      return res.status(400).json({ message: 'Stato non valido (consegnata | verificata)' });
    }
    consegna.stato = stato as any;
    if (stato === 'consegnata') {
      consegna.consegnataIl = new Date();
      consegna.consegnataDa = (req as any).user?.name || undefined;
      consegna.modalitaConsegna = String(req.body?.modalitaConsegna || '').trim().slice(0, 120) || undefined;
    }
    await consegna.save();
    return res.json(consegna);
  } catch (error: any) {
    return res.status(500).json({ message: 'Errore aggiornamento consegna', error: error.message });
  }
});

// GET /api/amministrazione/commercialista/consegne/:id/differenze — documenti
// aggiunti o modificati DOPO questa preparazione (stesso periodo)
router.get('/commercialista/consegne/:id/differenze', authenticateToken, authorizeRole(...RUOLI_AMM), async (req: Request, res: Response) => {
  try {
    const consegna = await ConsegnaCommercialista.findById(req.params.id);
    if (!consegna) return res.status(404).json({ message: 'Consegna non trovata' });
    const dal = consegna.periodoDal ? consegna.periodoDal.toISOString() : undefined;
    const al = consegna.periodoAl ? consegna.periodoAl.toISOString() : undefined;
    const righe = (await raccogliRighe()).filter(r => inPeriodo(r.data, dal, al));
    const snapshot = new Map(consegna.documenti.map(d => [d.rifId, d]));
    const nuovi: any[] = [];
    const modificati: any[] = [];
    righe.forEach(r => {
      const s = snapshot.get(r.id);
      if (!s) { if (r.creatoIl && new Date(r.creatoIl) > consegna.preparataIl) nuovi.push(r); }
      else if (r.aggiornatoIl && s.aggiornatoIl && new Date(r.aggiornatoIl) > new Date(s.aggiornatoIl)) modificati.push(r);
    });
    return res.json({ nuovi: nuovi.slice(0, 100), modificati: modificati.slice(0, 100) });
  } catch (error: any) {
    return res.status(500).json({ message: 'Errore confronto consegna', error: error.message });
  }
});

// ─── Pacchetto ZIP condiviso (amministrazione + accesso commercialista) ──────
// Contiene: INDICE dei documenti, LEGGIMI con stato consegna e gli ORIGINALI
// disponibili (PDF rigenerati dei documenti emessi, allegati fornitori,
// PDF delle ritenute). I documenti senza originale sono marcati nell'indice.
async function costruisciPacchetto(consegna: any): Promise<{ zip: Buffer; indice: string; inclusi: number; mancanti: number }> {
  const entries: ZipEntry[] = [];
  const righeIndice: string[] = [];
  const escCsv = (v: any) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const slug = (s: string) => s.replace(/[^\w.-]+/g, '_').slice(0, 80);
  let inclusi = 0, mancanti = 0;

  for (const d of consegna.documenti || []) {
    let fileName = '';
    try {
      if (['fattura', 'preventivo', 'nota_credito'].includes(d.origine)) {
        const doc = await DocumentoFatturazione.findById(d.rifId)
          .populate('patient', 'firstName lastName codiceFiscale address email').lean();
        if (doc) {
          const buf = await generaDocumentoPDF(doc);
          fileName = `documenti/${d.origine === 'fattura' ? 'fatture-emesse' : d.origine === 'nota_credito' ? 'note-credito' : 'preventivi'}/${slug(d.numero)}.pdf`;
          entries.push({ name: fileName, data: buf });
        }
      } else if (d.origine === 'fattura_ricevuta') {
        const doc = await FatturaRicevuta.findById(d.rifId).select('allegato numero').lean() as any;
        if (doc?.allegato?.contenuto) {
          const ext = (doc.allegato.fileName || 'doc.pdf').split('.').pop() || 'pdf';
          fileName = `documenti/fatture-ricevute/${slug(d.numero)}_${slug(d.soggetto)}.${ext}`;
          entries.push({ name: fileName, data: doc.allegato.contenuto });
        }
      } else if (d.origine === 'ritenuta') {
        const doc = await RitenutaAcconto.findById(d.rifId).lean();
        if (doc) {
          const buf = await generaRitenutaPDF(doc as any);
          fileName = `documenti/ritenute/${slug(d.numero)}_${slug(d.soggetto)}.pdf`;
          entries.push({ name: fileName, data: buf });
        }
      }
    } catch (e) {
      console.error(`[Pacchetto commercialista] Errore documento ${d.rifId}:`, e);
    }
    if (fileName) inclusi++; else mancanti++;
    righeIndice.push(
      [d.origine, d.numero, d.soggetto, d.data ? new Date(d.data).toLocaleDateString('it-IT') : '', (d.totale ?? '').toString().replace('.', ','), fileName || 'ORIGINALE NON DISPONIBILE']
        .map(escCsv).join(';'));
  }

  const indice = '"origine";"numero";"soggetto";"data";"totale";"file_nel_pacchetto"\r\n' + righeIndice.join('\r\n');
  entries.unshift(
    { name: '00-LEGGIMI.txt', data: Buffer.from(
      `PACCHETTO DOCUMENTALE COMMERCIALISTA — Abbraccio Cure Domiciliari\r\n` +
      `Periodo: ${consegna.periodoDal ? new Date(consegna.periodoDal).toLocaleDateString('it-IT') : '—'} → ${consegna.periodoAl ? new Date(consegna.periodoAl).toLocaleDateString('it-IT') : '—'}\r\n` +
      `Preparato il: ${new Date(consegna.preparataIl).toLocaleString('it-IT')}${consegna.preparataDa ? ` da ${consegna.preparataDa}` : ''}\r\n` +
      `Documenti in indice: ${(consegna.documenti || []).length} · originali inclusi: ${inclusi} · senza originale: ${mancanti}\r\n` +
      `Anomalie rilevate in preparazione: ${(consegna.anomalie || []).length}\r\n` +
      `L'indice completo è in 00-INDICE.csv. La consegna effettiva va confermata nel gestionale.\r\n`, 'utf8') },
    { name: '00-INDICE.csv', data: Buffer.from('﻿' + indice, 'utf8') },
  );
  return { zip: buildZip(entries), indice, inclusi, mancanti };
}

// GET /api/amministrazione/commercialista/consegne/:id/pacchetto — scarica lo
// ZIP. Il download viene registrato (scaricata ≠ consegnata).
router.get('/commercialista/consegne/:id/pacchetto', authenticateToken, authorizeRole(...RUOLI_AMM), async (req: AuthRequest, res: Response) => {
  try {
    const consegna = await ConsegnaCommercialista.findById(req.params.id);
    if (!consegna) return res.status(404).json({ message: 'Consegna non trovata' });
    const { zip } = await costruisciPacchetto(consegna);
    consegna.scaricataIl = new Date();
    consegna.scaricataDa = (req as any).user?.name || undefined;
    if (consegna.stato === 'preparata') consegna.stato = 'scaricata';
    await consegna.save();
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', `attachment; filename="pacchetto-commercialista-${consegna._id}.zip"`);
    return res.send(zip);
  } catch (error: any) {
    console.error('[Pacchetto commercialista] Errore:', error);
    return res.status(500).json({ message: 'Errore generazione pacchetto', error: error.message });
  }
});

// GET /api/amministrazione/commercialista/consegne/:id/csv — riepilogo CSV
// (formato base concordabile col commercialista; i PDF restano scaricabili
// dalle gestioni dedicate o dagli allegati)
router.get('/commercialista/consegne/:id/csv', authenticateToken, authorizeRole(...RUOLI_AMM), async (req: Request, res: Response) => {
  try {
    const consegna = await ConsegnaCommercialista.findById(req.params.id).lean();
    if (!consegna) return res.status(404).json({ message: 'Consegna non trovata' });
    const escCsv = (v: any) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const righe = consegna.documenti.map(d =>
      [d.origine, d.numero, d.soggetto, d.data ? new Date(d.data).toLocaleDateString('it-IT') : '', (d.totale ?? '').toString().replace('.', ',')]
        .map(escCsv).join(';'));
    const csv = ['"origine";"numero";"soggetto";"data";"totale"', ...righe].join('\r\n');
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="commercialista-${consegna._id}.csv"`);
    return res.send('﻿' + csv);
  } catch (error: any) {
    return res.status(500).json({ message: 'Errore esportazione CSV', error: error.message });
  }
});

// ═══ GET /api/amministrazione/controlli — verifiche back office ════════════
// Aggrega i controlli trasversali: ogni segnalazione può diventare una
// lavorazione (Attivita) con responsabile, scadenza ed esito.
router.get('/controlli', authenticateToken, authorizeRole(...RUOLI_AMM), async (_req: Request, res: Response) => {
  try {
    const adesso = new Date();
    const setteGiorniFa = new Date(adesso.getTime() - 7 * 86400000);
    const righe = await raccogliRighe();

    const scad = (d?: any) => d && new Date(d) < adesso;

    const controlli = {
      // 1. Fatture emesse senza codice fiscale intestatario
      cfMancanti: righe.filter(r => r.origine === 'fattura' && (r as any).cfMancante)
        .map(r => ({ id: r.id, titolo: `${r.numero} — ${r.soggetto}`, dettaglio: 'Fattura senza codice fiscale intestatario', praticaTipo: 'documento', praticaId: r.id })),

      // 2. Incassi scaduti non saldati
      incassiScaduti: righe.filter(r => r.origine === 'fattura' && scad(r.scadenzaPagamento) && r.statoPagamento !== 'saldato')
        .map(r => ({ id: r.id, titolo: `${r.numero} — ${r.soggetto}`, dettaglio: `Scaduto il ${new Date(r.scadenzaPagamento!).toLocaleDateString('it-IT')} · residuo €${((r.totale || 0) - (r.incassato || 0)).toFixed(2)}`, praticaTipo: 'documento', praticaId: r.id })),

      // 3. Pagamenti fornitori scaduti
      pagamentiScaduti: righe.filter(r => r.origine === 'fattura_ricevuta' && scad(r.scadenzaPagamento) && r.statoPagamento !== 'pagata')
        .map(r => ({ id: r.id, titolo: `${r.numero} — ${r.soggetto}`, dettaglio: `Scaduto il ${new Date(r.scadenzaPagamento!).toLocaleDateString('it-IT')} · residuo €${((r.totale || 0) - (r.pagato || 0)).toFixed(2)}`, praticaTipo: 'documento', praticaId: r.id })),

      // 4. Preventivi inviati senza esito da oltre 7 giorni
      inviiSenzaEsito: righe.filter(r => r.origine === 'invio' && r.statoDoc === 'inviato' && new Date(r.data) < setteGiorniFa)
        .map(r => ({ id: r.id, titolo: `${r.numero} — ${r.soggetto}`, dettaglio: `Inviato il ${new Date(r.data).toLocaleDateString('it-IT')} senza riscontro`, praticaTipo: 'documento', praticaId: r.id })),

      // 5. Preparazioni commercialista registrate ma mai consegnate
      consegneDaConsegnare: (await ConsegnaCommercialista.find({ stato: { $in: ['preparata', 'scaricata'] } }).select('-documenti').sort({ preparataIl: -1 }).lean())
        .map((c: any) => ({ id: String(c._id), titolo: `Preparazione ${new Date(c.preparataIl).toLocaleDateString('it-IT')}`, dettaglio: `${(c.tipologie || []).length} tipologie · in attesa di consegna`, praticaTipo: 'documento', praticaId: String(c._id) })),

      // 6. Lavorazioni back office scadute
      lavorazioniScadute: (await Attivita.find({ area: 'organizzativa', stato: { $nin: ['completata', 'annullata'] }, scadenza: { $lt: adesso } }).sort({ scadenza: 1 }).limit(50).lean())
        .map((a: any) => ({ id: String(a._id), titolo: a.titolo, dettaglio: `Scaduta il ${new Date(a.scadenza).toLocaleDateString('it-IT')} · ${a.responsabileNome || 'senza responsabile'}`, praticaTipo: a.praticaTipo, praticaId: a.praticaId ? String(a.praticaId) : undefined })),

      // 7. Buchi di numerazione — sull'intera serie (anno + tipo + stato)
      buchiNumerazione: (await buchiNumerazione()).slice(0, 50)
        .map(msg => ({ id: `buco-${msg}`, titolo: msg, dettaglio: 'La numerazione fiscale non ammette progressivi mancanti', praticaTipo: undefined, praticaId: undefined })),
    };

    // Annotazione anti-doppio lavoro: per ogni segnalazione con pratica reale,
    // indica se esiste già una lavorazione APERTA collegata (stesso oggetto).
    const riferimenti = new Set<string>();
    Object.values(controlli).forEach(arr => (arr as any[]).forEach(it => {
      if (it.praticaId && mongoose.isValidObjectId(it.praticaId)) riferimenti.add(it.praticaId);
    }));
    const aperte = await Attivita.find({
      praticaId: { $in: [...riferimenti].map(id => new mongoose.Types.ObjectId(id)) },
      stato: { $nin: ['completata', 'annullata'] },
    }).select('praticaId praticaTipo titolo responsabileNome scadenza stato').lean();
    const mappaAperte = new Map(aperte.map((a: any) => [String(a.praticaId), a]));
    Object.values(controlli).forEach(arr => (arr as any[]).forEach(it => {
      const a = it.praticaId ? mappaAperte.get(it.praticaId) : undefined;
      if (a) it.attivitaAperta = { id: String(a._id), titolo: a.titolo, responsabile: a.responsabileNome, scadenza: a.scadenza, stato: a.stato };
    }));

    const totale = Object.values(controlli).reduce((s, arr) => s + arr.length, 0);
    return res.json({ totale, ...controlli });
  } catch (error: any) {
    return res.status(500).json({ message: 'Errore controlli amministrazione', error: error.message });
  }
});

// ═══ POST /api/amministrazione/controlli/apri-attivita — da segnalazione ═══
// a lavorazione: il controllo diventa un compito con responsabile e scadenza.
router.post('/controlli/apri-attivita', authenticateToken, authorizeRole(...RUOLI_AMM), async (req: AuthRequest, res: Response) => {
  try {
    const user: any = req.user;
    const b = req.body || {};
    const titolo = String(b.titolo || '').trim().slice(0, 200);
    if (!titolo) return res.status(400).json({ message: 'Titolo obbligatorio' });

    // Anti-duplicazione: se sulla stessa pratica esiste già una lavorazione
    // aperta, la segnalazione si collega a quella invece di crearne una copia.
    if (b.praticaId && mongoose.isValidObjectId(String(b.praticaId))) {
      const esistente = await Attivita.findOne({
        praticaId: new mongoose.Types.ObjectId(String(b.praticaId)),
        stato: { $nin: ['completata', 'annullata'] },
      }).lean();
      if (esistente) {
        return res.json({ attivita: esistente, giaPresente: true });
      }
    }

    const attivita = await Attivita.create({
      titolo,
      azioneRichiesta: String(b.dettaglio || '').slice(0, 2000) || undefined,
      praticaTipo: ['documento', 'richiesta', 'paziente', 'consegna', 'intermediazione'].includes(b.praticaTipo) ? b.praticaTipo : 'documento',
      praticaId: b.praticaId && mongoose.isValidObjectId(String(b.praticaId)) ? new mongoose.Types.ObjectId(String(b.praticaId)) : undefined,
      praticaLabel: String(b.titolo || '').slice(0, 200),
      area: 'organizzativa',
      priorita: ['bassa', 'normale', 'alta', 'urgente'].includes(b.priorita) ? b.priorita : 'normale',
      scadenza: b.scadenza ? new Date(b.scadenza) : undefined,
      stato: 'da_prendere',
      autoreId: new mongoose.Types.ObjectId(user.userId || user.id),
      autoreNome: user.name || 'Utente',
      storico: [{ azione: 'creata', data: new Date(), autoreNome: user.name || 'Utente', nota: 'da controllo back office' }],
    });
    return res.status(201).json(attivita);
  } catch (error: any) {
    return res.status(500).json({ message: 'Errore creazione attività', error: error.message });
  }
});

export default router;
