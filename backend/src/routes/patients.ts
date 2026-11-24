import { Router, Request, Response } from 'express';
import { Types } from 'mongoose';
import Patient from '../models/Patient';
import { authenticateToken } from '../middleware/auth';
import { authorizeRole } from '../middleware/roles';
import { auditLog } from '../middleware/audit';
import { encrypt, hashForSearch } from '../utils/encryption';
import { calcolaCodiceFiscale } from '../utils/codiceFiscale';
import DocumentoFatturazione from '../models/DocumentoFatturazione';
import ContrattoPaziente from '../models/ContrattoPaziente';
import WorkPlan from '../models/WorkPlan';
import ConsensoGDPR from '../models/ConsensoGDPR';
import ConsensoPrestazioneSanitaria from '../models/ConsensoPrestazioneSanitaria';
import RichiestaPrenotazione from '../models/RichiestaPrenotazione';
import SchedaServizio from '../models/SchedaServizio';
import Attivita from '../models/Attivita';
import PatientDocument from '../models/PatientDocument';
import BadanteIntermediazione from '../models/BadanteIntermediazione';
import { generaNumero } from './badantiIntermediazione';

const router = Router();

router.use(authenticateToken);

router.get('/', auditLog('patients', 'READ'), async (req: Request, res: Response) => {
  try {
    const { tipo, page, limit, search, cf } = req.query;
    const filter: any = {};
    if (cf && typeof cf === 'string' && cf.trim()) filter.codiceFiscaleHash = hashForSearch(cf.trim().toUpperCase());
    if (tipo === 'privato') {
      filter.tipoGestione = 'privato';
      // I pazienti "Intermediazioni" (intermediazione badanti) non fanno più parte dell'area privata
      filter.categoriaPrivata = { $ne: 'intermediazione_badanti' };
    } else if (tipo === 'convenzione') {
      filter.tipoGestione = 'convenzione';
    } else if (tipo === 'consulenza') {
      // Pazienti dell'area Intermediazioni: nuovi con tipoGestione dedicato
      // e storici marcati come intermediazione_badanti
      filter.$or = [
        { tipoGestione: 'consulenza' },
        { tipoGestione: 'privato', categoriaPrivata: 'intermediazione_badanti' },
      ];
    }
    if (req.query.categoriaPrivata && tipo !== 'consulenza' && req.query.categoriaPrivata !== 'intermediazione_badanti') {
      filter.categoriaPrivata = req.query.categoriaPrivata;
    }
    if (req.query.categoriaPrivata) filter.categoriaPrivata = req.query.categoriaPrivata;
    // Ricerca per nome/cognome se passato
    if (search && typeof search === 'string' && search.trim()) {
      const regex = new RegExp(search.trim(), 'i');
      filter.$or = [{ firstName: regex }, { lastName: regex }];
    }
    // Paginazione opzionale — senza page/limit si restituisce tutto (retrocompatibile)
    if (page !== undefined && limit !== undefined) {
      const pageNum = Math.max(1, parseInt(page as string, 10) || 1);
      const limitNum = Math.min(100, Math.max(1, parseInt(limit as string, 10) || 20));
      const skip = (pageNum - 1) * limitNum;
      const [patients, total] = await Promise.all([
        Patient.find(filter).sort({ lastName: 1, firstName: 1 }).skip(skip).limit(limitNum)
          .populate('pazienteCollegato', 'firstName lastName'),
        Patient.countDocuments(filter),
      ]);
      return res.json({ data: patients, total, page: pageNum, limit: limitNum, pages: Math.ceil(total / limitNum) });
    }
    const patients = await Patient.find(filter).sort({ lastName: 1, firstName: 1 })
      .populate('pazienteCollegato', 'firstName lastName');
    return res.json(patients);
  } catch (error) {
    return res.status(500).json({ message: 'Errore nel recupero dei pazienti', error });
  }
});

// GET /elenco — elenco leggero _id+nome per tendine/selettori (nessun campo cifrato)
router.get('/elenco', async (req: Request, res: Response) => {
  try {
    const { tipo } = req.query;
    const filter: any = {};
    if (tipo === 'privato') {
      filter.tipoGestione = 'privato';
      filter.categoriaPrivata = { $ne: 'intermediazione_badanti' };
    } else if (tipo === 'convenzione') {
      filter.tipoGestione = 'convenzione';
    } else if (tipo === 'consulenza') {
      filter.$or = [
        { tipoGestione: 'consulenza' },
        { tipoGestione: 'privato', categoriaPrivata: 'intermediazione_badanti' },
      ];
    }
    const pazienti = await Patient.find(filter)
      .select('firstName lastName')
      .sort({ lastName: 1, firstName: 1 })
      .lean();
    return res.json(pazienti);
  } catch (error) {
    return res.status(500).json({ message: 'Errore nel recupero elenco pazienti', error });
  }
});

