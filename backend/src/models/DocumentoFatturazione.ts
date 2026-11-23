import { Document, Schema, model, Types } from 'mongoose';

export interface IVocePrestazione {
  descrizione: string;
  quantita: number;
  prezzoUnitario: number;
  importo: number;
  tipo?: string;
  aliquotaIva?: number; // percentuale IVA (0 o assente = esente art. 10 DPR 633/72)
  tipoProfessionista?: string; // es. "Medico", "Infermiere", "Fisioterapista"
}

export interface IDocumentoFatturazione extends Document {
  numero: string; // es. PREV-2026-00001 / FATT-2026-00001
  tipo: 'preventivo' | 'fattura';
  patient: Types.ObjectId;
  riferimentoTipo?: 'workplan' | 'prelievo' | 'esame_strumentale' | 'badante' | 'landing'; // landing = preventivo generato dal calcolatore pubblico
  riferimentoId?: Types.ObjectId;
  prestazioni: IVocePrestazione[];
  totale: number;
  imponibile?: number; // somma importi righe (senza IVA)
  totaleIva?: number;   // IVA totale documento
  importoBollo?: number; // imposta di bollo €2 (fatture esenti IVA > €77,47), voce a parte nel totale
  data: Date;
  dataPrestazione?: Date; // data della prestazione/visita effettuata
  stato: 'emesso' | 'firmato' | 'annullato' | 'rifiutato';
  motivazioneRifiuto?: string;
  rifiutatoIl?: Date;
  note?: string;
  creatoDa: string;
  totaleLabel?: string;
  totaleMensileStimato?: number; // costo ricorrente mensile (es. badante + gestione amministrativa), informativo
  totaleMensileLabel?: string;
  documentoOrigineId?: Types.ObjectId; // se una fattura nasce dalla conferma di un preventivo
  // Accettazione preventivo → pronto per fatturazione (da firma paziente o da ufficio)
  accettazione?: {
    accettato: boolean;
    il?: Date;
    da?: 'firma' | 'ufficio';
    utente?: string;
  };
  // ── Amministrazione ─────────────────────────────────────────────────────
  // Distinti: emissione (stato), trasmissione, incasso e archiviazione.
  // Un documento archiviato NON è necessariamente pagato.
  tipoDocumentoFiscale?: 'standard' | 'nota_credito' | 'acconto';
  notaCreditoDiId?: Types.ObjectId;    // fattura stornata da questa nota di credito
  dataTrasmissione?: Date;             // eventuale trasmissione (SDI/PEC/consultazione)
  pagamento?: {
    stato?: 'da_incassare' | 'parziale' | 'saldato';
    scadenza?: Date;
    incassi?: {
      data: Date;
      importo: number;
      metodo?: string;                  // contanti, bonifico, pos, altro
      nota?: string;
      registratoDa?: string;
    }[];
  };
  firma?: {
    token: string;
    firmato: boolean;
    firmatoIl?: Date;
    nome?: string;
    email?: string;
    inviatoIl?: Date; // ultimo invio email del documento riuscito
    firmaImg?: string; // firma in base64 PNG
    rifiutoRegistro?: boolean; // per fatture: rifiuto comunicazione Sistema TS (spese sanitarie)
  };
}

const vocePrestazioneSchema = new Schema<IVocePrestazione>(
  {
    descrizione: { type: String, required: true, trim: true },
    quantita: { type: Number, required: true, default: 1 },
    prezzoUnitario: { type: Number, required: true, default: 0 },
    importo: { type: Number, required: true, default: 0 },
    tipo: { type: String, trim: true },
    aliquotaIva: { type: Number, default: 0 },
    tipoProfessionista: { type: String, trim: true },
  },
  { _id: false }
);

const documentoFatturazioneSchema = new Schema<IDocumentoFatturazione>(
  {
    numero: { type: String, required: true, unique: true },
    tipo: { type: String, required: true, enum: ['preventivo', 'fattura'] },
    patient: { type: Schema.Types.ObjectId, ref: 'Patient', required: true },
    riferimentoTipo: { type: String, enum: ['workplan', 'prelievo', 'esame_strumentale', 'badante', 'landing'] },
    riferimentoId: { type: Schema.Types.ObjectId },
    prestazioni: { type: [vocePrestazioneSchema], required: true },
    totale: { type: Number, required: true, default: 0 },
    imponibile: { type: Number, default: 0 },
    totaleIva: { type: Number, default: 0 },
    importoBollo: { type: Number, default: 0 },
    data: { type: Date, required: true, default: Date.now },
    dataPrestazione: { type: Date },
    stato: { type: String, enum: ['emesso', 'firmato', 'annullato', 'rifiutato'], default: 'emesso' },
    motivazioneRifiuto: { type: String, trim: true },
    rifiutatoIl: { type: Date },
    note: { type: String, trim: true },
    creatoDa: { type: String, required: true },
    totaleLabel: { type: String, trim: true },
    totaleMensileStimato: { type: Number },
    totaleMensileLabel: { type: String, trim: true },
    documentoOrigineId: { type: Schema.Types.ObjectId, ref: 'DocumentoFatturazione' },
    accettazione: {
      accettato: { type: Boolean, default: false },
      il: { type: Date },
      da: { type: String, enum: ['firma', 'ufficio'] },
      utente: { type: String, trim: true },
    },
    tipoDocumentoFiscale: { type: String, enum: ['standard', 'nota_credito', 'acconto'], default: 'standard' },
    notaCreditoDiId: { type: Schema.Types.ObjectId, ref: 'DocumentoFatturazione' },
    dataTrasmissione: { type: Date },
    pagamento: {
      stato: { type: String, enum: ['da_incassare', 'parziale', 'saldato'], default: 'da_incassare' },
      scadenza: { type: Date },
      incassi: [{
        data: { type: Date, default: Date.now },
        importo: { type: Number, required: true },
        metodo: { type: String, trim: true },
        nota: { type: String, trim: true },
        registratoDa: { type: String, trim: true },
      }],
    },
    firma: {
      token: { type: String, unique: true, sparse: true },
      firmato: { type: Boolean, default: false },
      firmatoIl: { type: Date },
      nome: { type: String, trim: true },
      email: { type: String, trim: true },
      inviatoIl: { type: Date },
      firmaImg: { type: String },
      rifiutoRegistro: { type: Boolean, default: false },
    },
  },
  { timestamps: true }
);

documentoFatturazioneSchema.index({ patient: 1, data: -1 });
documentoFatturazioneSchema.index({ tipo: 1, data: -1 });

export default model<IDocumentoFatturazione>('DocumentoFatturazione', documentoFatturazioneSchema);
