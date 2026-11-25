// Etichetta chiara dell'unità di misura del tariffario — distingue sempre
// prezzo orario, a prestazione, a pacchetto e a forfait (mai "cad." ambiguo).
export function unitaLabel(u?: string | null): string {
  switch ((u || '').trim().toLowerCase()) {
    case 'ora': return "all'ora";
    case 'cad': return 'a prestazione';
    case 'accesso': return 'ad accesso';
    case 'seduta': return 'a seduta';
    case 'visita': return 'a visita';
    case '1 tratto': return 'a tratto';
    case '1 organo': return 'per organo';
    case '2 organi': return 'per 2 organi';
    case 'a km': return 'al km';
    case 'giornata': return 'a giornata';
    case 'al giorno': return 'al giorno';
    case 'notte': return 'a notte';
    case 'settimana': return 'a settimana';
    case 'mese': return 'al mese';
    case 'pacchetto': return 'a pacchetto';
    case 'forfait': return 'a forfait';
    default: return u || '';
  }
}

// Vero se l'unità implica un prezzo orario
export const isOraria = (u?: string | null) => (u || '').trim().toLowerCase() === 'ora';