router.post('/', authorizeRole('admin', 'coordinator'), auditLog('patients', 'CREATE'), async (req: Request, res: Response) => {
  const { firstName, lastName, birthDate, address, assistanceNeeds, codiceFiscale, tipoGestione, categoriaPrivata, siat } = req.body;

  if (!firstName?.trim() || !lastName?.trim() || !birthDate || !address?.trim() || !assistanceNeeds?.trim()) {
    return res.status(400).json({ message: 'I campi firstName, lastName, birthDate, address e assistanceNeeds sono obbligatori' });
  }
  if (!req.body.contactPhone?.trim() || !req.body.email?.trim()) {
    return res.status(400).json({ message: 'I campi contactPhone ed email sono obbligatori' });
  }

  // CF: se non fornito, prova a calcolarlo dai dati di nascita
  let cfFinale = codiceFiscale?.trim().toUpperCase() || '';
  let cfCalcolato = false;
  if (!cfFinale) {
    const r = calcolaCodiceFiscale({
      nome: firstName, cognome: lastName, nascita: birthDate,
      sesso: req.body.sesso, comune: req.body.luogoNascita,
      provincia: req.body.provinciaNascita, statoEstero: req.body.statoNascita,
    });
    if (r.codice) { cfFinale = r.codice; cfCalcolato = true; }
  }
  if (!cfFinale) {
    return res.status(400).json({ message: 'Codice fiscale mancante: inserirlo a mano oppure compilare sesso e luogo/stato di nascita per calcolarlo' });
  }

  try {
    const patient = await Patient.create({
      firstName: firstName.trim(),
      lastName: lastName.trim(),
      birthDate,
      address: address.trim(),
      assistanceNeeds: assistanceNeeds.trim(),
      contactPhone: req.body.contactPhone?.trim(),
      email: req.body.email?.trim(),
      codiceFiscale: cfFinale,
      codiceFiscaleCalcolato: cfCalcolato,
      codiceFiscaleCalcolatoIl: cfCalcolato ? new Date() : undefined,
      sesso: ['M', 'F'].includes(req.body.sesso) ? req.body.sesso : undefined,
      luogoNascita: req.body.luogoNascita?.trim() || undefined,
      provinciaNascita: req.body.provinciaNascita?.trim().toUpperCase() || undefined,
      statoNascita: req.body.statoNascita?.trim() || undefined,
      ruoloContatto: req.body.ruoloContatto === 'caregiver' ? 'caregiver' : 'paziente',
      pazienteCollegato: req.body.ruoloContatto === 'caregiver' && Types.ObjectId.isValid(req.body.pazienteCollegato || '') ? req.body.pazienteCollegato : undefined,
      tipoGestione: ['privato', 'convenzione', 'consulenza'].includes(tipoGestione) ? tipoGestione : 'privato',
      categoriaPrivata: tipoGestione === 'consulenza' ? 'intermediazione_badanti' : (tipoGestione === 'convenzione' ? undefined : (categoriaPrivata || undefined)),
      inAccettazione: req.body.inAccettazione === true,
      inAttesaConferma: req.body.inAttesaConferma === true,
      attesaConfermaIl: req.body.inAttesaConferma === true ? new Date() : undefined,
      terminato: req.body.terminato === true,
      terminatoIl: req.body.terminato === true ? new Date() : undefined,
      siat: siat || undefined,
    });
    return res.status(201).json(patient);
  } catch (error) {
    return res.status(400).json({ message: 'Errore nella creazione del paziente', error });
  }
});

