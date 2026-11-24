import { Schema, model, Types, Document } from 'mongoose';

export interface IBadanteIntermediazione extends Document {
  patient: Types.ObjectId;
  contrattoTipo: 'orario_non_convivente' | 'convivente';
  livello: 'A' | 'AS' | 'B' | 'BS' | 'C' | 'CS' | 'D' | 'DS';
  oreSettimanali?: number;
  mesiContratto?: number;
  costoMensile?: number;
  gestioneAmministrativa?: number;
  cafAttivo?: boolean;                      // incasso CAF mensile attivato: spunta manuale "contratto CCNL con la badante stipulato" (fatto fuori dal gestionale)
  cafDa?: Date;                             // da quando ricordare il compenso mensile
  cafImporto?: number;                      // quota CAF mensile netta, modificabile (default: gestioneAmministrativa)
  note?: string;
  stato: 'aperta' | 'preventivo_emesso' | 'accettata' | 'fatturata' | 'annullata';
  preventivoId?: Types.ObjectId;
  contrattoId?: Types.ObjectId;              // contratto d'incarico collegato (firma paziente)
  richiestaPrenotazioneId?: Types.ObjectId;
  simulazione?: any;                          // input simulatore usato per il preventivo PDF
  preventivoPdfFileName?: string;             // nome file PDF preventivo generato
  fatturaId?: Types.ObjectId;
  fattureGestione?: Types.ObjectId[];
  creatoDa: string;
  createdAt: Date;
  updatedAt: Date;
}

const badanteIntermediazioneSchema = new Schema<IBadanteIntermediazione>(
  {
    patient: { type: Schema.Types.ObjectId, ref: 'Patient', required: true },
    contrattoTipo: { type: String, enum: ['orario_non_convivente', 'convivente'], required: true },
    livello: { type: String, enum: ['A', 'AS', 'B', 'BS', 'C', 'CS', 'D', 'DS'], required: true },
    oreSettimanali: { type: Number, min: 0 },
    mesiContratto: { type: Number, min: 0 },
    costoMensile: { type: Number, min: 0 },
    gestioneAmministrativa: { type: Number, min: 0, default: 0 },
    cafAttivo: { type: Boolean, default: false, index: true },
    cafDa: { type: Date },
    cafImporto: { type: Number, min: 0 },
    note: { type: String, trim: true },
    stato: { type: String, enum: ['aperta', 'preventivo_emesso', 'accettata', 'fatturata', 'annullata'], default: 'aperta' },
    preventivoId: { type: Schema.Types.ObjectId, ref: 'DocumentoFatturazione' },
    contrattoId: { type: Schema.Types.ObjectId, ref: 'ContrattoPaziente' },
    richiestaPrenotazioneId: { type: Schema.Types.ObjectId, ref: 'RichiestaPrenotazione' },
    simulazione: { type: Schema.Types.Mixed },
    preventivoPdfFileName: { type: String, trim: true },
    fatturaId: { type: Schema.Types.ObjectId, ref: 'DocumentoFatturazione' },
    fattureGestione: [{ type: Schema.Types.ObjectId, ref: 'DocumentoFatturazione' }],
    creatoDa: { type: String, required: true },
  },
  { timestamps: true }
);

badanteIntermediazioneSchema.index({ patient: 1 });
badanteIntermediazioneSchema.index({ stato: 1 });

export default model<IBadanteIntermediazione>('BadanteIntermediazione', badanteIntermediazioneSchema);
