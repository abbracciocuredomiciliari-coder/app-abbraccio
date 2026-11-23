import { LUOGHI } from '../data/codiciCatastali';

// ═══════════════════════════════════════════════════════════════════════════
// GENERATORE CODICE FISCALE — algoritmo ufficiale Agenzia delle Entrate.
// Dati richiesti: cognome, nome, data di nascita, sesso, comune di nascita
// (o stato estero). I codici catastali sono in data/codiciCatastali.ts.
// ═══════════════════════════════════════════════════════════════════════════

const MESI_CF = 'ABCDEHLMPRST'; // gen=A … dic=T

const DISPARI: Record<string, number> = {
  '0': 1, '1': 0, '2': 5, '3': 7, '4': 9, '5': 13, '6': 15, '7': 17, '8': 19, '9': 21,
  A: 1, B: 0, C: 5, D: 7, E: 9, F: 13, G: 15, H: 17, I: 19, J: 21, K: 2, L: 4, M: 18,
  N: 20, O: 11, P: 3, Q: 6, R: 8, S: 12, T: 14, U: 16, V: 10, W: 22, X: 25, Y: 24, Z: 23,
};

const norm = (s: string) =>
  String(s || '').toUpperCase().trim().normalize('NFD').replace(/[̀-ͯ]/g, '');

function codiceNome(str: string, isNome: boolean): string {
  const pulito = norm(str).replace(/[^A-Z]/g, '');
  const cons = pulito.replace(/[AEIOU]/g, '');
  const voc = pulito.replace(/[^AEIOU]/g, '');
  let code: string;
  // Regola del nome: con 4+ consonanti si prendono 1ª, 3ª e 4ª
  if (isNome && cons.length >= 4) code = cons[0] + cons[2] + cons[3];
  else code = (cons + voc + 'XXX').slice(0, 3);
  return code;
}

// Ricerca luoghi per l'autocomplete: comuni (EE esclusi) o stati esteri (solo EE)
export function cercaLuoghi(q: string, tipo: 'comuni' | 'stati', limit = 15) {
  const needle = norm(q);
  if (needle.length < 2) return [];
  const rows = LUOGHI.filter(([, sigla, nome]) =>
    (tipo === 'stati' ? sigla === 'EE' : sigla !== 'EE') && norm(nome).includes(needle));
  // Prima i risultati che iniziano col testo cercato
  rows.sort((a, b) => {
    const aStart = norm(a[2]).startsWith(needle) ? 0 : 1;
    const bStart = norm(b[2]).startsWith(needle) ? 0 : 1;
    return aStart - bStart || a[2].localeCompare(b[2], 'it');
  });
  return rows.slice(0, limit).map(([code, sigla, nome]) => ({ code, sigla, nome }));
}

// Codice catastale del luogo di nascita: stato estero oppure comune (+ provincia per omonimi)
export function codiceLuogo(comune?: string, provincia?: string, statoEstero?: string): string | null {
  if (statoEstero?.trim()) {
    const n = norm(statoEstero);
    const hit = LUOGHI.find(([, sigla, nome]) => sigla === 'EE' && norm(nome) === n)
      || LUOGHI.find(([, sigla, nome]) => sigla === 'EE' && norm(nome).startsWith(n));
    return hit ? hit[0] : null;
  }
  const n = norm(comune);
  if (!n) return null;
  const prov = norm(provincia);
  const match = LUOGHI.filter(([, sigla, nome]) => sigla !== 'EE' && norm(nome) === n);
  if (match.length === 0) {
    const parziale = LUOGHI.find(([, sigla, nome]) => sigla !== 'EE' && norm(nome).startsWith(n));
    return parziale ? parziale[0] : null;
  }
  if (prov) {
    const esatto = match.find(([, sigla]) => sigla === prov);
    if (esatto) return esatto[0];
  }
  return match[0][0];
}

export interface DatiCF {
  nome: string;
  cognome: string;
  nascita: string | Date; // YYYY-MM-DD, Date ISO o oggetto Date
  sesso: 'M' | 'F';
  comune?: string;
  provincia?: string;
  statoEstero?: string;
}

export function calcolaCodiceFiscale(d: DatiCF): { codice?: string; error?: string } {
  const { nome, cognome, nascita, sesso } = d;
  if (!nome?.trim() || !cognome?.trim()) return { error: 'Nome e cognome obbligatori' };
  const dt = new Date(nascita);
  if (!nascita || !Number.isFinite(dt.getTime())) return { error: 'Data di nascita non valida' };
  if (sesso !== 'M' && sesso !== 'F') return { error: 'Sesso (M/F) obbligatorio' };
  const luogo = codiceLuogo(d.comune, d.provincia, d.statoEstero);
  if (!luogo) {
    return { error: d.statoEstero ? 'Stato estero di nascita non trovato' : 'Comune di nascita non trovato (sceglilo dai suggerimenti)' };
  }

  const cogn = codiceNome(cognome, false);
  const nom = codiceNome(nome, true);
  const anno = String(dt.getFullYear()).slice(-2);
  const mese = MESI_CF[dt.getMonth()];
  const giorno = String(dt.getDate() + (sesso === 'F' ? 40 : 0)).padStart(2, '0');
  const parziale = `${cogn}${nom}${anno}${mese}${giorno}${luogo}`;

  let somma = 0;
  for (let i = 0; i < 15; i++) {
    const c = parziale[i];
    // Posizioni dispari (1ª, 3ª, … 15ª = indici 0,2,4,…)
    somma += i % 2 === 0 ? (DISPARI[c] ?? 0) : (c >= '0' && c <= '9' ? Number(c) : c.charCodeAt(0) - 65);
  }
  return { codice: parziale + String.fromCharCode(65 + (somma % 26)) };
}