// POST /api/patients/import-siat - Importa pazienti in convenzione da CSV SIAT
router.post('/import-siat', authorizeRole('admin', 'coordinator'), auditLog('patients', 'CREATE'), async (req: Request, res: Response) => {
  try {
    const { pazienti, nomeFile } = req.body as {
      pazienti: Array<{
        firstName: string;
        lastName: string;
        birthDate: string;
        address: string;
        codiceFiscale?: string;
        contactPhone?: string;
        npi?: string;
        codiceAutorizzazione?: string;
        codicePrestazione?: string;
        tipologiaCura?: string;
        dataAutorizzazione?: string;
        dataScadenzaAutorizzazione?: string;
        distretto?: string;
        asl?: string;
        uvm?: string;
        medicoReferente?: string;
        note?: string;
      }>;
      nomeFile: string;
    };

    if (!Array.isArray(pazienti) || pazienti.length === 0) {
      return res.status(400).json({ message: 'Nessun paziente nel payload' });
    }

    const risultati = { creati: 0, aggiornati: 0, errori: [] as string[] };
    const dataImport = new Date();

    for (const p of pazienti) {
      try {
        if (!p.firstName || !p.lastName || !p.birthDate || !p.address) {
          risultati.errori.push(`Riga saltata: dati obbligatori mancanti per ${p.firstName} ${p.lastName}`);
          continue;
        }

        const siatData = {
          npi: p.npi,
          codiceAutorizzazione: p.codiceAutorizzazione,
          codicePrestazione: p.codicePrestazione,
          tipologiaCura: p.tipologiaCura,
          dataAutorizzazione: p.dataAutorizzazione ? new Date(p.dataAutorizzazione) : undefined,
          dataScadenzaAutorizzazione: p.dataScadenzaAutorizzazione ? new Date(p.dataScadenzaAutorizzazione) : undefined,
          distretto: p.distretto,
          asl: p.asl,
          uvm: p.uvm,
          medicoReferente: p.medicoReferente,
          note: p.note,
          importatoDa: nomeFile,
          importatoIl: dataImport,
        };

        // Cerca per codice fiscale hash o nome+data nascita
        const filtroEsistente: any = p.codiceFiscale
          ? { codiceFiscaleHash: hashForSearch(p.codiceFiscale.toUpperCase().trim()) }
          : { firstName: { $regex: p.firstName, $options: 'i' }, lastName: { $regex: p.lastName, $options: 'i' } };

        const esistente = await Patient.findOne(filtroEsistente);

        if (esistente) {
          await Patient.findByIdAndUpdate(esistente._id, {
            tipoGestione: 'convenzione',
            siat: siatData,
          });
          risultati.aggiornati++;
        } else {
          await Patient.create({
            firstName: p.firstName.trim(),
            lastName: p.lastName.trim(),
            birthDate: new Date(p.birthDate),
            address: p.address.trim(),
            assistanceNeeds: p.tipologiaCura || 'Convenzione SIAT',
            contactPhone: p.contactPhone?.trim(),
            codiceFiscale: p.codiceFiscale?.toUpperCase(),
            tipoGestione: 'convenzione',
            siat: siatData,
          });
          risultati.creati++;
        }
      } catch (err: any) {
        risultati.errori.push(`Errore per ${p.firstName} ${p.lastName}: ${err.message}`);
      }
    }

    return res.status(201).json({
      message: `Import completato: ${risultati.creati} creati, ${risultati.aggiornati} aggiornati`,
      ...risultati,
    });
  } catch (error: any) {
    return res.status(500).json({ message: 'Errore import SIAT', error: error?.message });
  }
});

// ─────────────────────────────────────────────────────────────────────────────
// GET /api/patients/scadenze-pai
// Restituisce pazienti SIAT con PAI in scadenza entro 7 giorni (o già scaduto)
// il cui alert non sia stato ancora chiuso (alertPaiVisto assente),
// oppure in scadenza da meno di 48h rispetto all'ultima chiusura (riapertura automatica)
// ─────────────────────────────────────────────────────────────────────────────
router.get('/scadenze-pai', authorizeRole('admin', 'coordinator', 'direttore'), async (req: Request, res: Response) => {
  try {
    const oggi = new Date();
    const tra7giorni = new Date(oggi.getTime() + 7 * 24 * 60 * 60 * 1000);

    // Pazienti SIAT con scadenza entro 7 giorni o già scaduta
    const pazienti = await Patient.find({
      tipoGestione: 'convenzione',
      'siat.dataScadenzaAutorizzazione': { $lte: tra7giorni },
    })
      .select('firstName lastName address siat.dataScadenzaAutorizzazione siat.tipologiaCura siat.npi siat.asl siat.distretto alertPaiVisto')
      .sort({ 'siat.dataScadenzaAutorizzazione': 1 });

    // Filtra: includi solo quelli con alert non ancora visto (o riscaduto dopo chiusura)
    const daAlertare = pazienti.filter(p => {
      const scadenza = p.siat?.dataScadenzaAutorizzazione;
      if (!scadenza) return false;

      // Se l'alert è già stato chiuso, riapri solo se la scadenza è già passata
      // e la chiusura è avvenuta prima della scadenza effettiva
      if (p.alertPaiVisto?.vistoIl) {
        const vistoIl = new Date(p.alertPaiVisto.vistoIl);
        const scadenzaDate = new Date(scadenza);
        // Se la scadenza è già passata E la chiusura era antecedente alla scadenza → riapri
        if (scadenzaDate < oggi && vistoIl < scadenzaDate) return true;
        // Altrimenti l'alert è già stato gestito
        return false;
      }
      return true;
    });

    return res.json(daAlertare);
  } catch (error) {
    return res.status(500).json({ message: 'Errore recupero scadenze PAI', error });
  }
});

