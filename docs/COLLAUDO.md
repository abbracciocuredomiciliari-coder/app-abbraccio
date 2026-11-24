# Collaudo ristrutturazione — matrice prima/dopo (Fase 6)

Data: 26 nov 2026 · Commit: `8e30232` (Fase 4), `a4bc14b` (F0+F1), `80349ab` (F2+F3)

## Convenzioni
- ✅ verificato · ⚠ verificato parzialmente · ❌ non eseguito (dichiarato)
- "401 protetto" = endpoint risponde con richiesta login = route viva e protetta

## A. Verifiche automatiche eseguite

| Prova | Esito |
|---|---|
| Typecheck backend `tsc --noEmit` | ✅ 0 errori |
| Typecheck frontend `tsc --noEmit` | ✅ 0 errori |
| Build backend `tsc -p tsconfig` | ✅ |
| Build frontend `vite build` | ✅ 2347 moduli |
| Deploy PM2 `abbraccio-backend` | ✅ online |
| Smoke test 38 endpoint API live | ✅ tutti 401 (protetti) — tabella sotto |
| Endpoint SIAT `/api/export/siat/*` | ✅ 401, non modificato |
| `GET /patients/:id/percorso` | ✅ route live (401 senza token) |

### Endpoint verificati live (tutti 401 = protetti)
patients, patients/:id/percorso, workplan, staff, fatturazione-documenti,
amministrazione/conteggi, amministrazione/controlli, consegne-amministrative,
hub-consegne/snapshot, attivita, tariffario, ricerca-operatori, ricerca,
archivio-email, preventivi-inviati, contratti-pazienti, ritenute-acconto,
export/siat/*, telemedicina/teleconsulti, verbali-equipe,
colloqui-intermediazione, esami-strumentali, prelievi, equipment, supplies,
supply-requests, commercialista/consegne, procedure-documents,
reports/signed, siti-admin/contenuti, auth/all-users, diario/storico,
scheda-servizio/mie, richieste-paziente, richieste-prenotazioni/mie,
messages/unread-count.

## B. Matrice prima/dopo — funzioni modificate

| Funzione | Prima | Dopo | Dati toccati | Prova |
|---|---|---|---|---|
| Palette colori | verde brand | blu petrolio (#176780, token :root + tailwind) | nessuno | ✅ build |
| Sidebar | sezioni Panoramica/Persone e pratiche/Impostazioni | 6 gruppi demo (Da fare/Pratiche/Agenda/Professionisti/Amministrazione/Strumenti) | nessuno | ✅ typecheck |
| Bacheca consegne | route esistente, non in menu | voce in "Da fare" | nessuno | ✅ route esistente |
| Alias URL | — | /da-fare /pratiche /professionisti /documenti → redirect | nessuno | ✅ typecheck |
| Home /consegne | navigatore a riquadri settore | lista piatta "Da fare" (metriche + azioni dirette); settori in "Sfoglia per settore" | nessuno — registro già calcolato, esteso alla home | ⚠ typecheck+build; verifica visiva non fatta |
| Percorso pratica | storico piatto in Ricerca globale | modal a 5 fasi su card paziente (endpoint read-only) | nessuno (sola lettura) | ✅ endpoint live |
| Amministrazione | sezioni Panoramica/Documenti/Incassi/Fornitori/... | Da fare/Preventivi/Documenti/Fatture e incassi/Costi/... + vista Preventivi dedicata | nessuno | ✅ build |
| LandingBadante | arancio | blu brand, logica CCNL invariata | nessuno | ✅ build |
| LandingPreventivo/PreventivoVeloce | già su token | blu automatico | nessuno | ✅ build |

## C. Funzioni verificate NON modificate (preservazione)

| Funzione | Stato |
|---|---|
| SIAT (route, modelli, pagina, export) | intatto — nessuna modifica funzionale |
| Firme con link (contratti, preventivi, GDPR, mandati, ritenute, presenze) | intatte — token, verifica destinatario, doppia firma gestita |
| Invio WhatsApp multiplo disponibilità | intatto |
| Motori CCNL, tariffario, preventivo veloce | intatti (solo colori) |
| Attese (interlocutore + data controllo obbligatori), completamento con esito | già conformi alle regole demo — verificato nel codice |
| Anti-doppio-lavoro controlli amministrativi | già presente |
| Cifratura CF e campi sensibili | intatta |

## D. Test NON eseguiti (dichiarati, non saltati di nascita)

- ❌ Collaudo visivo con screenshot desktop/mobile delle pagine modificate
- ❌ Test su dispositivi reali (360/390/430px, Safari iPhone, Chrome Android)
- ❌ Prova end-to-end autenticata del modal Percorso su paziente reale
- ❌ Matrice completa prima/dopo di documento03 (test amministrativi)
- ❌ Verifica che la nuova home Consegne non abbia regredito sottofunzioni non coperte
- ❌ Prova flusso completo firma→PDF→archivio dopo i cambi di pagina
- ⚠ Alias `/pratiche` porta a `/patients` (area privata): in modalità Intermediazioni
  porta comunque ai pazienti privati — limite noto

## E. Limiti residui

1. La verifica è tecnica (typecheck/build/401): non prova il comportamento utente.
2. La scheda "Percorso" è lettura: le azioni restano nelle pagine dedicate
   (per scelta — nessuna duplicazione di flussi).
3. In modalità Convenzione/Intermediazioni il pulsante "Percorso" usa lo stesso
   endpoint — il backend filtra per paziente, ma il contenuto dipende
   dai dati realmente collegati al record.
4. Fase 5 firme: il sistema esistente (link token per incarico) resta quello
   in uso; nessuna estensione fatta in questo passaggio.
