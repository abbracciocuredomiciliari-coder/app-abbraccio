# Censimento funzioni — Fase 0 ristrutturazione (26 nov 2026)

Matrice route → componente → endpoint → permessi → nuovo accesso (6 gruppi).
Regole: conservare TUTTE le funzioni; vecchi URL compatibili; SIAT non modificato;
motori (CCNL, tariffario, mappa, ricerca globale) riusati, non sostituiti.

## Legenda ruoli
- **P** = privilegiato (admin/coordinator/direttore)
- **Op** = operatore (infermieristico/oss/riabilitativo/medico)
- **Pz** = paziente_registrato · **C** = commercialista · **Pub** = pubblico
- Aree modalità: privato | convenzione(SIAT) | consulenza(Intermediazioni) | organizzativa

## 1 · DA FARE (ex Panoramica)

| Funzione | URL | Componente | Endpoint chiave | Permessi | Nuovo accesso |
|---|---|---|---|---|---|
| Hub consegne | /consegne | ConsegneHub | /hub-consegne/* | P | Da fare → Consegne |
| Registro lavori (vista hub) | /consegne?screen=registro | ConsegneHub | /hub-consegne/snapshot | P | dentro Consegne |
| ~~Gestione completa legacy~~ | /gestione → /consegne | ~~Oggi~~ RIMOSSA | /attivita, /consegne-amministrative | P | rimossa: duplicato dell'hub Consegne (26 nov) |
| Bacheca consegne amm. | /bacheca | ConsegneAmministrative | /consegne-amministrative | P | Da fare → Bacheca |
| Dashboard | /dashboard | Dashboard | /dashboard, /consegne-amministrative/conteggio | P | Da fare → Dashboard |
| Chat | /chat | ChatPage | /messages/* | P, Op | Da fare → Chat |
| Archivio email | /archivio-email | ArchivioEmail | /archivio-email | P | Da fare → Email |
| Verbali équipe | /verbali-equipe[/:id] | VerbaliEquipe(+Riunioni) | /verbali-equipe | P | Da fare → Verbali |
| Ricerca globale | /ricerca | RicercaGlobale | /ricerca | P | Testata/Strumenti → Ricerca |

## 2 · PRATICHE (ex Persone e pratiche)

| Funzione | URL | Componente | Endpoint | Permessi | Nuovo accesso |
|---|---|---|---|---|---|
| Pazienti privati | /patients | Patients | /patients, /contratti-pazienti, /gdpr, /fatturazione-documenti, /mandati-rx-team, /utilita | P | Pratiche → Pazienti |
| Pazienti convenzione | /pazienti-convenzione | PazientiConvenzione | /patients?tipo=convenzione, /patients/import-siat | P | Pratiche → Pazienti SIAT |
| Badanti/intermediazione | /badanti-intermediazione | BadantiIntermediazione | /badanti-intermediazione, /contratti-pazienti | P | Pratiche → Intermediazioni |
| Gestione richieste | /gestione-richieste | GestioneRichieste | /richieste-paziente, /richieste-prenotazioni, /scheda-servizio | admin | Pratiche → Richieste |
| Archivi intermediazione | /archivi-intermediazione | ArchiviIntermediazione | /badanti-intermediazione/archivio, /preventivi-inviati | P | Pratiche → Archivi |
| Telemedicina | /telemedicina[/sala] | Telemedicina(+Sala) | /telemedicina/teleconsulti | P | Pratiche → Telemedicina |
| Relazioni firmate | /relazioni-firmate | SignedReportsPage | /reports/signed | P | Pratiche → Relazioni firmate |

## 3 · AGENDA

| Funzione | URL | Componente | Endpoint | Permessi | Nuovo accesso |
|---|---|---|---|---|---|
| Centro prenotazioni privato | /centro-prenotazioni[-privato] | CentroPrenotazioni | /workplan, /patients, /tariffario, /fatturazione-documenti | P | Agenda → Prenotazioni |
| Centro prenotazioni convenzione | /centro-prenotazioni-convenzione | CentroPrenotazioniConvenzione | /workplan?tipo=convenzione, /esami-strumentali, /prelievi | P | Agenda → Prenotazioni SIAT |
| Mappa e assegnazioni | /assegnazione-pai | AssegnazionePAI | /patients, /staff/zona, /workplan | P | Agenda → Mappa e assegnazioni |
| Piani lavorativi | /piani-lavorativi | PortaleOperatore mode=piani | /workplan | coordinator | Agenda → Piani |
| Pianificazione prelievi | /pianificazione-prelievi | PianificazionePrelievi | /prelievi, /diaria | P | Agenda → Prelievi |
| Centro prelievi | /centro-prelievi | CentroPrelievi | /prelievi | P | Agenda → Centro prelievi |
| Esami strumentali | /esami-strumentali | EsamiStrumentali | /esami-strumentali | P, Op | Agenda → Esami strumentali |
| WorkPlan | /workplan | WorkPlan | /workplan | P | Agenda → (da piani) |
| Accesso piano | /accesso/:id, /workplan-access/:id | WorkPlanAccessPage | /workplan-access | P, Op | Agenda → (da piani) |
| Registrazione accesso | /registrazione-accesso/:id | RegistrazioneAccesso | /workplan-access | Op | Agenda → (link operatore) |

## 4 · PROFESSIONISTI

| Funzione | URL | Componente | Endpoint | Permessi | Nuovo accesso |
|---|---|---|---|---|---|
| Staff | /staff | Staff | /staff, /contratto | P | Professionisti → Staff |
| Trova operatori | /trova-operatori | TrovaOperatori | /ricerca-operatori | P | Professionisti → Trova professionista |
| Portale operatore | /portale-operatore | PortaleOperatore | /workplan, /diario, /obiettivi, /eventi-avversi | coordinator, Op | Professionisti → Portale operatore |
| Riunioni colloquio | /riunioni-colloquio[/:id] | RiunioniColloquio | /colloqui-intermediazione | P | Professionisti → Colloqui |
| Gestione contratti | /gestione-contratti | GestioneContratti | /contratto | P | Professionisti → Contratti |

## 5 · AMMINISTRAZIONE

| Funzione | URL | Componente | Endpoint | Permessi | Nuovo accesso |
|---|---|---|---|---|---|
| Amministrazione | /amministrazione | Amministrazione | /amministrazione/*, /fatture-ricevute, /commercialista/consegne | P | Amministrazione (hub unico) |
| Gestione fatturazione | /gestione-fatturazione | GestioneFatturazione | /fatturazione-documenti | P | Amministrazione → Fatturazione |
| Gestione ritenute | /gestione-ritenute | GestioneRitenute | /ritenute-acconto | P | Amministrazione → Ritenute |
| Archivio fatture | /archivio-fatture | ArchivioFatture | /fatturazione-documenti | P | Amministrazione → Fatture |
| Archivio preventivi | /archivio-preventivi | ArchivioPreventivi | /fatturazione-documenti, /preventivi-inviati | P | Amministrazione → Preventivi |
| Preventivo veloce | /preventivo-veloce | PreventivoVeloce | /preventivo-veloce | P | Amministrazione → Preventivo veloce |
| Tariffario | /tariffario | Tariffario | /tariffario | P | Amministrazione → Tariffario |
| Compenso incarichi | /compenso-incarichi | CompensoIncarichi | /workplan/*/compenso | P | Amministrazione → Compensi |
| Area commercialista | /area-commercialista | AreaCommercialista | /commercialista/consegne | C | (ruolo dedicato) |