// ─────────────────────────────────────────────────────────────────────────────
// GET /api/patients/nuovi-accettati
// Restituisce pazienti che hanno accettato (firma preventivo / attivazione piano)
// il cui alert dashboard non sia stato ancora chiuso dopo l'ultima accettazione
// ─────────────────────────────────────────────────────────────────────────────
router.get('/nuovi-accettati', authorizeRole('admin', 'coordinator', 'direttore'), async (req: Request, res: Response) => {
  try {
    const { tipo } = req.query;
    const filter: any = {
      accettatoIl: { $exists: true, $ne: null },
      terminato: { $ne: true },
    };
    if (tipo === 'convenzione') {
      filter.tipoGestione = 'convenzione';
    } else if (tipo === 'consulenza') {
      filter.$or = [
        { tipoGestione: 'consulenza' },
        { categoriaPrivata: 'intermediazione_badanti' },
      ];
    } else if (tipo === 'privato') {
      filter.$or = [{ tipoGestione: 'privato' }, { tipoGestione: { $exists: false } }];
      filter.categoriaPrivata = { $ne: 'intermediazione_badanti' };
    }
    const pazienti = await Patient.find(filter)
      .select('firstName lastName accettatoIl alertAccettazioneVisto categoriaPrivata')
      .sort({ accettatoIl: -1 });

    const daAlertare = pazienti.filter(p => {
      if (!p.accettatoIl) return false;
      const vistoIl = p.alertAccettazioneVisto?.vistoIl;
      // Alert già gestito dopo l'ultima accettazione → non mostrare
      if (vistoIl && new Date(vistoIl) >= new Date(p.accettatoIl)) return false;
      return true;
    });

    return res.json(daAlertare);
  } catch (error) {
    return res.status(500).json({ message: 'Errore recupero nuovi accettati', error });
  }
});

