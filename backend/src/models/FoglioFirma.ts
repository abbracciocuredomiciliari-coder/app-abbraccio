import { Document, Schema, model, Types } from 'mongoose';

// ═══════════════════════════════════════════════════════════════════════════
// FOGLIO FIRMA PROFESSIONISTA — link personale breve (24/48/72h) per far
// firmare all'operatore il foglio delle prestazioni di UN piano, senza
// account gestionale. Il token viaggia nel frammento # dell'URL (mai nei
// log/referer); nel DB solo il suo hash. Firma ≠ firma digitale qualificata.
// ═══════════════════════════════════════════════════════════════════════════

export interface IFoglioFirmaRow {
  date: string;       // YYYY-MM-DD
  start: string;      // HH:mm
  end: string;        // HH:mm
  endDate?: string;   // per accessi a cavallo di mezzanotte
}

export interface IFoglioFirmaSheet {
  title: string;
  reference: string;
  professionalLabel: string;
  periodLabel: string;
  patientLabel?: string;
  rows: IFoglioFirmaRow[];
}

export interface IFoglioFirmaSession {
  secretHash: string;
  csrfHash: string;
  expiresAt: Date;
}

export interface IFoglioFirma extends Document {
  workPlan: Types.ObjectId;
  staff: Types.ObjectId;
  staffName: string;
  staffEmail?: string;
  periodoDa: Date;
  periodoA: Date;
  sheet: IFoglioFirmaSheet;       // snapshot approvato alla creazione
  sheetHash: string;              // sha256 dello snapshot: orari cambiati → link obsoleto
  tokenHash: string;              // sha256 del token (mai il segreto in chiaro)
  status: 'issued' | 'opened' | 'signed' | 'revoked';
  expiresAt: Date;
  openedAt?: Date;
  signedAt?: Date;
  createdById?: string;
  createdByName?: string;
  otpCodeHash?: string;
  otpExpiresAt?: Date;
  otpAttempts: number;
  otpSentAt?: Date;
  sessions: IFoglioFirmaSession[];
  signatureName?: string;
  signatureBase64?: string;
  pdfPath?: string;
  pdfHash?: string;
  audit: { event: string; at: Date; by?: string }[];
  createdAt: Date;
  updatedAt: Date;
}

const sessionSchema = new Schema<IFoglioFirmaSession>({
  secretHash: { type: String, required: true },
  csrfHash: { type: String, required: true },
  expiresAt: { type: Date, required: true },
}, { _id: false });

const schema = new Schema<IFoglioFirma>({
  workPlan: { type: Schema.Types.ObjectId, ref: 'WorkPlan', required: true, index: true },
  staff: { type: Schema.Types.ObjectId, ref: 'Staff', required: true },
  staffName: { type: String, required: true },
  staffEmail: { type: String },
  periodoDa: { type: Date, required: true },
  periodoA: { type: Date, required: true },
  sheet: { type: Schema.Types.Mixed, required: true },
  sheetHash: { type: String, required: true },
  tokenHash: { type: String, required: true, unique: true, index: true },
  status: { type: String, enum: ['issued', 'opened', 'signed', 'revoked'], default: 'issued', index: true },
  expiresAt: { type: Date, required: true },
  openedAt: { type: Date },
  signedAt: { type: Date },
  createdById: { type: String },
  createdByName: { type: String },
  otpCodeHash: { type: String },
  otpExpiresAt: { type: Date },
  otpAttempts: { type: Number, default: 0 },
  otpSentAt: { type: Date },
  sessions: { type: [sessionSchema], default: [] },
  signatureName: { type: String },
  signatureBase64: { type: String },
  pdfPath: { type: String },
  pdfHash: { type: String },
  audit: { type: [{ event: String, at: Date, by: String }], default: [] },
}, { timestamps: true });

schema.index({ workPlan: 1, status: 1 });

export default model<IFoglioFirma>('FoglioFirma', schema);