## 6 · STRUMENTI

| Funzione | URL | Componente | Endpoint | Permessi | Nuovo accesso |
|---|---|---|---|---|---|
| Strumenti hub | /strumenti | Strumenti | /equipment, /supplies | P | Strumenti → Magazzino |
| Protocolli e procedure | /protocolli-procedure | ProtocolliProcedure | /procedure-documents | P, Op | Strumenti → Procedure |
| Modulistica | (in ProtocolliProcedure/Modulistica) | Modulistica | /procedure-documents?category=modulistica | P | Strumenti → Modulistica |
| Checklist | /checklist-hub | CheckListHub | /checklist-* | P | Strumenti → Checklist |
| Storico cliniche | /storico-cliniche | StoricoCliniche | /diario/storico | P | Strumenti → Storico |
| Archivio cartelle | /archivio-cartelle | ArchivioCartelle | /archivio | P | Strumenti → Archivio |
| Report consegne | /report-consegne | ReportConsegne | /supply-requests | P | Strumenti → Report |
| Richieste presidi | /richieste-presidi | RichiestePresidiPage | /supply-requests | Op | Strumenti → Presidi |
| Gestione utenti | /gestione-utenti | GestioneUtenti | /auth/* | admin | Strumenti → Utenti |
| Siti web | /siti-web | SitiWeb | /siti-admin | admin | Strumenti → Siti web |
| Consensi GDPR | /gestione-consensi-gdpr | GestioneConsensiGDPR | /gdpr | admin | Strumenti → GDPR |
| Esportazione SIAT | /esportazione-siat | EsportazioneSIAT | /export/siat | admin | Strumenti → SIAT (intatto) |

## Pubbliche / altri ruoli (invariate)
Login, register, richiesta-servizio, richiesta-assistenza, scrivi-consegna,
iscriviti-intermediazione, completa-candidatura, accessi-diretti, colloquio,
area-famiglia, badante, preventivo, forgot/reset-password, firma-* (8 pagine
token), portale-paziente, telemedicina-paziente, scheda-servizio, profilo-personale.

## Alias URL Fase 1 (vecchi → canonici, redirect client)
Tutte le URL esistenti restano valide. Alias nuovi informativi:
- /da-fare → /consegne
- /pratiche → /patients (area privata)
- /professionisti → /staff
- /documenti → /gestione-fatturazione
Non si toccano i parametri query esistenti (?screen=…, ?tab=…).