// ─────────────────────────────────────────────────────────────────────────────
// PATCH /api/patients/:id - Modifica dati anagrafici/indirizzo/contatti paziente
// ─────────────────────────────────────────────────────────────────────────────
router.patch('/:id', authorizeRole('admin', 'coordinator'), auditLog('patients', 'UPDATE', req => req.params.id), async (req: Request, res: Response) => {
  try {
    const patient = await Patient.findById(req.params.id);
    if (!patient) return res.status(404).json({ message: 'Paziente non trovato' });

    const {
      firstName, lastName, birthDate, address, assistanceNeeds,
      contactPhone, email, codiceFiscale, categoriaPrivata, tipoGestione, inAccettazione, inAttesaConferma, terminato, accetta,
    } = req.body;

    if (firstName !== undefined) patient.firstName = firstName.trim();
    if (lastName !== undefined) patient.lastName = lastName.trim();
    if (birthDate !== undefined) patient.birthDate = new Date(birthDate);
    if (address !== undefined) patient.address = address.trim();
    if (assistanceNeeds !== undefined) patient.assistanceNeeds = assistanceNeeds.trim();
    if (contactPhone !== undefined) patient.contactPhone = contactPhone?.trim() || undefined;
    if (email !== undefined) patient.email = email?.trim() || undefined;
    if (req.body.sesso !== undefined) patient.sesso = ['M', 'F'].includes(req.body.sesso) ? req.body.sesso : undefined;
    if (req.body.luogoNascita !== undefined) patient.luogoNascita = req.body.luogoNascita?.trim() || undefined;
    if (req.body.provinciaNascita !== undefined) patient.provinciaNascita = req.body.provinciaNascita?.trim().toUpperCase() || undefined;
    if (req.body.statoNascita !== undefined) patient.statoNascita = req.body.statoNascita?.trim() || undefined;
    if (codiceFiscale !== undefined || req.body.generaCF === true) {
      let cfV = codiceFiscale?.trim().toUpperCase() || '';
      if (!cfV || req.body.generaCF === true) {
        // CF assente o rigenerazione richiesta: prova a calcolarlo dai dati di nascita
        const r = calcolaCodiceFiscale({
          nome: patient.firstName, cognome: patient.lastName, nascita: patient.birthDate,
          sesso: patient.sesso, comune: patient.luogoNascita,
          provincia: patient.provinciaNascita, statoEstero: patient.statoNascita,
        });
        if (r.codice) {
          patient.codiceFiscale = r.codice;
          patient.codiceFiscaleCalcolato = true;
          patient.codiceFiscaleCalcolatoIl = new Date();
        } else if (!cfV) {
          patient.codiceFiscale = undefined;
          patient.codiceFiscaleCalcolato = false;
        } else {
          patient.codiceFiscale = cfV;
          patient.codiceFiscaleCalcolato = false;
        }
      } else {
        // CF inserito a mano: segna "calcolato" solo se coincide col valore generato
        const r = calcolaCodiceFiscale({
          nome: patient.firstName, cognome: patient.lastName, nascita: patient.birthDate,
          sesso: patient.sesso, comune: patient.luogoNascita,
          provincia: patient.provinciaNascita, statoEstero: patient.statoNascita,
        });
        patient.codiceFiscale = cfV;
        patient.codiceFiscaleCalcolato = r.codice === cfV;
        patient.codiceFiscaleCalcolatoIl = patient.codiceFiscaleCalcolato ? new Date() : undefined;
      }
    }
    if (categoriaPrivata !== undefined) patient.categoriaPrivata = categoriaPrivata;
    if (req.body.ruoloContatto !== undefined) {
      patient.ruoloContatto = req.body.ruoloContatto === 'caregiver' ? 'caregiver' : 'paziente';
      patient.pazienteCollegato = patient.ruoloContatto === 'caregiver' && Types.ObjectId.isValid(req.body.pazienteCollegato || '')
        ? new Types.ObjectId(req.body.pazienteCollegato)
        : undefined;
    }
    if (tipoGestione !== undefined && ['privato', 'convenzione', 'consulenza'].includes(tipoGestione)) {
      patient.tipoGestione = tipoGestione;
      if (tipoGestione === 'convenzione') patient.categoriaPrivata = undefined;
      if (tipoGestione === 'consulenza') patient.categoriaPrivata = 'intermediazione_badanti';
    }
    if (inAccettazione !== undefined) patient.inAccettazione = inAccettazione === true;
    if (inAccettazione === true) {
      // Rimesso in accettazione: esce dall'attesa conferma
      patient.inAttesaConferma = false;
      patient.attesaConfermaIl = undefined;
    }
    if (inAttesaConferma !== undefined) {
      patient.inAttesaConferma = inAttesaConferma === true;
      if (patient.inAttesaConferma) {
        if (!patient.attesaConfermaIl) patient.attesaConfermaIl = new Date();
        patient.inAccettazione = false; // lavorato: esce dallo slot accettazione
      } else {
        patient.attesaConfermaIl = undefined;
      }
    }
    if (accetta === true) {
      // Passaggio manuale: paziente accettato senza firma preventivo / attivazione piano
      patient.inAccettazione = false;
      patient.inAttesaConferma = false;
      if (!patient.accettatoIl) patient.accettatoIl = new Date();
      patient.alertAccettazioneVisto = undefined; // riapri segnale dashboard del passaggio
    }
    if (terminato !== undefined) {
      patient.terminato = terminato === true;
      if (patient.terminato) {
        if (!patient.terminatoIl) patient.terminatoIl = new Date();
        patient.inAccettazione = false;  // un paziente terminato non è più in accettazione
        patient.inAttesaConferma = false;
      } else {
        patient.terminatoIl = undefined;
      }
    }

    await patient.save();
    return res.json(patient);
  } catch (error) {
    return res.status(400).json({ message: "Errore nell'aggiornamento del paziente", error });
  }
});

