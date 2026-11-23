// Backfill codice fiscale: genera il CF dai dati di nascita per i pazienti che non ce l'hanno.
// Uso: node dist/scripts/backfillCf.js [--dry]
import '../config/env';
import mongoose from 'mongoose';
import Patient from '../models/Patient';
import { calcolaCodiceFiscale } from '../utils/codiceFiscale';

const DRY = process.argv.includes('--dry');

async function main() {
  const uri = process.env.MONGODB_URI || 'mongodb://localhost:27017/app-abbraccio';
  await mongoose.connect(uri);

  const pazienti = await Patient.find({
    $or: [{ codiceFiscale: { $exists: false } }, { codiceFiscale: null }, { codiceFiscale: '' }],
  });

  let ok = 0, mancanti = 0;
  for (const p of pazienti) {
    const r = calcolaCodiceFiscale({
      nome: p.firstName, cognome: p.lastName, nascita: p.birthDate,
      sesso: p.sesso, comune: p.luogoNascita,
      provincia: p.provinciaNascita, statoEstero: p.statoNascita,
    });
    if (r.codice) {
      ok++;
      console.log(`${DRY ? '[dry] ' : ''}${p.firstName} ${p.lastName} -> ${r.codice}`);
      if (!DRY) {
        p.codiceFiscale = r.codice;
        p.codiceFiscaleCalcolato = true;
        p.codiceFiscaleCalcolatoIl = new Date();
        await p.save();
      }
    } else {
      mancanti++;
      console.log(`-- ${p.firstName} ${p.lastName}: ${r.error}`);
    }
  }
  console.log(`\nTotale senza CF: ${pazienti.length} · generati: ${ok} · dati insufficienti: ${mancanti}`);
  await mongoose.disconnect();
}

main().catch(e => { console.error(e); process.exit(1); });