// ─────────────────────────────────────────────────────────────────────────────
// GET /api/patients/:id - Dettaglio singolo paziente
// ─────────────────────────────────────────────────────────────────────────────
router.get('/:id', auditLog('patients', 'READ', req => req.params.id), async (req: Request, res: Response) => {
  try {
    const paziente = await Patient.findById(req.params.id);
    if (!paziente) return res.status(404).json({ message: 'Paziente non trovato' });
    return res.json(paziente);
  } catch (error) {
    return res.status(500).json({ message: 'Errore recupero paziente', error });
  }
});

// ─────────────────────────────────────────────────────────────────────────────
// PATCH /api/patients/:id/segna-alert-visto
// Segna l'alert PAI come visto dall'utente corrente
// ─────────────────────────────────────────────────────────────────────────────
router.patch('/:id/segna-alert-visto', authorizeRole('admin', 'coordinator', 'direttore'), async (req: Request, res: Response) => {
  try {
    const user = (req as any).user;
    const paziente = await Patient.findByIdAndUpdate(
      req.params.id,
      {
        $set: {
          alertPaiVisto: {
            vistoIl: new Date(),
            vistoDa: user.name || user.email,
            vistoDaId: user.id || user.userId,
          },
        },
      },
      { new: true }
    );
    if (!paziente) return res.status(404).json({ message: 'Paziente non trovato' });
    return res.json({ ok: true, alertPaiVisto: paziente.alertPaiVisto });
  } catch (error) {
    return res.status(500).json({ message: 'Errore aggiornamento alert PAI', error });
  }
});

// ─────────────────────────────────────────────────────────────────────────────
// PATCH /api/patients/:id/segna-accettazione-vista
// Segna l'alert 'paziente accettato' come visto dall'utente corrente
// ─────────────────────────────────────────────────────────────────────────────
router.patch('/:id/segna-accettazione-vista', authorizeRole('admin', 'coordinator', 'direttore'), async (req: Request, res: Response) => {
  try {
    const user = (req as any).user;
    const paziente = await Patient.findByIdAndUpdate(
      req.params.id,
      {
        $set: {
          alertAccettazioneVisto: {
            vistoIl: new Date(),
            vistoDa: user.name || user.email,
            vistoDaId: user.id || user.userId,
          },
        },
      },
      { new: true }
    );
    if (!paziente) return res.status(404).json({ message: 'Paziente non trovato' });
    return res.json({ ok: true, alertAccettazioneVisto: paziente.alertAccettazioneVisto });
  } catch (error) {
    return res.status(500).json({ message: 'Errore aggiornamento alert accettazione', error });
  }
});

// PATCH /api/patients/:id/dati-clinici - Aggiorna dati clinici ADI (diagnosi, comorbilità, allergie, caregiver)
router.patch('/:id/dati-clinici', authorizeRole('admin', 'coordinator', 'operatore'), auditLog('patients', 'UPDATE'), async (req: Request, res: Response) => {
  try {
    const { diagnosiAmmissione, comorbilita, allergie, caregiverRiferimento, caregiverTelefono, codiceFiscale } = req.body;
    const update: any = { diagnosiAmmissione, comorbilita, allergie, caregiverRiferimento };
    if (caregiverTelefono) update.caregiverTelefono = encrypt(caregiverTelefono.trim());
    if (codiceFiscale) {
      const cf = codiceFiscale.toUpperCase().trim();
      update.codiceFiscale = encrypt(cf);
      update.codiceFiscaleHash = hashForSearch(cf);
      // Segna "calcolato" solo se il CF coincide con quello generabile dai dati di nascita
      const paziente = await Patient.findById(req.params.id);
      if (paziente) {
        const r = calcolaCodiceFiscale({
          nome: paziente.firstName, cognome: paziente.lastName, nascita: paziente.birthDate,
          sesso: paziente.sesso, comune: paziente.luogoNascita,
          provincia: paziente.provinciaNascita, statoEstero: paziente.statoNascita,
        });
        update.codiceFiscaleCalcolato = r.codice === cf;
        if (update.codiceFiscaleCalcolato) update.codiceFiscaleCalcolatoIl = new Date();
      }
    }
    const paziente = await Patient.findByIdAndUpdate(
      req.params.id,
      { $set: update },
      { new: true }
    );
    if (!paziente) return res.status(404).json({ message: 'Paziente non trovato' });
    return res.json(paziente);
  } catch (error) {
    return res.status(500).json({ message: 'Errore aggiornamento dati clinici', error });
  }
});

// GET /api/patients/:id/percorso - Vista pratica unica: richiesta -> preventivo -> incarico -> firma -> fattura
// Aggrega SOLO in lettura le entità collegate al paziente (nessuna modifica, nessuna fusione)
router.get('/:id/percorso', auditLog('patients', 'READ', req => req.params.id), async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    if (!Types.ObjectId.isValid(id)) return res.status(400).json({ message: 'ID paziente non valido' });
    const paziente = await Patient.findById(id).lean();
    if (!paziente) return res.status(404).json({ message: 'Paziente non trovato' });

    const pid = new Types.ObjectId(id);
    const [richieste, schedeServizio, documenti, contratti, incarichi, consensi, consensiPrestazione, attivita, allegati, esigenze] = await Promise.all([
      RichiestaPrenotazione.find({ pazienteId: pid }).sort({ createdAt: -1 }).select('tipoServizio stato dataPreferita createdAt pazienteNome').lean(),
      SchedaServizio.find({ pazienteId: pid }).sort({ createdAt: -1 }).select('stato createdAt').lean(),
      DocumentoFatturazione.find({ patient: pid }).sort({ data: -1 })
        .select('numero tipo stato data totale prestazioni.descrizione accettazione pagamento.stato firma.firmato documentoOrigineId notaCreditoDiId tipoDocumentoFiscale importoBollo').lean(),
      ContrattoPaziente.find({ patient: pid }).sort({ data: -1 }).lean(),
      WorkPlan.find({ patient: pid }).sort({ date: -1 }).limit(50)
        .select('date startTime endTime status serviceType statoAccettazione staff').lean(),
      ConsensoGDPR.find({ patientId: id }).select('firmato dataFirma revocato createdAt').lean(),
      ConsensoPrestazioneSanitaria.find({ patientId: id }).select('dataFirma revocato createdAt').lean(),
      Attivita.find({ praticaTipo: 'paziente', praticaId: pid }).sort({ createdAt: -1 }).limit(50)
        .select('titolo stato priorita createdAt').lean(),
      PatientDocument.find({ patient: pid }).sort({ createdAt: -1 }).select('category title createdAt').lean(),
      BadanteIntermediazione.find({ patient: pid }).sort({ createdAt: -1 })
        .select('contrattoTipo livello oreSettimanali costoMensile gestioneAmministrativa stato preventivoId contrattoId fatturaId fattureGestione simulazione cafAttivo cafImporto cafDa createdAt').lean(),
    ]);

    const preventivi = documenti.filter(d => d.tipo === 'preventivo');
    const fatture = documenti.filter(d => d.tipo === 'fattura');
    const firme = [
      ...consensi.map(c => ({ tipo: 'Consenso GDPR', firmato: !!c.firmato, data: c.dataFirma || c.createdAt, revocato: c.revocato })),
      ...consensiPrestazione.map(c => ({ tipo: 'Consenso prestazione sanitaria', firmato: true, data: c.dataFirma || c.createdAt, revocato: c.revocato })),
      ...documenti.filter(d => d.firma?.firmato).map(d => ({ tipo: `${d.tipo === 'preventivo' ? 'Preventivo' : 'Fattura'} ${d.numero}`, firmato: true, data: d.firma!.firmatoIl, documentoId: d._id })),
      ...contratti.filter(c => c.stato === 'firmato').map(c => ({ tipo: `Incarico ${(c as any).profilo || ''}`.trim(), firmato: true, data: c.dataFirma || c.data })),
    ];

    return res.json({ paziente, richieste, schedeServizio, preventivi, fatture, contratti, incarichi, firme, attivita, allegati, esigenze });
  } catch (error) {
    return res.status(500).json({ message: 'Errore caricamento percorso pratica', error });
  }
});

// ═══ CAF SANITARIO (intermediazione badanti) — sul PAZIENTE ═══════════════════
// Il contratto CCNL con la badante lo stipula la famiglia fuori dal gestionale:
// qui si spunta che è stato fatto, con quota mensile modificabile. Le fatture
// CAF mensili usano la serie intermediazione FATT-CF come le fatture gestione.
// ═══════════════════════════════════════════════════════════════════════════

// PATCH /api/patients/:id/caf { attivo, importo } — spunta/sospende il CAF
router.patch('/:id/caf', authorizeRole('admin', 'coordinator', 'direttore'), auditLog('patients', 'UPDATE', req => req.params.id), async (req: Request, res: Response) => {
  try {
    const patient = await Patient.findById(req.params.id);
    if (!patient) return res.status(404).json({ message: 'Paziente non trovato' });
    if (req.body?.importo !== undefined) {
      const imp = Number(req.body.importo);
      if (!Number.isFinite(imp) || imp < 0 || imp > 100000) {
        return res.status(400).json({ message: 'Importo CAF non valido' });
      }
      patient.cafImporto = Math.round(imp * 100) / 100;
    }
    if (req.body?.attivo !== undefined) {
      const attivo = !!req.body.attivo;
      patient.cafAttivo = attivo;
      patient.cafDa = attivo ? new Date() : undefined;
      if (attivo && patient.cafImporto === undefined) {
        const esigenza = await BadanteIntermediazione.findOne({ patient: patient._id, gestioneAmministrativa: { $gt: 0 } }).select('gestioneAmministrativa').lean();
        patient.cafImporto = esigenza?.gestioneAmministrativa || 0;
      }
    }
    await patient.save();
    return res.json({ id: patient._id, cafAttivo: patient.cafAttivo, cafDa: patient.cafDa, cafImporto: patient.cafImporto });
  } catch (error: any) {
    return res.status(500).json({ message: 'Errore aggiornamento CAF', error: error.message });
  }
});

// POST /api/patients/:id/caf/fattura { meseRiferimento: 'YYYY-MM' } — fattura CAF del mese
router.post('/:id/caf/fattura', authorizeRole('admin', 'coordinator', 'direttore'), auditLog('patients', 'CREATE', req => req.params.id), async (req: Request, res: Response) => {
  try {
    const patient = await Patient.findById(req.params.id);
    if (!patient) return res.status(404).json({ message: 'Paziente non trovato' });
    const quota = Number(patient.cafImporto) || 0;
    if (quota <= 0) return res.status(400).json({ message: 'Nessun importo CAF configurato' });

    const { meseRiferimento } = req.body || {};
    if (!/^\d{4}-\d{2}$/.test(String(meseRiferimento || ''))) {
      return res.status(400).json({ message: 'Mese di riferimento obbligatorio (YYYY-MM)' });
    }
    const [y, m] = String(meseRiferimento).split('-').map(Number);
    const dataRif = new Date(y, m - 1, 1);
    const label = `${String(m).padStart(2, '0')}/${y}`;

    // Anti-doppione: non emettere due fatture CAF per lo stesso mese
    // (le annullate non bloccano: la riga torna "da emettere")
    const esistente = await DocumentoFatturazione.findOne({
      _id: { $in: patient.cafFatture || [] },
      stato: { $ne: 'annullato' },
      dataPrestazione: { $gte: dataRif, $lt: new Date(y, m, 1) },
    }).select('numero').lean();
    if (esistente) {
      return res.status(409).json({ message: `Fattura CAF già emessa per ${label}: ${(esistente as any).numero}` });
    }

    const lordo = Math.round(quota * 1.22 * 100) / 100;
    const numero = await generaNumero('fattura');
    const user = (req as any).user;
    const fattura = await DocumentoFatturazione.create({
      numero,
      tipo: 'fattura',
      patient: patient._id,
      riferimentoTipo: 'badante',
      riferimentoId: patient._id,
      prestazioni: [{
        descrizione: `CAF sanitario — gestione amministrativa intermediazione + IVA 22% — mese ${label}`,
        quantita: 1,
        prezzoUnitario: lordo,
        importo: lordo,
      }],
      totale: lordo,
      data: new Date(),
      dataPrestazione: dataRif,
      stato: 'emesso',
      creatoDa: user?.name || user?.email || 'Sistema',
      firma: { token: '', firmato: false },
    });
    patient.cafFatture = patient.cafFatture || [];
    patient.cafFatture.push(fattura._id as Types.ObjectId);
    await patient.save();
    const popolata = await DocumentoFatturazione.findById(fattura._id).populate('patient', 'firstName lastName codiceFiscale address email');
    return res.status(201).json({ fattura: popolata });
  } catch (error: any) {
    return res.status(500).json({ message: 'Errore generazione fattura CAF', error: error.message });
  }
});

// DELETE /api/patients/:id - Elimina un paziente (solo admin)
router.delete('/:id', authorizeRole('admin'), auditLog('patients', 'DELETE'), async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const paziente = await Patient.findByIdAndDelete(id);
    if (!paziente) return res.status(404).json({ message: 'Paziente non trovato' });
    return res.json({ message: 'Paziente eliminato con successo', patientId: id });
  } catch (error) {
    return res.status(500).json({ message: 'Errore eliminazione paziente', error });
  }
});

export default router;
