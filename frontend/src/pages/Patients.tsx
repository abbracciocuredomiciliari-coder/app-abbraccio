import { FormEvent, ReactNode, useEffect, useState, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useModalita } from '../context/ModalitaContext';
import api from '../api/api';
import SkeletonList from '../components/SkeletonList';
import {
  Search,
  UserPlus,
  FileText,
  Download,
  Trash2,
  X,
  Upload,
  FolderOpen,
  TestTube2,
  Stethoscope,
  ClipboardList,
  Inbox,
  AlertCircle,
  Loader2,
  Shield,
  CheckCircle,
  Eye,
  Printer,
  Mail,
  MessageCircle,
  Pencil,
  MapPin,
  User,
  Calculator,
  Clock,
  History,
} from 'lucide-react';
import FirmaCanvas from '../components/FirmaCanvas';
import { ChatWidget } from '../components/ChatWidget';
import { ReportGenerator } from '../components/ReportGenerator';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { Alert } from '../components/ui/Alert';
import { Input } from '../components/ui/Input';
import { Badge } from '../components/ui/Badge';
import { Modal } from '../components/ui/Modal';
import { Loading } from '../components/ui/Loading';
import { Dropdown } from '../components/ui/Dropdown';
import MappaZona from '../components/MappaZona';
import { numeroWhatsApp } from '../components/WhatsAppDisponibilita';
import NuovaAttivitaForm from '../components/NuovaAttivitaForm';
import CalcolatorePreventivoListino, { RisultatoCalcolatore } from '../components/CalcolatorePreventivoListino';

// Assicura che API_BASE_URL termini sempre con /api
const _rawBasePatients = import.meta.env.VITE_API_BASE_URL || 'http://localhost:4000/api';
const API_BASE_URL = _rawBasePatients.endsWith('/api') ? _rawBasePatients : _rawBasePatients.replace(/\/$/, '') + '/api';

interface Patient {
  _id: string;
  firstName: string;
  lastName: string;
  birthDate: string;
  address: string;
  assistanceNeeds: string;
  contactPhone?: string;
  email?: string;
  codiceFiscale?: string;
  sesso?: 'M' | 'F';
  luogoNascita?: string;
  provinciaNascita?: string;
  statoNascita?: string;
  codiceFiscaleCalcolato?: boolean;
  diagnosiAmmissione?: string;
  comorbilita?: string;
  allergie?: string;
  caregiverRiferimento?: string;
  caregiverTelefono?: string;
  ruoloContatto?: 'paziente' | 'caregiver';
  pazienteCollegato?: { _id: string; firstName: string; lastName: string } | string;
  tipoGestione?: 'privato' | 'convenzione' | 'consulenza';
  inAccettazione?: boolean;
  inAttesaConferma?: boolean;
  attesaConfermaIl?: string;
  accettatoIl?: string;
  terminato?: boolean;
  terminatoIl?: string;
  categoriaPrivata?: 'diagnostica' | 'prelievi' | 'assistenza_domiciliare' | 'trasporto' | 'visite_mediche' | 'riabilitazione' | 'intermediazione_badanti';
  siat?: {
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
  };
}

interface PatientDocument {
  _id: string;
  patient: string;
  category: 'cartella_clinica' | 'esame' | 'risultato_analisi' | 'consulenza';
  title: string;
  description?: string;
  fileName: string;
  contentType: string;
  uploadedByNome?: string;
  dataCaricamento: string;
  createdAt: string;
}

interface Consenso {
  _id: string;
  patientId: string;
  finalita: { prestazioneSanitaria: boolean; fatturazione: boolean; auditInterno: boolean; ricercaScientifica: boolean };
  datiSensibili: { datiSanitari: boolean; datiEconomici: boolean; immagini: boolean };
  comunicazioneTerzi: { mediciSpecialisti: boolean; struttureSanitarie: boolean; familiari: boolean; assicurazioni: boolean };
  firmatoDa: 'paziente' | 'familiare' | 'tutore';
  nomeFirmatario: string;
  cognomeFirmatario: string;
  dataFirma: string;
  versioneInformativa: string;
  revocato: boolean;
  operatoreEmail: string;
}

const categoryLabels: Record<string, string> = {
  cartella_clinica: 'Cartella Clinica',
  esame: 'Esame',
  risultato_analisi: 'Risultato Analisi',
  consulenza: 'Consulenza',
};

const categoryIcons: Record<string, React.ElementType> = {
  cartella_clinica: FolderOpen,
  esame: TestTube2,
  risultato_analisi: ClipboardList,
  consulenza: Stethoscope,
};

const categoryColors: Record<string, string> = {
  cartella_clinica: 'var(--brand-600)',
  esame: '#06b6d4',
  risultato_analisi: '#10b981',
  consulenza: '#f59e0b',
};

function Patients() {
  const { user, getToken } = useAuth();
  const { isConsulenza, isConvenzione } = useModalita();
  const navigate = useNavigate();
  const [patients, setPatients] = useState<Patient[]>([]);
  const [filteredPatients, setFilteredPatients] = useState<Patient[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const filtriKey = isConsulenza ? 'patients-filtri-consulenza' : isConvenzione ? 'patients-filtri-convenzione' : 'patients-filtri-privato';
  const [searchTerm, setSearchTerm] = useState(() => sessionStorage.getItem(filtriKey + ':search') || '');
  const [preventivoRapidoPaziente, setPreventivoRapidoPaziente] = useState<Patient | null>(null);
  const [preventivoRapidoRighe, setPreventivoRapidoRighe] = useState<{ descrizione: string; quantita: number; prezzoUnitario: number; aliquotaIva: number; tariffarioId: string; tipo?: string }[]>([
    { descrizione: '', quantita: 1, prezzoUnitario: 0, aliquotaIva: 0, tariffarioId: '' },
  ]);
  const [preventivoRapidoCalc, setPreventivoRapidoCalc] = useState(false);
  const [preventivoRapidoData, setPreventivoRapidoData] = useState('');
  const [preventivoRapidoNote, setPreventivoRapidoNote] = useState('');
  const [preventivoRapidoCF, setPreventivoRapidoCF] = useState('');
  const [preventivoRapidoLoading, setPreventivoRapidoLoading] = useState(false);
  const [preventivoRapidoError, setPreventivoRapidoError] = useState('');
  const [tariffarioVoci, setTariffarioVoci] = useState<{ _id: string; categoria: string; nome: string; prezzo: number }[]>([]);
  const TARIFFARIO_CATEGORIE_LABEL: Record<string, string> = {
    prestazioni_infermieristiche: '💉 Prestazioni Infermieristiche',
    esami_strumentali: '📟 Esami Strumentali',
    prelievi: '🩸 Prelievi',
    assistenza_domiciliare: '🏠 Assistenza OSS',
    trasporto: '🚑 Trasporto',
    radiologia: '🩻 Radiologia (RX)',
    ecografia: '🔊 Ecografie / Ecocolordoppler',
    visite_mediche: '🩺 Visite Mediche',
    riabilitazione: '🤸 Riabilitazione',
  };
  const [activeCategoria, setActiveCategoria] = useState<'tutti' | 'diagnostica' | 'prelievi' | 'assistenza_domiciliare' | 'trasporto' | 'visite_mediche' | 'riabilitazione' | 'intermediazione_badanti'>(
    () => (sessionStorage.getItem(filtriKey + ':categoria') as 'tutti' | 'diagnostica' | 'prelievi' | 'assistenza_domiciliare' | 'trasporto' | 'visite_mediche' | 'riabilitazione' | 'intermediazione_badanti') || 'tutti');
  const CATEGORIA_PRIVATA_LABEL: Record<string, string> = {
    diagnostica: '🩻 Diagnostica (RX/Ecografie/Esami strumentali)',
    prelievi: '🩸 Prelievi',
    assistenza_domiciliare: '🏠 Assistenza domiciliare',
    trasporto: '🚑 Trasporto',
    visite_mediche: '🩺 Visite mediche',
    riabilitazione: '🤸 Riabilitazione',
    intermediazione_badanti: '🤝 Intermediazioni',
  };
  const [activeAccettazione, setActiveAccettazione] = useState<'tutti' | 'in_accettazione' | 'attesa_conferma' | 'accettati' | 'terminati'>(
    () => (sessionStorage.getItem(filtriKey + ':accettazione') as 'tutti' | 'in_accettazione' | 'attesa_conferma' | 'accettati' | 'terminati') || 'tutti');
  useEffect(() => {
    sessionStorage.setItem(filtriKey + ':search', searchTerm);
    sessionStorage.setItem(filtriKey + ':categoria', activeCategoria);
    sessionStorage.setItem(filtriKey + ':accettazione', activeAccettazione);
  }, [filtriKey, searchTerm, activeCategoria, activeAccettazione]);
  const [formData, setFormData] = useState({
    firstName: '',
    lastName: '',
    birthDate: '',
    address: '',
    assistanceNeeds: '',
    categoriaPrivata: 'diagnostica' as string,
    contactPhone: '',
    email: '',
    codiceFiscale: '',
    sesso: '' as '' | 'M' | 'F',
    luogoNascita: '',
    provinciaNascita: '',
    statoNascita: '',
    natoEstero: false,
    tipoGestione: 'privato' as 'privato' | 'convenzione' | 'consulenza',
    inAccettazione: false,
    inAttesaConferma: false,
    terminato: false,
    ruoloContatto: 'paziente' as 'paziente' | 'caregiver',
    pazienteCollegato: ''
  });
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [sendingConsentId, setSendingConsentId] = useState<string | null>(null);
  const [sentConsentIds, setSentConsentIds] = useState<Set<string>>(new Set());

  // Modifica paziente e verifica indirizzo
  const [editingPatient, setEditingPatient] = useState<Patient | null>(null);
  const [suggerimentiIndirizzo, setSuggerimentiIndirizzo] = useState<any[]>([]);
  const [cercandoIndirizzo, setCercandoIndirizzo] = useState(false);
  const [indirizzoCoords, setIndirizzoCoords] = useState<{ lat: number; lng: number } | null>(null);

  // Generatore codice fiscale — autocomplete comune/stato di nascita
  const [suggComuni, setSuggComuni] = useState<{ code: string; sigla: string; nome: string }[]>([]);
  const [suggStati, setSuggStati] = useState<{ code: string; sigla: string; nome: string }[]>([]);
  const [cfLoading, setCfLoading] = useState(false);
  const debounceComuni = useRef<ReturnType<typeof setTimeout>>();
  const debounceStati = useRef<ReturnType<typeof setTimeout>>();

  // Document management state
  const [selectedPatient, setSelectedPatient] = useState<Patient | null>(null);
  const [percorsoPatient, setPercorsoPatient] = useState<Patient | null>(null);
  const [percorsoData, setPercorsoData] = useState<any | null>(null);
  const [percorsoLoading, setPercorsoLoading] = useState(false);
  const [documents, setDocuments] = useState<PatientDocument[]>([]);
  const [showDocumentsModal, setShowDocumentsModal] = useState(false);
  const [attivitaPatient, setAttivitaPatient] = useState<Patient | null>(null);
  const [chatPatient, setChatPatient] = useState<Patient | null>(null);
  const [selectedCategory, setSelectedCategory] = useState<string>('');
  const [uploading, setUploading] = useState(false);
  const [uploadForm, setUploadForm] = useState({ title: '', description: '', category: '' as string });
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Stato modal dati clinici ADI
  const [showDatiCliniciModal, setShowDatiCliniciModal] = useState(false);
  const [datiCliniciPaziente, setDatiCliniciPaziente] = useState<Patient | null>(null);
  const [datiCliniciForm, setDatiCliniciForm] = useState({ codiceFiscale: '', diagnosiAmmissione: '', comorbilita: '', allergie: '', caregiverRiferimento: '', caregiverTelefono: '' });
  const [salvandoDatiCliniciADI, setSalvandoDatiCliniciADI] = useState(false);

  // Stato modal visualizzazione anagrafica
  const [showAnagraficaModal, setShowAnagraficaModal] = useState(false);
  const [selectedAnagrafica, setSelectedAnagrafica] = useState<Patient | null>(null);

  // Stato modal contratto d'incarico
  const [showContrattoModal, setShowContrattoModal] = useState(false);
  const [contrattoPatient, setContrattoPatient] = useState<Patient | null>(null);
  const [contrattoProfilo, setContrattoProfilo] = useState<'Operatore generale' | 'Assistente familiare'>('Operatore generale');
  const [contrattoImporto, setContrattoImporto] = useState('150');
  const [contrattoEmail, setContrattoEmail] = useState('');
  const [contrattoLoading, setContrattoLoading] = useState(false);
  const [contrattoPreventivi, setContrattoPreventivi] = useState<{ _id: string; numero: string; totale: number; data: string }[]>([]);
  const [contrattoPreventivoId, setContrattoPreventivoId] = useState('');
  const [contrattoAllegato, setContrattoAllegato] = useState<File | null>(null);

  // Stato modal mandato RX Team (foglio di accompagnamento diagnostica domiciliare)
  const [showRxTeamModal, setShowRxTeamModal] = useState(false);
  const [rxTeamPatient, setRxTeamPatient] = useState<Patient | null>(null);
  const [rxTeamEsami, setRxTeamEsami] = useState<Record<string, { attivo: boolean; dettaglio: string }>>({
    rx_domiciliare: { attivo: false, dettaglio: '' },
    ecografia_domiciliare: { attivo: false, dettaglio: '' },
    ecocolordoppler: { attivo: false, dettaglio: '' },
    ecocolordoppler_tsa: { attivo: false, dettaglio: '' },
    altro: { attivo: false, dettaglio: '' },
  });
  const [rxTeamPrescrizione, setRxTeamPrescrizione] = useState<'allegata' | 'da_consegnare' | 'non_prevista'>('non_prevista');
  const [rxTeamQuesitoClinico, setRxTeamQuesitoClinico] = useState('');
  const [rxTeamCompenso, setRxTeamCompenso] = useState('');
  const [rxTeamDataEsecuzione, setRxTeamDataEsecuzione] = useState('');
  const [rxTeamFasciaOraria, setRxTeamFasciaOraria] = useState('');
  const [rxTeamReferente, setRxTeamReferente] = useState('');
  const [rxTeamRecapitoNote, setRxTeamRecapitoNote] = useState('');
  const [rxTeamAccesso, setRxTeamAccesso] = useState<Record<string, boolean>>({
    allettato: false, deambulante: false, carrozzina: false, ascensore: false, scaleAccessoDifficoltoso: false, ossigenoterapia: false,
  });
  const [rxTeamNoteOrganizzative, setRxTeamNoteOrganizzative] = useState('');
  const [rxTeamEmail, setRxTeamEmail] = useState('');
  const [rxTeamLoading, setRxTeamLoading] = useState(false);

  // Stato modal consenso GDPR
  const [showConsensoModal, setShowConsensoModal] = useState(false);
  const [consensoPaziente, setConsensoPaziente] = useState<Patient | null>(null);
  const [activeConsenso, setActiveConsenso] = useState<Consenso | null>(null);
  const [consensoLoading, setConsensoLoading] = useState(false);
  const [firmaConsenso, setFirmaConsenso] = useState('');
  const [firmaConsensoNome, setFirmaConsensoNome] = useState('');
  const [firmaConsensoRuolo, setFirmaConsensoRuolo] = useState<'paziente' | 'familiare' | 'tutore'>('paziente');
  const [salvandoConsenso, setSalvandoConsenso] = useState(false);
  const [consensoSalvato, setConsensoSalvato] = useState<false | 'ok' | 'email'>(false);
  const [emailConsenso, setEmailConsenso] = useState('');

  useEffect(() => {
    loadPatients();
  }, []);

  useEffect(() => {
    filterPatients();
  }, [searchTerm, patients, activeCategoria, activeAccettazione]);

  const loadPatients = async () => {
    try {
      const response = await api.get(isConsulenza ? '/patients?tipo=consulenza' : isConvenzione ? '/patients?tipo=convenzione' : '/patients?tipo=privato');
      setPatients(response.data);
    } catch (error) {
      console.error('Errore caricamento pazienti', error);
    } finally {
      setLoading(false);
    }
  };

  const filterPatients = () => {
    let filtered = patients;

    if (activeCategoria !== 'tutti') {
      filtered = filtered.filter(p =>
        p.categoriaPrivata === activeCategoria ||
        (p.tipoGestione === 'privato' && !p.categoriaPrivata && activeCategoria === 'diagnostica')
      );
    }

    if (activeAccettazione === 'in_accettazione') {
      filtered = filtered.filter(p => p.inAccettazione === true && p.terminato !== true);
    } else if (activeAccettazione === 'attesa_conferma') {
      filtered = filtered.filter(p => p.inAttesaConferma === true && p.terminato !== true);
    } else if (activeAccettazione === 'accettati') {
      filtered = filtered.filter(p => p.inAccettazione !== true && p.terminato !== true && !!p.accettatoIl);
    } else if (activeAccettazione === 'terminati') {
      filtered = filtered.filter(p => p.terminato === true);
    }

    if (searchTerm.trim()) {
      const term = searchTerm.toLowerCase();
      filtered = filtered.filter(patient => {
        const fullName = `${patient.firstName} ${patient.lastName}`.toLowerCase();
        return (
          fullName.includes(term) ||
          patient.firstName.toLowerCase().includes(term) ||
          patient.lastName.toLowerCase().includes(term) ||
          patient._id.toLowerCase().includes(term)
        );
      });
    }

    setFilteredPatients(filtered);
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError('');
    setSuccess('');

    if (formData.ruoloContatto === 'caregiver' && !formData.pazienteCollegato) {
      setError('Hai selezionato Caregiver: collega il paziente di cui si occupa (o cambia il ruolo in Paziente).');
      return;
    }

    if (!editingPatient) {
      if (!formData.contactPhone?.trim() || !formData.email?.trim()) {
        setError('Per creare un nuovo paziente servono obbligatoriamente: telefono ed email.');
        return;
      }
      // Alla creazione i dati di nascita sono vincolanti: servono al codice fiscale e alle fatture
      if (formData.ruoloContatto !== 'caregiver'
        && (!formData.sesso || (!formData.natoEstero && (!formData.luogoNascita?.trim() || !formData.provinciaNascita?.trim())) || (formData.natoEstero && !formData.statoNascita?.trim()))) {
        setError('Dati di nascita obbligatori per il codice fiscale: indica sesso e comune+provincia (o stato estero) di nascita, scegliendoli dai suggerimenti.');
        return;
      }
      if (!formData.codiceFiscale?.trim()
        && (!formData.sesso || !formData.birthDate || (!formData.natoEstero && !formData.luogoNascita?.trim()) || (formData.natoEstero && !formData.statoNascita?.trim()))) {
        setError('Codice fiscale mancante: inseriscilo a mano oppure compila sesso e luogo/stato di nascita e premi "Genera".');
        return;
      }
    }

    try {
      if (editingPatient) {
        const vecchiaGestione = editingPatient.tipoGestione || 'privato';
        const nuovaGestione = formData.tipoGestione || 'privato';
        if (vecchiaGestione !== nuovaGestione) {
          const nomiGestione: Record<string, string> = { privato: 'Privato', convenzione: 'SIAT', consulenza: 'Intermediazioni' };
          const nomiArea: Record<string, string> = { privato: 'Pazienti Privati', convenzione: 'Pazienti Convenzione SIAT', consulenza: 'Pazienti Intermediazioni' };
          const msg = `Vuoi cambiare gestione del paziente da ${nomiGestione[vecchiaGestione] || 'Privato'} a ${nomiGestione[nuovaGestione] || 'Privato'}?\n\nI dati del paziente verranno spostati nell'area ${nomiArea[nuovaGestione] || 'Pazienti Privati'}.`;
          if (!confirm(msg)) return;
        }
        const payload = { ...formData } as any;
        if (isConsulenza) { payload.tipoGestione = 'consulenza'; payload.categoriaPrivata = 'intermediazione_badanti'; }
        if (payload.tipoGestione === 'convenzione') payload.categoriaPrivata = undefined;
        await api.patch(`/patients/${editingPatient._id}`, payload);
        setSuccess('Paziente aggiornato con successo!');
      } else {
        const payload = { ...formData } as any;
        if (isConsulenza) { payload.tipoGestione = 'consulenza'; payload.categoriaPrivata = 'intermediazione_badanti'; }
        if (payload.tipoGestione === 'convenzione') payload.categoriaPrivata = undefined;
        await api.post('/patients', payload);
        setSuccess('Paziente salvato con successo!');
      }
      setFormData({
        firstName: '',
        lastName: '',
        birthDate: '',
        address: '',
        assistanceNeeds: '',
        categoriaPrivata: 'diagnostica',
        contactPhone: '',
        email: '',
        codiceFiscale: '',
        sesso: '',
        luogoNascita: '',
        provinciaNascita: '',
        statoNascita: '',
        natoEstero: false,
        tipoGestione: 'privato',
        inAccettazione: false,
        inAttesaConferma: false,
        terminato: false,
        ruoloContatto: 'paziente',
        pazienteCollegato: ''
      });
      setEditingPatient(null);
      setIndirizzoCoords(null);
      setSuggerimentiIndirizzo([]);
      setShowForm(false);
      loadPatients();
      setTimeout(() => setSuccess(''), 3000);
    } catch (err: any) {
      setError(err.response?.data?.message || 'Impossibile salvare il paziente. Riprova.');
    }
  };

  const apriCreazionePaziente = () => {
    if (showForm) {
      setShowForm(false);
    } else {
      setFormData({ firstName: '', lastName: '', birthDate: '', address: '', assistanceNeeds: '', categoriaPrivata: 'diagnostica', contactPhone: '', email: '', codiceFiscale: '', sesso: '', luogoNascita: '', provinciaNascita: '', statoNascita: '', natoEstero: false, tipoGestione: 'privato', inAccettazione: false, inAttesaConferma: false, terminato: false, ruoloContatto: 'paziente', pazienteCollegato: '' });
      setEditingPatient(null);
      setSuggerimentiIndirizzo([]);
      setIndirizzoCoords(null);
      setShowForm(true);
    }
  };

  const apriModificaPaziente = (patient: Patient) => {
    setFormData({
      firstName: patient.firstName,
      lastName: patient.lastName,
      birthDate: patient.birthDate ? patient.birthDate.split('T')[0] : '',
      address: patient.address,
      assistanceNeeds: patient.assistanceNeeds,
      categoriaPrivata: patient.categoriaPrivata || 'diagnostica',
      contactPhone: patient.contactPhone || '',
      email: patient.email || '',
      codiceFiscale: patient.codiceFiscale || '',
      sesso: patient.sesso || '',
      luogoNascita: patient.luogoNascita || '',
      provinciaNascita: patient.provinciaNascita || '',
      statoNascita: patient.statoNascita || '',
      natoEstero: !!patient.statoNascita,
      tipoGestione: patient.tipoGestione || 'privato',
      inAccettazione: patient.inAccettazione === true,
      inAttesaConferma: patient.inAttesaConferma === true,
      terminato: patient.terminato === true,
      ruoloContatto: patient.ruoloContatto === 'caregiver' ? 'caregiver' : 'paziente',
      pazienteCollegato: typeof patient.pazienteCollegato === 'object' ? patient.pazienteCollegato?._id || '' : patient.pazienteCollegato || '',
    });
    setEditingPatient(patient);
    setSuggerimentiIndirizzo([]);
    setIndirizzoCoords(null);
    setShowForm(true);
  };

  // Autocomplete comune/stato di nascita per il generatore CF
  const cercaLuoghi = (tipo: 'comuni' | 'stati', testo: string) => {
    const ref = tipo === 'comuni' ? debounceComuni : debounceStati;
    clearTimeout(ref.current);
    if (testo.trim().length < 2) { (tipo === 'comuni' ? setSuggComuni : setSuggStati)([]); return; }
    ref.current = setTimeout(async () => {
      try {
        const res = await api.get(`/utilita/${tipo}`, { params: { q: testo } });
        (tipo === 'comuni' ? setSuggComuni : setSuggStati)(res.data || []);
      } catch { /* autocomplete silenzioso */ }
    }, 250);
  };

  const generaCodiceFiscale = async () => {
    if (cfLoading) return;
    setCfLoading(true);
    try {
      const res = await api.post('/utilita/codice-fiscale', {
        nome: formData.firstName,
        cognome: formData.lastName,
        nascita: formData.birthDate,
        sesso: formData.sesso || undefined,
        comune: formData.luogoNascita || undefined,
        provincia: formData.provinciaNascita || undefined,
        statoEstero: formData.natoEstero ? (formData.statoNascita || undefined) : undefined,
      });
      const cf = res.data?.codiceFiscale;
      if (!cf) return;
      if (formData.codiceFiscale && formData.codiceFiscale !== cf
        && !confirm(`Il CF calcolato è ${cf}, diverso da quello inserito (${formData.codiceFiscale}).\n\nSostituirlo con quello calcolato?`)) return;
      setFormData(p => ({ ...p, codiceFiscale: cf }));
      setSuccess(`Codice fiscale calcolato: ${cf}`);
      setTimeout(() => setSuccess(''), 3000);
    } catch (err: any) {
      alert(err?.response?.data?.message || 'Per calcolare il CF servono: nome, cognome, data di nascita, sesso e luogo di nascita.');
    } finally {
      setCfLoading(false);
    }
  };

  const segnaAccettato = async (patient: Patient) => {
    if (!confirm(`Segnare ${patient.firstName} ${patient.lastName} come ACCETTATO? Uscirà dalla fase di accettazione.`)) return;
    try {
      await api.patch(`/patients/${patient._id}`, { accetta: true });
      loadPatients();
      setSuccess('✅ Paziente segnato come accettato');
      setTimeout(() => setSuccess(''), 3000);
    } catch (err: any) {
      alert(err?.response?.data?.message || 'Errore aggiornamento paziente');
    }
  };

  const segnaAttesaConferma = async (patient: Patient) => {
    if (!confirm(`Spostare ${patient.firstName} ${patient.lastName} in "Attesa conferma"? Finisce nello slot dei pazienti lavorati in attesa di decisione.`)) return;
    try {
      await api.patch(`/patients/${patient._id}`, { inAttesaConferma: true });
      loadPatients();
      setSuccess('🕓 Paziente spostato in Attesa conferma');
      setTimeout(() => setSuccess(''), 3000);
    } catch (err: any) {
      alert(err?.response?.data?.message || 'Errore aggiornamento paziente');
    }
  };

  // Cambio stato rapido dalla scheda: accettazione / attesa conferma / accettato / terminato
  const STATI_PAZIENTE: Record<string, { label: string; payload: any }> = {
    accettazione: { label: 'In accettazione', payload: { inAccettazione: true } },
    attesa: { label: 'Attesa conferma', payload: { inAttesaConferma: true } },
    accettato: { label: 'Accettato', payload: { accetta: true, terminato: false } },
    terminato: { label: 'Terminato', payload: { terminato: true } },
  };

  const statoPaziente = (p: Patient) =>
    p.terminato ? 'terminato' : p.inAccettazione ? 'accettazione' : p.inAttesaConferma ? 'attesa' : 'accettato';

  const cambiaStatoPaziente = async (patient: Patient, stato: string) => {
    const target = STATI_PAZIENTE[stato];
    if (!target || stato === statoPaziente(patient)) return;
    if (!confirm(`Spostare ${patient.firstName} ${patient.lastName} in "${target.label}"?`)) return;
    try {
      await api.patch(`/patients/${patient._id}`, target.payload);
      loadPatients();
      setSuccess(`✅ ${patient.firstName} ${patient.lastName} → ${target.label}`);
      setTimeout(() => setSuccess(''), 3000);
    } catch (err: any) {
      alert(err?.response?.data?.message || 'Errore aggiornamento stato paziente');
    }
  };

  const apriPreventivoRapido = async (patient: Patient) => {
    setPreventivoRapidoPaziente(patient);
    setPreventivoRapidoRighe([{ descrizione: '', quantita: 1, prezzoUnitario: 0, aliquotaIva: 0, tariffarioId: '' }]);
    setPreventivoRapidoCalc(false);
    setPreventivoRapidoData(new Date().toISOString().split('T')[0]);
    setPreventivoRapidoNote('');
    setPreventivoRapidoCF(patient.codiceFiscale || '');
    setPreventivoRapidoError('');
    if (tariffarioVoci.length === 0) {
      try {
        const res = await api.get('/tariffario', { params: { soloAttivi: 'true' } });
        setTariffarioVoci(res.data);
      } catch { /* tariffario non disponibile, resta vuoto */ }
    }
  };

  const chiudiPreventivoRapido = () => {
    setPreventivoRapidoPaziente(null);
    setPreventivoRapidoCalc(false);
    setPreventivoRapidoError('');
    setPreventivoRapidoLoading(false);
  };

  // Il calcolatore dal listino (stessa UI della landing pubblica) riempie le righe
  const applicaCalcolatorePreventivoRapido = (r: RisultatoCalcolatore) => {
    setPreventivoRapidoRighe(r.prestazioni.map(p => ({
      descrizione: p.descrizione,
      quantita: p.quantita,
      prezzoUnitario: p.prezzoUnitario,
      aliquotaIva: p.aliquotaIva ?? 0,
      tariffarioId: '',
      tipo: p.tipo,
    })));
    setPreventivoRapidoCalc(false);
  };

  const aggiornaRigaPreventivoRapido = (i: number, field: 'descrizione' | 'quantita' | 'prezzoUnitario' | 'aliquotaIva', value: string | number) => {
    setPreventivoRapidoRighe(prev => prev.map((r, j) => j === i ? { ...r, [field]: value } : r));
  };

  const selezionaTariffarioRiga = (i: number, tariffarioId: string) => {
    const voce = tariffarioVoci.find(v => v._id === tariffarioId);
    setPreventivoRapidoRighe(prev => prev.map((r, j) => j === i
      ? { ...r, tariffarioId, descrizione: voce ? voce.nome : r.descrizione, prezzoUnitario: voce ? voce.prezzo : r.prezzoUnitario }
      : r));
  };

  const aggiungiRigaPreventivoRapido = () => {
    setPreventivoRapidoRighe(prev => [...prev, { descrizione: '', quantita: 1, prezzoUnitario: 0, aliquotaIva: 0, tariffarioId: '' }]);
  };

  const rimuoviRigaPreventivoRapido = (i: number) => {
    setPreventivoRapidoRighe(prev => prev.filter((_, j) => j !== i));
  };

  const totalePreventivoRapido = preventivoRapidoRighe.reduce((acc, r) => {
    const importo = (Number(r.quantita) || 0) * (Number(r.prezzoUnitario) || 0);
    return { imponibile: acc.imponibile + importo, iva: acc.iva + importo * ((Number(r.aliquotaIva) || 0) / 100) };
  }, { imponibile: 0, iva: 0 });

  const generaPreventivoRapido = async (e: FormEvent) => {
    e.preventDefault();
    if (!preventivoRapidoPaziente) return;
    const righeValide = preventivoRapidoRighe.filter(r => r.descrizione.trim() && (Number(r.prezzoUnitario) || 0) !== 0);
    if (righeValide.length === 0) {
      setPreventivoRapidoError('Inserisci almeno una prestazione con descrizione e importo.');
      return;
    }
    setPreventivoRapidoError('');
    setPreventivoRapidoLoading(true);
    try {
      const cfPulito = preventivoRapidoCF.trim().toUpperCase();
      if (cfPulito && cfPulito !== (preventivoRapidoPaziente.codiceFiscale || '')) {
        await api.patch(`/patients/${preventivoRapidoPaziente._id}`, { codiceFiscale: cfPulito });
        setPatients(prev => prev.map(p => p._id === preventivoRapidoPaziente._id ? { ...p, codiceFiscale: cfPulito } : p));
        setFilteredPatients(prev => prev.map(p => p._id === preventivoRapidoPaziente._id ? { ...p, codiceFiscale: cfPulito } : p));
      }
      const res = await api.post('/fatturazione-documenti', {
        tipo: 'preventivo',
        patient: preventivoRapidoPaziente._id,
        dataPrestazione: preventivoRapidoData || undefined,
        note: preventivoRapidoNote || undefined,
        prestazioni: righeValide.map(r => ({
          descrizione: r.descrizione.trim(),
          quantita: Number(r.quantita) || 1,
          prezzoUnitario: Number(r.prezzoUnitario) || 0,
          aliquotaIva: Number(r.aliquotaIva) || 0,
          tipo: r.tipo || undefined,
        })),
      });
      const docCreato = res.data;
      const emailPaziente = preventivoRapidoPaziente.email || '';
      const telPaziente = preventivoRapidoPaziente.contactPhone || '';
      let msg = `✅ Preventivo ${docCreato?.numero || ''} generato! Lo trovi in Gestione Fatturazione — NON inviato al paziente.`;
      let inviato = false;
      if (emailPaziente && confirm(`Preventivo ${docCreato?.numero || ''} generato.\n\nInviarlo subito via EMAIL a ${emailPaziente}?\n(OK = email · Annulla = offro WhatsApp o niente)`)) {
        try {
          await api.post(`/fatturazione-documenti/${docCreato._id}/invia-email`, {
            email: emailPaziente,
            nome: `${preventivoRapidoPaziente.firstName} ${preventivoRapidoPaziente.lastName}`.trim(),
          });
          msg = `✅ Preventivo ${docCreato.numero} generato e inviato via email a ${emailPaziente}.`;
          inviato = true;
        } catch {
          msg = `⚠️ Preventivo ${docCreato.numero} generato ma email NON inviata — riprova da Gestione Fatturazione.`;
        }
      }
      if (!inviato && telPaziente && numeroWhatsApp(telPaziente) && confirm(`Inviarlo via WHATSAPP al ${telPaziente}?\nSi apre WhatsApp con il link per visionare e firmare il preventivo.`)) {
        try {
          const l = await api.post(`/fatturazione-documenti/${docCreato._id}/link-condivisione`);
          const testo = `Buongiorno ${preventivoRapidoPaziente.firstName || ''}, le inviamo il preventivo ${docCreato.numero} di Abbraccio Cure Domiciliari.\n\nPuoi visionarlo e firmarlo online da questo link:\n${l.data.url}`;
          window.open(`https://wa.me/${numeroWhatsApp(telPaziente)}?text=${encodeURIComponent(testo)}`, '_blank');
          msg = `✅ Preventivo ${docCreato.numero} generato — WhatsApp aperto per l'invio a ${telPaziente}.`;
        } catch {
          msg = `⚠️ Preventivo ${docCreato.numero} generato ma link WhatsApp non creato — riprova da Gestione Fatturazione.`;
        }
      }
      setSuccess(msg);
      setTimeout(() => setSuccess(''), 5000);
      chiudiPreventivoRapido();
    } catch (err: any) {
      setPreventivoRapidoError(err?.response?.data?.message || 'Errore nella generazione del preventivo');
    } finally {
      setPreventivoRapidoLoading(false);
    }
  };

  const riattivaPaziente = async (patient: Patient) => {
    if (!confirm(`Riattivare ${patient.firstName} ${patient.lastName}? Tornerà tra i pazienti attivi e potrai assegnargli un nuovo piano.`)) return;
    try {
      await api.patch(`/patients/${patient._id}`, { terminato: false });
      loadPatients();
      setSuccess('↩ Paziente riattivato');
      setTimeout(() => setSuccess(''), 3000);
    } catch (err: any) {
      alert(err?.response?.data?.message || 'Errore riattivazione paziente');
    }
  };

  const apriContrattoModal = (patient: Patient) => {
    setContrattoPatient(patient);
    const profiloIniziale = patient.categoriaPrivata === 'intermediazione_badanti' ? 'Assistente familiare' : 'Operatore generale';
    setContrattoProfilo(profiloIniziale);
    setContrattoImporto(profiloIniziale === 'Assistente familiare' ? '250' : '150');
    setContrattoEmail(patient.email || '');
    setContrattoLoading(false);
    setContrattoPreventivoId('');
    setContrattoAllegato(null);
    setContrattoPreventivi([]);
    setShowContrattoModal(true);
    api.get('/fatturazione-documenti', { params: { patient: patient._id, tipo: 'preventivo' } })
      .then(res => setContrattoPreventivi((res.data || []).map((d: any) => ({ _id: d._id, numero: d.numero, totale: d.totale, data: d.data }))))
      .catch(() => setContrattoPreventivi([]));
  };

  const inviaConsensoEmail = async (patient: Patient) => {
    if (!patient.email) {
      alert('Il paziente non ha un indirizzo email. Aggiungilo in anagrafica.');
      return;
    }
    setSendingConsentId(patient._id);
    try {
      await api.post(`/gdpr/consenso/${patient._id}/invia-firma`, { email: patient.email });
      setSentConsentIds(prev => new Set(prev).add(patient._id));
      setSuccess('✅ Email con link firma consenso inviata');
      setTimeout(() => setSuccess(''), 3000);
    } catch (err: any) {
      alert(err?.response?.data?.message || 'Errore invio consenso');
    } finally {
      setSendingConsentId(null);
    }
  };

  const chiudiContrattoModal = () => {
    setShowContrattoModal(false);
    setContrattoPatient(null);
    setContrattoLoading(false);
    setContrattoPreventivoId('');
    setContrattoAllegato(null);
    setContrattoPreventivi([]);
  };

  const creaContratto = async () => {
    if (!contrattoPatient) return;
    setContrattoLoading(true);
    try {
      const res = await api.post('/contratti-pazienti', {
        patient: contrattoPatient._id,
        profilo: contrattoProfilo,
        email: contrattoEmail,
        importo: Number(contrattoImporto) || (contrattoProfilo === 'Assistente familiare' ? 250 : 150),
        preventivoId: contrattoPreventivoId || undefined,
      });
      const id = res.data._id as string;
      // Allega file preventivo caricato manualmente (se presente)
      if (contrattoAllegato) {
        const fd = new FormData();
        fd.append('file', contrattoAllegato);
        await api.post(`/contratti-pazienti/${id}/allegato`, fd);
      }
      return id;
    } catch (err: any) {
      alert(err?.response?.data?.message || 'Errore nella creazione del contratto');
      return null;
    } finally {
      setContrattoLoading(false);
    }
  };

  const stampaContratto = async () => {
    const id = await creaContratto();
    if (id) {
      const res = await api.get(`/contratti-pazienti/${id}/pdf`, { responseType: 'blob' });
      const blob = new Blob([res.data], { type: 'text/html' });
      const url = URL.createObjectURL(blob);
      window.open(url, '_blank');
    }
  };

  const inviaContrattoEmail = async () => {
    if (!contrattoEmail) {
      alert('Inserisci un indirizzo email');
      return;
    }
    const id = await creaContratto();
    if (id) {
      try {
        setContrattoLoading(true);
        await api.post(`/contratti-pazienti/${id}/invia-email`, { email: contrattoEmail });
        alert('Email di firma inviata');
        chiudiContrattoModal();
      } catch (err: any) {
        alert(err?.response?.data?.message || "Errore nell'invio dell'email");
      } finally {
        setContrattoLoading(false);
      }
    }
  };

  const apriRxTeamModal = (patient: Patient) => {
    setRxTeamPatient(patient);
    setRxTeamEsami({
      rx_domiciliare: { attivo: false, dettaglio: '' },
      ecografia_domiciliare: { attivo: false, dettaglio: '' },
      ecocolordoppler: { attivo: false, dettaglio: '' },
      ecocolordoppler_tsa: { attivo: false, dettaglio: '' },
      altro: { attivo: false, dettaglio: '' },
    });
    setRxTeamPrescrizione('non_prevista');
    setRxTeamQuesitoClinico('');
    setRxTeamCompenso('');
    setRxTeamDataEsecuzione('');
    setRxTeamFasciaOraria('');
    setRxTeamReferente('');
    setRxTeamRecapitoNote('');
    setRxTeamAccesso({ allettato: false, deambulante: false, carrozzina: false, ascensore: false, scaleAccessoDifficoltoso: false, ossigenoterapia: false });
    setRxTeamNoteOrganizzative('');
    setRxTeamEmail(patient.email || '');
    setRxTeamLoading(false);
    setShowRxTeamModal(true);
  };

  const chiudiRxTeamModal = () => {
    setShowRxTeamModal(false);
    setRxTeamPatient(null);
    setRxTeamLoading(false);
  };

  const creaMandatoRxTeam = async () => {
    if (!rxTeamPatient) return null;
    const esamiSelezionati = Object.entries(rxTeamEsami)
      .filter(([, v]) => v.attivo)
      .map(([tipo, v]) => ({ tipo, dettaglio: v.dettaglio }));
    if (esamiSelezionati.length === 0) {
      alert('Seleziona almeno un esame richiesto');
      return null;
    }
    if (!rxTeamCompenso || isNaN(Number(rxTeamCompenso))) {
      alert('Inserisci il compenso dell\'esame');
      return null;
    }
    setRxTeamLoading(true);
    try {
      const res = await api.post('/mandati-rx-team', {
        patient: rxTeamPatient._id,
        esami: esamiSelezionati,
        prescrizioneMedica: rxTeamPrescrizione,
        quesitoClinico: rxTeamQuesitoClinico,
        compenso: Number(rxTeamCompenso),
        dataEsecuzione: rxTeamDataEsecuzione,
        fasciaOraria: rxTeamFasciaOraria,
        referenteRxTeam: rxTeamReferente,
        recapitoNote: rxTeamRecapitoNote,
        accessoInfo: rxTeamAccesso,
        noteOrganizzative: rxTeamNoteOrganizzative,
        email: rxTeamEmail,
      });
      return res.data._id as string;
    } catch (err: any) {
      alert(err?.response?.data?.message || 'Errore nella creazione del mandato RX Team');
      return null;
    } finally {
      setRxTeamLoading(false);
    }
  };

  const stampaMandatoRxTeam = async () => {
    const id = await creaMandatoRxTeam();
    if (id) {
      const res = await api.get(`/mandati-rx-team/${id}/pdf`, { responseType: 'blob' });
      const blob = new Blob([res.data], { type: 'application/pdf' });
      const url = window.URL.createObjectURL(blob);
      window.open(url, '_blank');
    }
  };

  const inviaMandatoRxTeamEmail = async () => {
    if (!rxTeamEmail) {
      alert('Inserisci un indirizzo email');
      return;
    }
    const id = await creaMandatoRxTeam();
    if (id) {
      try {
        setRxTeamLoading(true);
        await api.post(`/mandati-rx-team/${id}/invia-email`, { email: rxTeamEmail });
        alert('Email di firma inviata');
        chiudiRxTeamModal();
      } catch (err: any) {
        alert(err?.response?.data?.message || "Errore nell'invio dell'email");
      } finally {
        setRxTeamLoading(false);
      }
    }
  };

  const cercaIndirizzo = async () => {
    const q = formData.address.trim();
    if (!q) return;
    setCercandoIndirizzo(true);
    setSuggerimentiIndirizzo([]);
    setIndirizzoCoords(null);
    try {
      const res = await fetch(`https://nominatim.openstreetmap.org/search?format=json&limit=5&addressdetails=1&q=${encodeURIComponent(q)}&accept-language=it`, {
        headers: { 'Accept-Language': 'it' },
      });
      const data = await res.json();
      setSuggerimentiIndirizzo(Array.isArray(data) ? data : []);
    } catch (err) {
      console.error('Errore ricerca indirizzo', err);
      setSuggerimentiIndirizzo([]);
    } finally {
      setCercandoIndirizzo(false);
    }
  };

  const selezionaIndirizzo = (item: any) => {
    // Il civico digitato non deve sparire: se OSM non lo conosce lo reintegriamo
    const typed = formData.address;
    const civico = (typed.match(/\d+[a-zA-Z]?(?:\s*\/\s*[a-zA-Z0-9]+)?/g) || []).pop();
    let addr = String(item.display_name || '');
    if (civico && !item.address?.house_number && !addr.includes(civico)) {
      const [via, ...resto] = addr.split(',');
      addr = resto.length ? `${via.trim()} ${civico},${resto.join(',')}` : `${via.trim()} ${civico}`;
    }
    setFormData(prev => ({ ...prev, address: addr }));
    setIndirizzoCoords({ lat: parseFloat(item.lat), lng: parseFloat(item.lon) });
    setSuggerimentiIndirizzo([]);
  };

  const handleInputChange = (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    const { name, value } = event.target;
    setFormData(prev => ({ ...prev, [name]: value }));
  };

  const loadActiveConsenso = async (patientId: string) => {
    try {
      setConsensoLoading(true);
      const response = await api.get(`/gdpr/consenso/${patientId}`);
      setActiveConsenso(response.data.consenso || null);
    } catch (error) {
      setActiveConsenso(null);
    } finally {
      setConsensoLoading(false);
    }
  };

  const openDocumentsModal = async (patient: Patient) => {
    setSelectedPatient(patient);
    setSelectedCategory('');
    await Promise.all([loadPatientDocuments(patient._id), loadActiveConsenso(patient._id)]);
    setShowDocumentsModal(true);
  };

  const apriPercorso = async (patient: Patient) => {
    setPercorsoPatient(patient);
    setPercorsoData(null);
    setPercorsoLoading(true);
    try {
      const res = await api.get(`/patients/${patient._id}/percorso`);
      setPercorsoData(res.data);
    } catch {
      setPercorsoData({ errore: true });
    } finally {
      setPercorsoLoading(false);
    }
  };

  const closePercorso = () => {
    setPercorsoPatient(null);
    setPercorsoData(null);
  };

  const toggleCafPaziente = async (paziente: any, importoSuggerito: number, patient: Patient) => {
    const attiva = !paziente?.cafAttivo;
    let importo: number | undefined;
    if (attiva) {
      const sug = Number(paziente?.cafImporto ?? importoSuggerito) || 0;
      const resp = window.prompt('Quota CAF mensile netta (senza IVA) — modificabile in seguito:', sug ? String(sug) : '');
      if (resp === null) return;
      const v = Number(String(resp).replace(',', '.'));
      if (!Number.isFinite(v) || v < 0) { alert('Importo non valido'); return; }
      importo = v;
    }
    try {
      await api.patch(`/patients/${paziente?._id || patient._id}/caf`, { attivo: attiva, ...(importo !== undefined ? { importo } : {}) });
      await apriPercorso(patient);
    } catch (err: any) {
      alert(err?.response?.data?.message || 'Errore aggiornamento CAF');
    }
  };

  const closeDocumentsModal = () => {
    setShowDocumentsModal(false);
    setSelectedPatient(null);
    setDocuments([]);
    setUploadForm({ title: '', description: '', category: '' });
    setActiveConsenso(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const loadPatientDocuments = async (patientId: string) => {
    try {
      const token = getToken();
      if (!token) return;

      const params = selectedCategory ? { category: selectedCategory } : {};
      const response = await api.get(`/documents/patients/${patientId}/documents`, {
        params,
        headers: { Authorization: `Bearer ${token}` }
      });
      setDocuments(response.data);
    } catch (error) {
      console.error('Errore caricamento documenti:', error);
    }
  };

  const handleUpload = async () => {
    const file = fileInputRef.current?.files?.[0];
    if (!file) {
      alert('Seleziona un file da caricare');
      return;
    }

    if (!uploadForm.title.trim()) {
      alert('Inserisci un titolo per il documento');
      return;
    }

    if (!uploadForm.category) {
      alert('Seleziona una categoria');
      return;
    }

    if (!selectedPatient) return;

    setUploading(true);
    try {
      const token = getToken();
      if (!token) return;

      const formData = new FormData();
      formData.append('document', file);
      formData.append('title', uploadForm.title);
      formData.append('category', uploadForm.category);
      if (uploadForm.description) {
        formData.append('description', uploadForm.description);
      }

      await api.post(`/documents/patients/${selectedPatient._id}/documents`, formData, {
        headers: {
          'Authorization': `Bearer ${token}`,
          'Content-Type': 'multipart/form-data'
        }
      });

      await loadPatientDocuments(selectedPatient._id);
      setUploadForm({ title: '', description: '', category: '' });
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
      setSuccess('Documento caricato con successo!');
      setTimeout(() => setSuccess(''), 3000);
    } catch (err: any) {
      alert(err.response?.data?.message || 'Errore nel caricamento del documento');
    } finally {
      setUploading(false);
    }
  };

  const getDocumentBlobUrl = async (documentId: string, contentType: string) => {
    const token = getToken();
    if (!token) return null;

    const response = await api.get(`/documents/documents/${documentId}`, {
      headers: { Authorization: `Bearer ${token}` },
      responseType: 'blob'
    });

    const blob = new Blob([response.data], { type: typeof contentType === 'string' ? contentType : 'application/octet-stream' });
    return window.URL.createObjectURL(blob);
  };

  const downloadDocument = async (documentId: string, fileName: string) => {
    try {
      const token = getToken();
      if (!token) return;

      const response = await api.get(`/documents/documents/${documentId}`, {
        headers: { Authorization: `Bearer ${token}` },
        responseType: 'blob'
      });

      const blob = new Blob([response.data]);
      const url = window.URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = fileName;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      window.URL.revokeObjectURL(url);
    } catch (error) {
      console.error('Errore download:', error);
      alert('Errore nel download del documento');
    }
  };

  const openDocument = async (documentId: string, contentType: string, fileName: string) => {
    try {
      const url = await getDocumentBlobUrl(documentId, contentType);
      if (!url) {
        alert('Impossibile aprire il documento');
        return;
      }
      const isPdf = contentType.toLowerCase().includes('pdf');
      if (isPdf) {
        const newWindow = window.open(url, '_blank');
        if (!newWindow) {
          alert('Impossibile aprire il documento PDF. Controlla il blocco popup del browser.');
          window.URL.revokeObjectURL(url);
          return;
        }
        newWindow.focus();
      } else {
        const link = document.createElement('a');
        link.href = url;
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
        link.download = fileName;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
      }
      setTimeout(() => window.URL.revokeObjectURL(url), 10000);
    } catch (error) {
      console.error('Errore apertura documento:', error);
      alert('Errore nell\'apertura del documento');
    }
  };

  const printDocument = async (documentId: string, contentType: string, fileName: string) => {
    try {
      const url = await getDocumentBlobUrl(documentId, contentType);
      if (!url) {
        alert('Impossibile stampare il documento');
        return;
      }
      const isPdf = contentType.toLowerCase().includes('pdf');
      if (isPdf) {
        const newWindow = window.open(url, '_blank');
        if (!newWindow) {
          alert('Impossibile aprire la finestra di stampa. Controlla il blocco popup del browser.');
          window.URL.revokeObjectURL(url);
          return;
        }
        newWindow.focus();
        newWindow.onload = () => {
          try {
            newWindow.print();
          } catch (err) {
            console.warn('Stampa automatica fallita', err);
          }
        };
      } else {
        const link = document.createElement('a');
        link.href = url;
        link.download = fileName;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        alert('Documento non PDF: è stato scaricato per la stampa locale.');
      }
      setTimeout(() => window.URL.revokeObjectURL(url), 10000);
    } catch (error) {
      console.error('Errore stampa documento:', error);
      alert('Errore nella stampa del documento');
    }
  };

  const deleteDocument = async (documentId: string) => {
    if (!confirm('Sei sicuro di voler eliminare questo documento?')) return;

    try {
      const token = getToken();
      if (!token) return;

      await api.delete(`/documents/documents/${documentId}`, {
        headers: { Authorization: `Bearer ${token}` }
      });

      await loadPatientDocuments(selectedPatient!._id);
      setSuccess('Documento eliminato con successo!');
      setTimeout(() => setSuccess(''), 3000);
    } catch (error) {
      console.error('Errore eliminazione:', error);
      alert('Errore nell\'eliminazione del documento');
    }
  };

  const generatePatientSummaryHtml = (patient: Patient, documents: PatientDocument[], consenso: Consenso | null, autoPrint = false) => {
    const documentRows = documents.map((doc, index) => {
      const uploaded = doc.uploadedByNome ? `Caricato da ${doc.uploadedByNome}` : 'Caricato dal sistema';
      return `<tr style="border-bottom:1px solid #e5e7eb"><td style="padding:8px">${index + 1}</td><td style="padding:8px">${categoryLabels[doc.category]}</td><td style="padding:8px">${doc.title}</td><td style="padding:8px">${doc.fileName}</td><td style="padding:8px">${uploaded}</td></tr>`;
    }).join('');

    const consensoHtml = consenso ? `
      <h2 style="font-size:13pt;color:var(--brand-700);margin-top:24px">Consenso GDPR attivo</h2>
      <div style="padding:14px;background:#f8fafc;border:1px solid var(--brand-100);border-radius:10px;margin-bottom:20px">
        <p style="margin:0 0 8px"><strong>Firmatario:</strong> ${consenso.nomeFirmatario} ${consenso.cognomeFirmatario} (${consenso.firmatoDa})</p>
        <p style="margin:0 0 8px"><strong>Data firma:</strong> ${new Date(consenso.dataFirma).toLocaleDateString('it-IT')}</p>
        <p style="margin:0 0 8px"><strong>Versione informativa:</strong> ${consenso.versioneInformativa}</p>
        <p style="margin:0"><strong>Finalità:</strong> ${Object.entries(consenso.finalita).filter(([, v]) => v).map(([k]) => k === 'prestazioneSanitaria' ? 'Prestazione Sanitaria' : k === 'fatturazione' ? 'Fatturazione' : k === 'auditInterno' ? 'Audit Interno' : 'Ricerca Scientifica').join(', ')}</p>
      </div>
    ` : '<p style="color:#475569;">Nessun consenso GDPR attivo trovato.</p>';

    return `<!DOCTYPE html><html lang="it"><head><meta charset="UTF-8"><title>Riepilogo paziente ${patient.firstName} ${patient.lastName}</title><style>
      body{font-family:Arial,sans-serif;color:#111;margin:0;padding:24px}
      h1{font-size:18pt;color:var(--brand-700);margin-bottom:8px}
      h2{font-size:13pt;color:var(--brand-700);margin-top:24px;margin-bottom:10px}
      p{font-size:10pt;line-height:1.6;margin:0 0 10px}
      table{width:100%;border-collapse:collapse;margin-top:12px}
      th,td{border:1px solid #e5e7eb;padding:10px;text-align:left;font-size:10pt}
      th{background:var(--brand-50)}
      .section{margin-top:18px}
    </style></head><body>
      <h1>Riepilogo paziente</h1>
      <p><strong>Paziente:</strong> ${patient.firstName} ${patient.lastName}</p>
      <p><strong>Data di nascita:</strong> ${formatDate(patient.birthDate)}</p>
      <p><strong>Indirizzo:</strong> ${patient.address}</p>
      <p><strong>Contatto:</strong> ${patient.contactPhone || 'N/D'} | ${patient.email || 'N/D'}</p>
      <p><strong>Fabbisogni assistenziali:</strong> ${patient.assistanceNeeds || 'N/D'}</p>
      <p><strong>Diagnosi ammissione:</strong> ${patient.diagnosiAmmissione || 'N/D'}</p>
      <p><strong>Comorbilità:</strong> ${patient.comorbilita || 'N/D'}</p>
      <p><strong>Allergie:</strong> ${patient.allergie || 'N/D'}</p>
      <p><strong>Caregiver:</strong> ${patient.caregiverRiferimento || 'N/D'} (${patient.caregiverTelefono || 'N/D'})</p>

      <div class="section">
        <h2>Documentazione clinica</h2>
        ${documents.length === 0 ? '<p>Nessun documento caricato.</p>' : `<table><thead><tr><th>#</th><th>Categoria</th><th>Titolo</th><th>File</th><th>Info</th></tr></thead><tbody>${documentRows}</tbody></table>`}
      </div>
      <div class="section">
        ${consensoHtml}
      </div>
      <p style="margin-top:24px;font-size:9pt;color:#475569">Generato il: ${new Date().toLocaleDateString('it-IT')} ${new Date().toLocaleTimeString('it-IT')}</p>
      ${autoPrint ? '<script>window.onload=function(){window.print()}</script>' : ''}
    </body></html>`;
  };

  const openPatientSummaryPdf = (patient: Patient) => {
    const win = window.open('', '_blank');
    if (!win) {
      alert('Impossibile aprire il PDF. Controlla il blocco popup del browser.');
      return;
    }
    const html = generatePatientSummaryHtml(patient, documents, activeConsenso, false);
    win.document.write(html);
    win.document.close();
    win.focus();
  };

  const printPatientSummaryPdf = (patient: Patient) => {
    const win = window.open('', '_blank');
    if (!win) {
      alert('Impossibile aprire il PDF. Controlla il blocco popup del browser.');
      return;
    }
    const html = generatePatientSummaryHtml(patient, documents, activeConsenso, true);
    win.document.write(html);
    win.document.close();
    win.focus();
  };

  const spostaCategoria = async (patientId: string, nuovaCategoria: string) => {
    if (!confirm(`Spostare il paziente in ${nuovaCategoria}?`)) return;
    try {
      await api.patch(`/patients/${patientId}`, { categoriaPrivata: nuovaCategoria });
      loadPatients();
    } catch (error: any) {
      alert('Errore nello spostamento: ' + (error?.response?.data?.message || 'Riprova.'));
    }
  };

  const deletePatient = async (patientId: string) => {
    if (!confirm('Sei sicuro di voler eliminare questo paziente?\n\nQuesta azione è irreversibile!')) return;

    try {
      await api.delete(`/patients/${patientId}`);
      setSuccess('Paziente eliminato con successo!');
      setTimeout(() => setSuccess(''), 3000);
      loadPatients();
    } catch (error) {
      console.error('Errore eliminazione paziente:', error);
      alert('Errore nell\'eliminazione del paziente');
    }
  };

  const formatDate = (dateString: string) => {
    return new Date(dateString).toLocaleDateString('it-IT', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit'
    });
  };

  const canEdit = user && (user.role === 'admin' || user.role === 'coordinator');

  return (
    <section className="tw-max-w-none">
      <h2 className="tw-flex tw-items-center tw-gap-2">
        <FileText size={28} />
        {isConsulenza ? 'Pazienti — Intermediazioni' : 'Gestione Pazienti'}
      </h2>

      {success && (
        <Alert type="success" onClose={() => setSuccess('')} className="tw-mb-4">
          {success}
        </Alert>
      )}

      {/* Search Bar */}
      <div className="tw-flex tw-flex-wrap tw-gap-3 tw-mb-5 tw-items-center">
        <div className="tw-flex-1 tw-min-w-[220px]">
          <Input
            placeholder="Cerca per nome, cognome o ID..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            icon={<Search size={18} />}
          />
        </div>
        {canEdit && (
          <Button
            variant={showForm ? 'secondary' : 'primary'}
            onClick={apriCreazionePaziente}
            icon={<UserPlus size={18} />}
          >
            {showForm ? 'Annulla' : 'Nuovo Paziente'}
          </Button>
        )}
      </div>

      {/* Search Results Info */}
      {searchTerm && (
        <p className="tw-mb-4 tw-text-slate-500 tw-text-[0.92rem]">
          Trovati {filteredPatients.length} paziente{filteredPatients.length !== 1 ? 'i' : ''} per "{searchTerm}"
        </p>
      )}

      {/* Add Patient Form */}
      {showForm && canEdit && (
        <form onSubmit={handleSubmit} className="user-form">
          <h4>
            {editingPatient ? <Pencil size={18} /> : <UserPlus size={18} />}
            {editingPatient ? 'Modifica Paziente' : 'Nuovo Paziente'}
          </h4>
          <div className="tw-grid sm:tw-grid-cols-2 tw-gap-4">
            <label>
              Nome *
              <input
                name="firstName"
                value={formData.firstName}
                onChange={handleInputChange}
                required
                placeholder="Mario"
              />
            </label>
            <label>
              Cognome *
              <input
                name="lastName"
                value={formData.lastName}
                onChange={handleInputChange}
                required
                placeholder="Rossi"
              />
            </label>
          </div>
          <label>
            Data di nascita *
            <input
              type="date"
              name="birthDate"
              value={formData.birthDate}
              onChange={handleInputChange}
              required
            />
          </label>
          {/* Dati di nascita → servono per generare il codice fiscale in automatico */}
          <div style={{ background: '#f0fdf9', border: '1px solid #c3e2e9', borderRadius: '10px', padding: '12px 14px' }}>
            <div className="tw-grid sm:tw-grid-cols-2 tw-gap-4">
              <label>
                Sesso {!editingPatient && formData.ruoloContatto !== 'caregiver' ? '*' : ''} <span style={{ fontWeight: 400, color: '#64748b' }}>(per il CF)</span>
                <select
                  value={formData.sesso}
                  required={!editingPatient && formData.ruoloContatto !== 'caregiver'}
                  onChange={e => setFormData(p => ({ ...p, sesso: e.target.value as 'M' | 'F' | '' }))}
                >
                  <option value="">—</option>
                  <option value="M">Maschio</option>
                  <option value="F">Femmina</option>
                </select>
              </label>
              <label style={{ display: 'flex', alignItems: 'flex-end', gap: '8px', paddingBottom: '10px' }}>
                <input
                  type="checkbox"
                  checked={formData.natoEstero}
                  onChange={e => setFormData(p => ({ ...p, natoEstero: e.target.checked, statoNascita: e.target.checked ? p.statoNascita : '', luogoNascita: e.target.checked ? '' : p.luogoNascita, provinciaNascita: e.target.checked ? '' : p.provinciaNascita }))}
                  style={{ width: '18px', height: '18px' }}
                />
                <span style={{ fontSize: '0.88rem' }}>Nato/a all'estero</span>
              </label>
            </div>
            {formData.natoEstero ? (
              <div style={{ position: 'relative' }}>
                <label>
                  Stato estero di nascita {!editingPatient && formData.ruoloContatto !== 'caregiver' ? '*' : ''}
                  <input
                    value={formData.statoNascita}
                    required={!editingPatient && formData.ruoloContatto !== 'caregiver'}
                    onChange={e => { setFormData(p => ({ ...p, statoNascita: e.target.value.toUpperCase() })); cercaLuoghi('stati', e.target.value); }}
                    onBlur={() => setTimeout(() => setSuggStati([]), 200)}
                    placeholder="Es. FRANCIA, ROMANIA, ALBANIA…"
                  />
                </label>
                {suggStati.length > 0 && (
                  <div className="tw-absolute tw-left-0 tw-right-0 tw-z-20 tw-border tw-border-slate-200 tw-rounded-lg tw-overflow-hidden tw-bg-white tw-shadow-lg tw-max-h-44 tw-overflow-y-auto">
                    {suggStati.map(s => (
                      <button key={s.code} type="button" onClick={() => { setFormData(p => ({ ...p, statoNascita: s.nome })); setSuggStati([]); }}
                        className="tw-w-full tw-text-left tw-px-3 tw-py-2 tw-text-[0.85rem] tw-border-b tw-border-slate-100 last:tw-border-b-0 hover:tw-bg-slate-50">
                        {s.nome}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            ) : (
              <div className="tw-grid sm:tw-grid-cols-[1fr_90px] tw-gap-4">
                <div style={{ position: 'relative' }}>
                  <label>
                    Comune di nascita {!editingPatient && formData.ruoloContatto !== 'caregiver' ? '*' : ''}
                    <input
                      value={formData.luogoNascita}
                      required={!editingPatient && formData.ruoloContatto !== 'caregiver'}
                      onChange={e => { setFormData(p => ({ ...p, luogoNascita: e.target.value, provinciaNascita: '' })); cercaLuoghi('comuni', e.target.value); }}
                      onBlur={() => setTimeout(() => setSuggComuni([]), 200)}
                      placeholder="Es. Roma"
                    />
                  </label>
                  {suggComuni.length > 0 && (
                    <div className="tw-absolute tw-left-0 tw-right-0 tw-z-20 tw-border tw-border-slate-200 tw-rounded-lg tw-overflow-hidden tw-bg-white tw-shadow-lg tw-max-h-44 tw-overflow-y-auto">
                      {suggComuni.map(s => (
                        <button key={`${s.code}-${s.sigla}`} type="button" onClick={() => { setFormData(p => ({ ...p, luogoNascita: s.nome, provinciaNascita: s.sigla })); setSuggComuni([]); }}
                          className="tw-w-full tw-text-left tw-px-3 tw-py-2 tw-text-[0.85rem] tw-border-b tw-border-slate-100 last:tw-border-b-0 hover:tw-bg-slate-50">
                          {s.nome} <span style={{ color: '#64748b' }}>({s.sigla})</span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
                <label>
                  Prov. {!editingPatient && formData.ruoloContatto !== 'caregiver' ? '*' : ''}
                  <input
                    value={formData.provinciaNascita}
                    required={!editingPatient && formData.ruoloContatto !== 'caregiver'}
                    onChange={e => setFormData(p => ({ ...p, provinciaNascita: e.target.value.toUpperCase().slice(0, 2) }))}
                    placeholder="RM"
                    maxLength={2}
                  />
                </label>
              </div>
            )}
            <p style={{ margin: '8px 0 0', fontSize: '0.75rem', color: '#12566c' }}>
              {!editingPatient && formData.ruoloContatto !== 'caregiver'
                ? 'Obbligatorio: serve per il codice fiscale e le fatture. Scegli il comune/stato dai suggerimenti (codice catastale ufficiale).'
                : 'Serve per calcolare il codice fiscale quando il paziente non lo fornisce.'}
            </p>
          </div>
          <div>
            <label>
              Indirizzo *
              <input
                name="address"
                value={formData.address}
                onChange={handleInputChange}
                required
                placeholder="Via Roma 1, Milano"
              />
            </label>
            <button
              type="button"
              onClick={cercaIndirizzo}
              disabled={!formData.address.trim() || cercandoIndirizzo}
              className="tw-flex tw-items-center tw-gap-1.5 tw-mt-2 tw-bg-sky-600 tw-text-white tw-border-0 tw-rounded-lg tw-px-3 tw-py-1.5 tw-text-[0.85rem] tw-cursor-pointer hover:tw-bg-sky-700 disabled:tw-bg-slate-300"
            >
              <MapPin size={16} />
              {cercandoIndirizzo ? 'Ricerca...' : 'Verifica su mappa'}
            </button>
            {suggerimentiIndirizzo.length > 0 && (
              <div className="tw-mt-2 tw-border tw-border-slate-200 tw-rounded-lg tw-overflow-hidden tw-bg-white">
                {suggerimentiIndirizzo.map((item: any) => (
                  <button
                    key={item.place_id}
                    type="button"
                    onClick={() => selezionaIndirizzo(item)}
                    className="tw-w-full tw-text-left tw-px-3 tw-py-2 tw-text-[0.85rem] tw-border-b tw-border-slate-100 last:tw-border-b-0 hover:tw-bg-slate-50 tw-text-slate-700"
                  >
                    {item.display_name}
                  </button>
                ))}
              </div>
            )}
            {indirizzoCoords && (
              <div className="tw-mt-3" style={{ borderRadius: '10px', overflow: 'hidden' }}>
                <MappaZona center={indirizzoCoords} altezza={220} readonly={true} />
              </div>
            )}
          </div>
          <label>
            Telefono di contatto {editingPatient ? '' : '*'}
            <input
              name="contactPhone"
              value={formData.contactPhone}
              onChange={handleInputChange}
              required={!editingPatient}
              placeholder="+39 333 1234567"
            />
          </label>
          <label>
            Email {editingPatient ? '' : '*'}
            <input
              name="email"
              type="email"
              value={formData.email}
              onChange={handleInputChange}
              required={!editingPatient}
              placeholder="paziente@email.com"
            />
          </label>
          <div>
            <label>
              Codice Fiscale
              <input
                name="codiceFiscale"
                value={formData.codiceFiscale}
                onChange={handleInputChange}
                placeholder="RSSMRA70A01H501Z"
              />
            </label>
            {editingPatient?.codiceFiscaleCalcolato && (
              <p style={{ margin: '4px 0 0', fontSize: '0.78rem', color: '#92400e' }}>
                ⚠️ CF calcolato automaticamente — verificare con un documento ufficiale.
              </p>
            )}
            <button
              type="button"
              onClick={generaCodiceFiscale}
              disabled={cfLoading}
              title="Calcola il codice fiscale da nome, cognome, data di nascita, sesso e luogo di nascita"
              className="tw-mt-2 tw-bg-brand-700 tw-text-white tw-border-0 tw-rounded-lg tw-px-3 tw-py-1.5 tw-text-[0.85rem] tw-cursor-pointer hover:tw-bg-brand-800 disabled:tw-bg-slate-300"
            >
              🧮 {cfLoading ? 'Calcolo…' : 'Genera da dati di nascita'}
            </button>
          </div>
          <label>
            Gestione paziente
            {editingPatient ? (
              <select
                value={formData.tipoGestione}
                onChange={e => setFormData(prev => ({ ...prev, tipoGestione: e.target.value as 'privato' | 'convenzione' | 'consulenza' }))}
              >
                <option value="privato">👤 Privato</option>
                <option value="convenzione">🏥 SIAT — Convenzione</option>
                <option value="consulenza">🤝 Intermediazioni</option>
              </select>
            ) : (
              <select value={isConsulenza ? 'consulenza' : 'privato'} disabled>
                {isConsulenza
                  ? <option value="consulenza">🤝 Intermediazioni</option>
                  : <option value="privato">👤 Privato</option>}
              </select>
            )}
          </label>

          {/* Ruolo anagrafica: paziente o caregiver (il caregiver va collegato al paziente) */}
          <div style={{ background: formData.ruoloContatto === 'caregiver' ? '#fdf4ff' : '#f8fafc', border: `1px solid ${formData.ruoloContatto === 'caregiver' ? '#d8b4fe' : '#e2e8f0'}`, borderRadius: '10px', padding: '12px 14px' }}>
            <span style={{ display: 'block', fontSize: '0.85rem', fontWeight: 700, color: '#374151', marginBottom: '8px' }}>Questa anagrafica è:</span>
            <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
              {(['paziente', 'caregiver'] as const).map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => setFormData(prev => ({ ...prev, ruoloContatto: r, pazienteCollegato: r === 'caregiver' ? prev.pazienteCollegato : '' }))}
                  style={{
                    flex: 1, minWidth: '140px', padding: '10px', borderRadius: '8px', fontSize: '0.9rem', fontWeight: 700, cursor: 'pointer',
                    border: `2px solid ${formData.ruoloContatto === r ? '#9333ea' : '#e2e8f0'}`,
                    background: formData.ruoloContatto === r ? '#fae8ff' : '#fff',
                    color: formData.ruoloContatto === r ? '#7e22ce' : '#475569',
                  }}
                >
                  {r === 'paziente' ? '👤 Paziente' : '🤝 Caregiver / familiare'}
                </button>
              ))}
            </div>
            {formData.ruoloContatto === 'caregiver' && (
              <div style={{ marginTop: '10px' }}>
                <span style={{ display: 'block', fontSize: '0.8rem', fontWeight: 700, color: '#7e22ce', marginBottom: '5px' }}>
                  È caregiver di quale paziente? *
                </span>
                <select
                  value={formData.pazienteCollegato}
                  onChange={e => setFormData(prev => ({ ...prev, pazienteCollegato: e.target.value }))}
                  required
                >
                  <option value="">— Collega il paziente —</option>
                  {patients
                    .filter(p => p._id !== editingPatient?._id && p.ruoloContatto !== 'caregiver')
                    .map(p => (
                      <option key={p._id} value={p._id}>{p.lastName} {p.firstName}{p.address ? ` — ${p.address}` : ''}</option>
                    ))}
                </select>
                <span style={{ display: 'block', fontSize: '0.72rem', color: '#a855f7', marginTop: '4px' }}>
                  Il caregiver non è il paziente: qui lo colleghi all'anagrafica della persona assistita.
                </span>
              </div>
            )}
          </div>

          <label style={{ display: 'flex', alignItems: 'center', gap: '10px', background: formData.inAccettazione ? '#fef3c7' : '#f8fafc', border: `1px solid ${formData.inAccettazione ? '#f59e0b' : '#e2e8f0'}`, borderRadius: '10px', padding: '12px 14px', cursor: 'pointer' }}>
            <input type="checkbox" checked={formData.inAccettazione} onChange={e => setFormData(prev => ({ ...prev, inAccettazione: e.target.checked, inAttesaConferma: e.target.checked ? false : prev.inAttesaConferma }))} style={{ width: '18px', height: '18px', accentColor: '#d97706' }} />
            <span style={{ fontSize: '0.9rem', color: '#374151' }}>
              <strong>Paziente accettazione</strong> — il paziente è in fase di accettazione: serve per preventivi e piani in accettazione, non ancora operativi.
            </span>
          </label>
          <label style={{ display: 'flex', alignItems: 'center', gap: '10px', background: formData.inAttesaConferma ? '#e0f2fe' : '#f8fafc', border: `1px solid ${formData.inAttesaConferma ? '#0ea5e9' : '#e2e8f0'}`, borderRadius: '10px', padding: '12px 14px', cursor: 'pointer' }}>
            <input type="checkbox" checked={formData.inAttesaConferma} onChange={e => setFormData(prev => ({ ...prev, inAttesaConferma: e.target.checked, inAccettazione: e.target.checked ? false : prev.inAccettazione }))} style={{ width: '18px', height: '18px', accentColor: '#0284c7' }} />
            <span style={{ fontSize: '0.9rem', color: '#374151' }}>
              <strong>Paziente attesa conferma</strong> — già lavorato (preventivo/pratica inviata): finisce nello slot "Attesa conferma" finché il cliente non decide.
            </span>
          </label>
          <label style={{ display: 'flex', alignItems: 'center', gap: '10px', background: formData.terminato ? '#fee2e2' : '#f8fafc', border: `1px solid ${formData.terminato ? '#ef4444' : '#e2e8f0'}`, borderRadius: '10px', padding: '12px 14px', cursor: 'pointer' }}>
            <input type="checkbox" checked={formData.terminato} onChange={e => setFormData(prev => ({ ...prev, terminato: e.target.checked, inAccettazione: e.target.checked ? false : prev.inAccettazione, inAttesaConferma: e.target.checked ? false : prev.inAttesaConferma }))} style={{ width: '18px', height: '18px', accentColor: '#dc2626' }} />
            <span style={{ fontSize: '0.9rem', color: '#374151' }}>
              <strong>Paziente terminato</strong> — il percorso con il paziente è concluso: finisce nello slot "Terminati".
            </span>
          </label>

          {formData.tipoGestione === 'privato' && !isConsulenza && (
            <label>
              Categoria servizio privato *
              <select
                value={formData.categoriaPrivata}
                onChange={e => setFormData(prev => ({ ...prev, categoriaPrivata: e.target.value as any }))}
                required
              >
                <option value="diagnostica">🩻 Diagnostica (RX / Ecografie / Esami strumentali)</option>
                <option value="prelievi">🩸 Prelievi</option>
                <option value="assistenza_domiciliare">🏠 Assistenza domiciliare</option>
                <option value="trasporto">🚑 Trasporto</option>
                <option value="visite_mediche">🩺 Visite mediche</option>
                <option value="riabilitazione">🤸 Riabilitazione</option>
              </select>
            </label>
          )}
          <label>
            Fabbisogni assistenziali *
            <textarea
              name="assistanceNeeds"
              value={formData.assistanceNeeds}
              onChange={handleInputChange}
              required
              rows={3}
              placeholder="Descrivi le necessità assistenziali del paziente..."
            />
          </label>
          {error && (
            <div className="tw-flex tw-items-center tw-gap-2 tw-p-3 tw-rounded-lg tw-bg-red-600/10 tw-text-red-600 tw-text-[0.92rem]">
              <AlertCircle size={18} />
              {error}
            </div>
          )}
          <button type="submit">
            {editingPatient ? 'Aggiorna Paziente' : 'Salva Paziente'}
          </button>
        </form>
      )}

      {/* Tabs categoria — nascosti nell'area Intermediazioni */}
      {!isConsulenza && (
      <div className="tw-flex tw-flex-wrap tw-gap-2 tw-mb-2">
        {(['tutti', 'diagnostica', 'prelievi', 'assistenza_domiciliare', 'trasporto', 'visite_mediche', 'riabilitazione'] as const).map(cat => (
          <button
            key={cat}
            onClick={() => setActiveCategoria(cat)}
            className={`tw-px-4 tw-py-2 tw-rounded-xl tw-border-0 tw-font-semibold tw-text-sm tw-transition-colors ${
              activeCategoria === cat
                ? 'tw-bg-brand tw-text-white'
                : 'tw-bg-white tw-text-slate-600 tw-border tw-border-slate-200 hover:tw-bg-slate-50'
            }`}
          >
            {cat === 'tutti' ? 'Tutti' : CATEGORIA_PRIVATA_LABEL[cat]}
          </button>
        ))}
      </div>
      )}

      {/* Tabs stato accettazione */}
      <div className="tw-flex tw-flex-wrap tw-gap-2 tw-mb-5">
        {([
          { key: 'tutti', label: 'Tutti gli stati', count: patients.length },
          { key: 'in_accettazione', label: '⏳ In accettazione', count: patients.filter(p => p.inAccettazione === true && p.terminato !== true).length },
          { key: 'attesa_conferma', label: '🕓 Attesa conferma', count: patients.filter(p => p.inAttesaConferma === true && p.terminato !== true).length },
          { key: 'accettati', label: '✅ Accettati', count: patients.filter(p => p.inAccettazione !== true && p.inAttesaConferma !== true && p.terminato !== true && !!p.accettatoIl).length },
          { key: 'terminati', label: '🏁 Terminati', count: patients.filter(p => p.terminato === true).length },
        ] as const).map(st => (
          <button
            key={st.key}
            onClick={() => setActiveAccettazione(st.key)}
            className={`tw-px-4 tw-py-2 tw-rounded-xl tw-font-semibold tw-text-sm tw-transition-colors ${
              activeAccettazione === st.key
                ? (st.key === 'in_accettazione' ? 'tw-bg-amber-500 tw-text-white tw-border-0' : st.key === 'attesa_conferma' ? 'tw-bg-sky-600 tw-text-white tw-border-0' : st.key === 'accettati' ? 'tw-bg-emerald-600 tw-text-white tw-border-0' : st.key === 'terminati' ? 'tw-bg-slate-600 tw-text-white tw-border-0' : 'tw-bg-brand tw-text-white tw-border-0')
                : 'tw-bg-white tw-text-slate-600 tw-border tw-border-slate-200 hover:tw-bg-slate-50'
            }`}
          >
            {st.label} ({st.count})
          </button>
        ))}
      </div>

      {/* Patients List */}
      <div className="tw-bg-white tw-border tw-border-slate-200 tw-rounded-2xl tw-shadow-sm tw-p-5">
        <h3 className="tw-flex tw-items-center tw-gap-2 tw-m-0 tw-mb-4 tw-text-slate-700">
          <FileText size={20} />
          Elenco Pazienti ({filteredPatients.length})
        </h3>
        {loading ? (
          <div className="tw-py-2"><SkeletonList rows={6} showHeader={false} /></div>
        ) : filteredPatients.length === 0 ? (
          <p className="tw-text-center tw-py-8 tw-text-slate-500">
            {searchTerm ? 'Nessun paziente trovato.' : 'Nessun paziente presente.'}
          </p>
        ) : (
          <ul className="tw-flex tw-flex-col tw-gap-3 tw-list-none tw-m-0 tw-p-0">
            {filteredPatients.map((patient) => (
              <li key={patient._id} className="tw-flex tw-flex-wrap tw-justify-between tw-items-center tw-gap-4 tw-p-4 tw-rounded-xl tw-border tw-border-slate-200 hover:tw-border-slate-300 tw-transition-colors">
                <div className="tw-flex-1 tw-min-w-[240px]">
                  <div className="tw-flex tw-items-center tw-gap-3 tw-mb-1">
                    <strong className="tw-text-[1.05rem]">
                      {patient.firstName} {patient.lastName}
                    </strong>
                    <span className="tw-text-xs tw-px-2 tw-py-0.5 tw-rounded-full tw-bg-brand/10 tw-text-brand tw-font-medium">
                      ID: {patient._id.slice(-6).toUpperCase()}
                    </span>
                    {patient.ruoloContatto === 'caregiver' && (
                      <span className="tw-text-xs tw-px-2 tw-py-0.5 tw-rounded-full tw-bg-purple-100 tw-text-purple-700 tw-font-bold tw-border tw-border-purple-200">
                        🤝 Caregiver{typeof patient.pazienteCollegato === 'object' && patient.pazienteCollegato ? ` di ${patient.pazienteCollegato.lastName} ${patient.pazienteCollegato.firstName}` : ''}
                      </span>
                    )}
                    {patient.inAccettazione && !patient.terminato && (
                      <span className="tw-text-xs tw-px-2 tw-py-0.5 tw-rounded-full tw-bg-amber-100 tw-text-amber-700 tw-font-bold tw-border tw-border-amber-200">
                        ⏳ In accettazione
                      </span>
                    )}
                    {patient.inAttesaConferma && !patient.terminato && (
                      <span className="tw-text-xs tw-px-2 tw-py-0.5 tw-rounded-full tw-bg-sky-100 tw-text-sky-700 tw-font-bold tw-border tw-border-sky-200" title={patient.attesaConfermaIl ? `In attesa dal ${formatDate(patient.attesaConfermaIl)}` : 'In attesa di conferma'}>
                        🕓 Attesa conferma
                      </span>
                    )}
                    {!patient.inAccettazione && !patient.terminato && patient.accettatoIl && (
                      <span className="tw-text-xs tw-px-2 tw-py-0.5 tw-rounded-full tw-bg-emerald-100 tw-text-emerald-700 tw-font-bold tw-border tw-border-emerald-200" title={`Accettato il ${formatDate(patient.accettatoIl)}`}>
                        ✅ Accettato
                      </span>
                    )}
                    {patient.terminato && (
                      <span className="tw-text-xs tw-px-2 tw-py-0.5 tw-rounded-full tw-bg-slate-200 tw-text-slate-600 tw-font-bold tw-border tw-border-slate-300" title={patient.terminatoIl ? `Terminato il ${formatDate(patient.terminatoIl)}` : 'Terminato'}>
                        🏁 Terminato
                      </span>
                    )}
                  </div>
                  <div className="tw-flex tw-flex-wrap tw-gap-4 tw-text-[0.88rem] tw-text-slate-500">
                    <span>📅 Nato il: {formatDate(patient.birthDate)}</span>
                    <span>📍 {patient.address}</span>
                    {patient.contactPhone && <span>📞 {patient.contactPhone}</span>}
                    {patient.email && <span>✉️ {patient.email}</span>}
                  </div>
                  <div className="tw-text-[0.88rem] tw-text-slate-600 tw-mt-1 tw-italic">
                    💡 {patient.assistanceNeeds}
                  </div>
                  {(patient.diagnosiAmmissione || patient.allergie || patient.caregiverRiferimento) && (
                    <div className="tw-flex tw-flex-wrap tw-gap-2 tw-mt-1.5">
                      {patient.diagnosiAmmissione && <span className="tw-text-xs tw-bg-brand-50 tw-text-brand-700 tw-px-2 tw-py-0.5 tw-rounded tw-border tw-border-brand-200">🏥 {patient.diagnosiAmmissione.slice(0, 40)}{patient.diagnosiAmmissione.length > 40 ? '…' : ''}</span>}
                      {patient.allergie && <span className="tw-text-xs tw-bg-red-50 tw-text-red-600 tw-px-2 tw-py-0.5 tw-rounded tw-border tw-border-red-200 tw-font-semibold">⚠️ {patient.allergie.slice(0, 30)}{patient.allergie.length > 30 ? '…' : ''}</span>}
                      {patient.caregiverRiferimento && <span className="tw-text-xs tw-bg-green-50 tw-text-green-700 tw-px-2 tw-py-0.5 tw-rounded tw-border tw-border-green-200">👤 {patient.caregiverRiferimento}</span>}
                    </div>
                  )}
                </div>
                <div className="tw-flex tw-flex-wrap tw-gap-2 tw-items-center">
                  {!patient.terminato && (
                    <button
                      onClick={() => setAttivitaPatient(patient)}
                      className="tw-border tw-border-teal-700 tw-text-teal-700 tw-bg-white tw-whitespace-nowrap"
                      title="Crea un'attività, un ricontatto o una scadenza collegata a questo paziente"
                    >
                      <ClipboardList size={16} />
                      Attività
                    </button>
                  )}
                  <button
                    onClick={() => navigate(`/consegne?screen=patient&patientId=${patient._id}&patientName=${encodeURIComponent(`${patient.firstName} ${patient.lastName}`)}`)}
                    className="tw-border tw-border-indigo-700 tw-text-indigo-700 tw-bg-white tw-whitespace-nowrap"
                    title="Apri le consegne di questo paziente nell'hub Consegne"
                  >
                    <Inbox size={16} />
                    Consegne
                  </button>
                  {patient.terminato && (user?.role === 'admin' || user?.role === 'coordinator') && (
                    <button
                      onClick={() => riattivaPaziente(patient)}
                      className="tw-bg-amber-600 tw-text-white tw-whitespace-nowrap"
                      title="Riattiva il paziente: torna attivo e può ricevere un nuovo piano"
                    >
                      <UserPlus size={16} />
                      Riattiva
                    </button>
                  )}
                  {!patient.inAccettazione && !patient.terminato && !isConsulenza && (user?.role === 'admin' || user?.role === 'coordinator') && (
                    <button
                      onClick={() => apriPreventivoRapido(patient)}
                      className="tw-bg-brand-700 tw-text-white tw-whitespace-nowrap"
                      title="Genera un preventivo per questo paziente, anche con il calcolatore dal listino"
                    >
                      <Calculator size={16} />
                      Preventivo
                    </button>
                  )}
                  {(patient.inAccettazione || patient.inAttesaConferma) && !patient.terminato && (user?.role === 'admin' || user?.role === 'coordinator') && (
                    <>
                      {(isConsulenza || patient.inAccettazione) && (
                        <button
                          onClick={() => isConsulenza
                            ? navigate(`/badanti-intermediazione?patientId=${patient._id}`)
                            : apriPreventivoRapido(patient)}
                          className="tw-bg-amber-500 tw-text-white tw-whitespace-nowrap"
                          title={isConsulenza ? 'Apri Intermediazioni con la simulazione costo per questo paziente' : 'Genera subito un preventivo per questo paziente, senza creare un piano di lavoro'}
                        >
                          <FileText size={16} />
                          {isConsulenza ? 'Simula costo' : 'Preventivo'}
                        </button>
                      )}
                      {patient.inAccettazione && (
                        <button
                          onClick={() => segnaAttesaConferma(patient)}
                          className="tw-bg-sky-600 tw-text-white tw-whitespace-nowrap"
                          title="Lavorato: sposta il paziente in attesa di conferma/decisione del cliente"
                        >
                          <Clock size={16} />
                          Attesa conferma
                        </button>
                      )}
                      <button
                        onClick={() => segnaAccettato(patient)}
                        className="tw-bg-emerald-600 tw-text-white tw-whitespace-nowrap"
                        title="Segna il paziente come accettato (esce dalla fase di accettazione)"
                      >
                        <CheckCircle size={16} />
                        Accetta
                      </button>
                    </>
                  )}
                  <button
                    onClick={() => { setSelectedAnagrafica(patient); setShowAnagraficaModal(true); }}
                    className="tw-bg-indigo-600 tw-text-white tw-whitespace-nowrap"
                  >
                    <User size={16} />
                    Anagrafica
                  </button>
                  <button
                    onClick={() => inviaConsensoEmail(patient)}
                    disabled={sendingConsentId === patient._id || sentConsentIds.has(patient._id)}
                    className={`tw-whitespace-nowrap ${sentConsentIds.has(patient._id) ? 'tw-bg-green-600 tw-text-white' : 'tw-bg-purple-600 tw-text-white'}`}
                  >
                    <Mail size={16} />
                    {sendingConsentId === patient._id ? 'Invio...' : sentConsentIds.has(patient._id) ? 'Consenso inviato' : 'Invia consenso GDPR'}
                  </button>
                  <button
                    onClick={() => apriContrattoModal(patient)}
                    className="tw-bg-slate-700 tw-text-white tw-whitespace-nowrap"
                  >
                    <FileText size={16} />
                    Contratto
                  </button>
                  <button
                    onClick={() => apriPercorso(patient)}
                    className="tw-bg-brand-700 tw-text-white tw-whitespace-nowrap"
                    title="Percorso pratica: richiesta → preventivo → incarico → firma → fattura"
                  >
                    <FileText size={16} />
                    Percorso
                  </button>
                  <button
                    onClick={() => navigate(`/ricerca?paziente=${patient._id}`)}
                    className="tw-bg-teal-700 tw-text-white tw-whitespace-nowrap"
                    title="Storico completo: preventivi, fatture, contratti, email, consegne e operatori assegnati"
                  >
                    <History size={16} />
                    Storico
                  </button>
                  {!isConsulenza && (patient.categoriaPrivata === 'diagnostica' || !patient.categoriaPrivata) && (
                    <button
                      onClick={() => apriRxTeamModal(patient)}
                      className="tw-bg-sky-700 tw-text-white tw-whitespace-nowrap"
                      title="Crea e invia il foglio di accompagnamento / mandato RX Team per esame diagnostico domiciliare"
                    >
                      <Stethoscope size={16} />
                      RX Team
                    </button>
                  )}
                  <button
                    onClick={() => openDocumentsModal(patient)}
                    className="tw-whitespace-nowrap"
                    style={{ background: 'var(--info)' }}
                  >
                    <FolderOpen size={16} />
                    Documenti
                  </button>
                  <button
                    onClick={() => openDocumentsModal(patient)}
                    className="tw-bg-indigo-700 tw-text-white tw-whitespace-nowrap"
                    title="Carica documento scannerizzato"
                  >
                    <Upload size={16} />
                    Carica documento
                  </button>
                  <button
                    onClick={() => setChatPatient(patient)}
                    className="tw-bg-teal-600 tw-text-white tw-whitespace-nowrap"
                  >
                    <MessageCircle size={16} />
                    Chat
                  </button>
                  {!isConsulenza && (user?.role === 'admin' || user?.role === 'coordinator') ? (
                    <select
                      value={patient.categoriaPrivata || ''}
                      onChange={e => {
                        if (e.target.value && e.target.value !== patient.categoriaPrivata) {
                          spostaCategoria(patient._id, e.target.value);
                        }
                      }}
                      className="tw-px-2 tw-py-2 tw-rounded-lg tw-border tw-border-slate-300 tw-text-sm tw-bg-white tw-cursor-pointer"
                      style={{ minWidth: '130px' }}
                      title="Sposta categoria"
                    >
                      <option value="" disabled>Sposta in...</option>
                      <option value="diagnostica">🩻 Diagnostica</option>
                      <option value="prelievi">🩸 Prelievi</option>
                      <option value="assistenza_domiciliare">🏠 Assistenza domiciliare</option>
                      <option value="trasporto">🚑 Trasporto</option>
                      <option value="visite_mediche">🩺 Visite mediche</option>
                      <option value="riabilitazione">🤸 Riabilitazione</option>
                    </select>
                  ) : null}
                  {(user?.role === 'admin' || user?.role === 'coordinator') && (
                    <select
                      value={statoPaziente(patient)}
                      onChange={e => cambiaStatoPaziente(patient, e.target.value)}
                      className="tw-px-2 tw-py-2 tw-rounded-lg tw-border tw-border-slate-300 tw-text-sm tw-bg-white tw-cursor-pointer"
                      style={{ minWidth: '140px' }}
                      title="Cambia lo stato del paziente senza aprire l'anagrafica"
                    >
                      <option value="accettazione">📥 In accettazione</option>
                      <option value="attesa">🕓 Attesa conferma</option>
                      <option value="accettato">✅ Accettato</option>
                      <option value="terminato">🔚 Terminato</option>
                    </select>
                  )}
                  <ReportGenerator
                    patientId={patient._id}
                    patientName={`${patient.firstName} ${patient.lastName}`}
                    renderTrigger={({ onClick, loading }) => (
                      <Dropdown
                        items={[
                          {
                            label: 'Dati Clinici ADI',
                            icon: <Stethoscope size={16} />,
                            onClick: () => {
                              setDatiCliniciPaziente(patient);
                              setDatiCliniciForm({
                                codiceFiscale: patient.codiceFiscale || '',
                                diagnosiAmmissione: patient.diagnosiAmmissione || '',
                                comorbilita: patient.comorbilita || '',
                                allergie: patient.allergie || '',
                                caregiverRiferimento: patient.caregiverRiferimento || '',
                                caregiverTelefono: patient.caregiverTelefono || '',
                              });
                              setShowDatiCliniciModal(true);
                            },
                          },
                          {
                            label: 'Consenso GDPR',
                            icon: <Shield size={16} />,
                            onClick: () => {
                              setConsensoPaziente(patient);
                              setFirmaConsenso('');
                              setFirmaConsensoNome(patient.firstName + ' ' + patient.lastName);
                              setFirmaConsensoRuolo('paziente');
                              setConsensoSalvato(false);
                              setEmailConsenso(patient.email || '');
                              setShowConsensoModal(true);
                            },
                          },
                          {
                            label: 'Relazione LLM',
                            icon: <FileText size={16} />,
                            onClick,
                          },
                          {
                            label: 'Modifica paziente',
                            icon: <Pencil size={16} />,
                            onClick: () => apriModificaPaziente(patient),
                          },
                          {
                            label: 'Elimina paziente',
                            icon: <Trash2 size={16} />,
                            onClick: () => deletePatient(patient._id),
                            danger: true,
                            hidden: user?.role !== 'admin',
                          },
                        ]}
                      />
                    )}
                  />
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* ═══ MODAL CONSENSO GDPR ═══ */}
      {showConsensoModal && consensoPaziente && (
        <div className="tw-fixed tw-inset-0 tw-z-50 tw-overflow-y-auto tw-bg-black/60" onClick={() => setShowConsensoModal(false)}>
          <div className="tw-min-h-screen tw-max-w-[700px] tw-mx-auto tw-bg-white tw-shadow-2xl" onClick={e => e.stopPropagation()}>

            {/* Header fisso */}
            <div className="tw-sticky tw-top-0 tw-z-10 tw-bg-brand tw-text-white tw-px-5 tw-py-3.5 tw-flex tw-justify-between tw-items-center">
              <div>
                <div className="tw-font-bold tw-text-base">🛡️ Consenso GDPR</div>
                <div className="tw-text-xs tw-opacity-80">{consensoPaziente.firstName} {consensoPaziente.lastName}</div>
              </div>
              <button onClick={() => setShowConsensoModal(false)} className="tw-bg-white/20 tw-border-0 tw-rounded-md tw-text-white tw-px-2.5 tw-py-1.5 tw-cursor-pointer hover:tw-bg-white/30">
                <X size={18} />
              </button>
            </div>

            <div className="tw-px-6 tw-py-5">

              {consensoSalvato ? (
                <div className="tw-text-center tw-py-12 tw-px-6">
                  <CheckCircle size={64} color="#16a34a" className="tw-mb-4" />
                  <h2 className="tw-text-green-700 tw-text-2xl tw-font-bold tw-mb-2">Consenso registrato!</h2>
                  <p className="tw-text-slate-500 tw-mb-2">Il consenso GDPR di <strong>{consensoPaziente.firstName} {consensoPaziente.lastName}</strong> è stato salvato con firma digitale.</p>
                  {consensoSalvato === 'email' && (
                    <p className="tw-text-emerald-600 tw-font-semibold tw-mb-5 tw-text-[0.95rem]">✉️ Copia email inviata a <strong>{emailConsenso}</strong></p>
                  )}
                  <button onClick={() => setShowConsensoModal(false)} className="tw-bg-brand tw-text-white tw-border-0 tw-rounded-lg tw-px-7 tw-py-3 tw-font-bold tw-cursor-pointer hover:tw-bg-brand-dark">Chiudi</button>
                </div>
              ) : (
                <>
                  {/* Testo informativa */}
                  <div className="tw-text-[0.82rem] tw-text-slate-700 tw-leading-relaxed tw-mb-5">
                    <div className="tw-bg-brand-50 tw-border tw-border-brand-200 tw-rounded-lg tw-p-3 tw-mb-3.5 tw-text-[0.83rem]">
                      <strong>Gent. Sig./Sig.ra {consensoPaziente.firstName} {consensoPaziente.lastName}</strong>,<br/>
                      con la presente La informiamo che la nostra Società <strong>Abbraccio Cure Domiciliari</strong> (Roma, Via Di Santa Maria Ausiliatrice 4b) tratterà i Suoi dati personali in qualità di Responsabile del trattamento per l'erogazione dei servizi di assistenza domiciliare, ai sensi del Reg. UE 2016/679 (GDPR).
                    </div>

                    <strong className="tw-block tw-text-brand tw-mb-1">Dati trattati:</strong>
                    <ul className="tw-list-disc tw-pl-5 tw-mb-2.5">
                      <li>Dati comuni identificativi (nome, indirizzo, telefono, email)</li>
                      <li>Categorie particolari (dati sanitari, cartella clinica) — art. 9 GDPR</li>
                    </ul>

                    <strong className="tw-block tw-text-brand tw-mb-1">Finalità:</strong>
                    <ul className="tw-list-disc tw-pl-5 tw-mb-2.5">
                      <li>Erogazione delle cure domiciliari e gestione della cartella clinica</li>
                      <li>Adempimenti di legge (conservazione 10 anni dalla cessazione del servizio)</li>
                      <li>Comunicazione a enti pubblici (ASL), medici specialisti, strutture sanitarie</li>
                    </ul>

                    <strong className="tw-block tw-text-brand tw-mb-1">I Suoi diritti (artt. 15–21 GDPR):</strong>
                    <ul className="tw-list-disc tw-pl-5 tw-mb-2.5">
                      <li>Accesso, rettifica, cancellazione ("diritto all'oblio"), limitazione, portabilità, opposizione</li>
                      <li>Revoca del consenso in qualsiasi momento senza pregiudizio per il trattamento pregresso</li>
                    </ul>

                    <strong className="tw-block tw-text-brand tw-mb-1">Contatti:</strong>
                    <p className="tw-text-slate-600 tw-mb-0">abbracciocuredomiciliari@gmail.com — Tel. 351 417 5117 | Garante Privacy: garante@gpdp.it</p>
                  </div>

                  <div className="tw-bg-amber-50 tw-border-l-4 tw-border-amber-500 tw-p-2.5 tw-rounded-r-lg tw-text-[0.82rem] tw-mb-5">
                    Il mancato conferimento dei dati sanitari potrebbe impedire la corretta erogazione delle cure domiciliari.
                  </div>

                  {/* Selezione ruolo firmatario */}
                  <div className="tw-mb-3.5">
                    <label className="tw-block tw-font-semibold tw-text-slate-700 tw-mb-2 tw-text-[0.9rem]">Chi firma?</label>
                    <div className="tw-flex tw-flex-wrap tw-gap-2">
                      {(['paziente', 'familiare', 'tutore'] as const).map(r => (
                        <button key={r} type="button" onClick={() => setFirmaConsensoRuolo(r)}
                          className={`tw-px-4 tw-py-2 tw-rounded-lg tw-border-2 tw-font-semibold tw-text-[0.85rem] tw-capitalize tw-cursor-pointer tw-transition-colors ${firmaConsensoRuolo === r ? 'tw-bg-brand tw-border-brand tw-text-white' : 'tw-bg-white tw-border-slate-300 tw-text-slate-700 hover:tw-bg-slate-50'}`}>
                          {r === 'paziente' ? '🧑 Paziente' : r === 'familiare' ? '👨‍👩‍👧 Familiare' : '📋 Tutore legale'}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="tw-mb-4">
                    <label className="tw-block tw-font-semibold tw-text-slate-700 tw-mb-1.5 tw-text-[0.9rem]">Nome del firmatario *</label>
                    <input type="text" value={firmaConsensoNome} onChange={e => setFirmaConsensoNome(e.target.value)}
                      placeholder="Nome e Cognome"
                      className="tw-w-full tw-px-3.5 tw-py-2.5 tw-rounded-lg tw-border tw-border-slate-300 tw-text-[0.95rem]" />
                  </div>

                  <div className="tw-mb-4">
                    <label className="tw-block tw-font-semibold tw-text-slate-700 tw-mb-1.5 tw-text-[0.9rem]">
                      📧 Email per copia consenso <span className="tw-font-normal tw-text-slate-400">(opzionale)</span>
                    </label>
                    <input type="email" value={emailConsenso} onChange={e => setEmailConsenso(e.target.value)}
                      placeholder="es. nome@email.it"
                      className="tw-w-full tw-px-3.5 tw-py-2.5 tw-rounded-lg tw-border tw-border-slate-300 tw-text-[0.95rem]" />
                    {emailConsenso && <p className="tw-text-[0.78rem] tw-text-slate-500 tw-mt-1">✉️ Al salvataggio verrà inviata una copia email con il riepilogo del consenso firmato.</p>}
                  </div>

                  {/* Consenso checkbox */}
                  <div className="tw-border-2 tw-border-brand tw-rounded-xl tw-p-4 tw-mb-5 tw-bg-brand-50/50">
                    <p className="tw-text-[0.88rem] tw-text-slate-700 tw-mb-3 tw-font-semibold">📋 Preso atto dell'informativa sul trattamento dei dati personali e di categoria particolare:</p>
                    <p className="tw-text-[0.88rem] tw-text-slate-700 tw-leading-snug">
                      Acconsento al trattamento dei miei Dati Personali per le finalità connesse alla corretta esecuzione del/i servizio/i di assistenza domiciliare richiesto/i.
                    </p>
                  </div>

                  {/* FirmaCanvas */}
                  <FirmaCanvas
                    label="✍️ Firma del paziente / firmatario"
                    sublabel="Firmare con il dito o con la penna sullo schermo"
                    onFirmaCompleta={(f) => setFirmaConsenso(f)}
                    onCancella={() => setFirmaConsenso('')}
                    altezza={200}
                  />

                  {/* Pulsante salva */}
                  <button
                    type="button"
                    disabled={!firmaConsenso || !firmaConsensoNome || salvandoConsenso}
                    onClick={async () => {
                      if (!firmaConsenso || !firmaConsensoNome) return;
                      setSalvandoConsenso(true);
                      try {
                        const res = await api.post('/gdpr/consenso', {
                          patientId: consensoPaziente._id,
                          finalita: { prestazioneSanitaria: true, fatturazione: true, auditInterno: true, ricercaScientifica: false },
                          datiSensibili: { datiSanitari: true, datiEconomici: true, immagini: false },
                          comunicazioneTerzi: { mediciSpecialisti: false, struttureSanitarie: false, familiari: false, assicurazioni: false },
                          firmatoDa: firmaConsensoRuolo,
                          nomeFirmatario: firmaConsensoNome.split(' ')[0] || firmaConsensoNome,
                          cognomeFirmatario: firmaConsensoNome.split(' ').slice(1).join(' ') || '',
                          versioneInformativa: 'v2025.1',
                          firmaDigitale: firmaConsenso,
                          ...(emailConsenso.trim() ? { emailNotifica: emailConsenso.trim() } : {}),
                        });
                        setConsensoSalvato(res.data.emailInviata ? 'email' : 'ok');
                      } catch (err: any) {
                        alert(err?.response?.data?.message || 'Errore nel salvataggio del consenso');
                      } finally { setSalvandoConsenso(false); }
                    }}
                    className={`tw-w-full tw-flex tw-items-center tw-justify-center tw-gap-2 tw-py-3.5 tw-rounded-xl tw-text-white tw-font-bold tw-text-base tw-border-0 tw-mb-3 ${firmaConsenso && firmaConsensoNome ? 'tw-bg-green-700 tw-cursor-pointer hover:tw-bg-green-800' : 'tw-bg-slate-300 tw-cursor-not-allowed'}`}
                  >
                    {salvandoConsenso ? <Loader2 size={18} className="tw-animate-spin" /> : <Shield size={18} />}
                    {salvandoConsenso ? 'Salvataggio...' : 'Conferma e salva consenso GDPR'}
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* === Modal Dati Clinici ADI === */}
      {showDatiCliniciModal && datiCliniciPaziente && (
        <div className="tw-fixed tw-inset-0 tw-z-50 tw-bg-black/60 tw-flex tw-items-start tw-justify-center tw-p-4 tw-overflow-y-auto" onClick={() => setShowDatiCliniciModal(false)}>
          <div className="tw-bg-white tw-rounded-2xl tw-shadow-2xl tw-w-full tw-max-w-[600px] tw-my-10 tw-p-6" onClick={e => e.stopPropagation()}>
            <div className="tw-flex tw-justify-between tw-items-center tw-mb-5">
              <div>
                <h3 className="tw-m-0 tw-flex tw-items-center tw-gap-2.5 tw-text-sky-700 tw-text-lg">
                  <Stethoscope size={22} /> Dati Clinici ADI
                </h3>
                <p className="tw-m-0 tw-mt-1 tw-text-slate-500 tw-text-[0.9rem]">
                  {datiCliniciPaziente.firstName} {datiCliniciPaziente.lastName}
                </p>
              </div>
              <button onClick={() => setShowDatiCliniciModal(false)} className="tw-bg-transparent tw-border-0 tw-cursor-pointer tw-text-slate-400 hover:tw-text-slate-600">
                <X size={24} />
              </button>
            </div>

            <div className="tw-flex tw-flex-col tw-gap-3.5">
              <div>
                <label className="tw-block tw-font-semibold tw-text-sm tw-text-slate-700 tw-mb-1">Codice Fiscale</label>
                <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                  <input type="text" value={datiCliniciForm.codiceFiscale} onChange={e => setDatiCliniciForm(p => ({ ...p, codiceFiscale: e.target.value.toUpperCase() }))} placeholder="es. RSSMRA80A01H501Z" className="tw-flex-1 tw-px-3 tw-py-2 tw-rounded-lg tw-border tw-border-slate-300 tw-text-[0.9rem] tw-font-mono" />
                  <button
                    type="button"
                    disabled={cfLoading}
                    title="Calcola il CF dai dati di nascita salvati in anagrafica (sesso e luogo di nascita servono compilati)"
                    onClick={async () => {
                      if (!datiCliniciPaziente) return;
                      setCfLoading(true);
                      try {
                        const res = await api.post('/utilita/codice-fiscale', {
                          nome: datiCliniciPaziente.firstName,
                          cognome: datiCliniciPaziente.lastName,
                          nascita: datiCliniciPaziente.birthDate,
                          sesso: datiCliniciPaziente.sesso || undefined,
                          comune: datiCliniciPaziente.luogoNascita || undefined,
                          provincia: datiCliniciPaziente.provinciaNascita || undefined,
                          statoEstero: datiCliniciPaziente.statoNascita || undefined,
                        });
                        const cf = res.data?.codiceFiscale;
                        if (cf) setDatiCliniciForm(p => ({ ...p, codiceFiscale: cf }));
                      } catch (err: any) {
                        alert(err?.response?.data?.message || 'Dati di nascita mancanti: compila sesso e luogo di nascita da "Modifica paziente"');
                      } finally { setCfLoading(false); }
                    }}
                    className="tw-bg-brand-700 tw-text-white tw-border-0 tw-rounded-lg tw-px-3 tw-py-2 tw-text-[0.82rem] tw-cursor-pointer hover:tw-bg-brand-800 disabled:tw-bg-slate-300 tw-whitespace-nowrap"
                  >
                    🧮 {cfLoading ? 'Calcolo…' : 'Genera'}
                  </button>
                </div>
              </div>
              <div>
                <label className="tw-block tw-font-semibold tw-text-sm tw-text-slate-700 tw-mb-1">Diagnosi di ammissione / Patologia principale</label>
                <textarea value={datiCliniciForm.diagnosiAmmissione} onChange={e => setDatiCliniciForm(p => ({ ...p, diagnosiAmmissione: e.target.value }))} placeholder="es. Scompenso cardiaco cronico, BPCO, ..." rows={3} className="tw-w-full tw-px-3 tw-py-2 tw-rounded-lg tw-border tw-border-slate-300 tw-text-[0.9rem] tw-resize-y" />
              </div>
              <div>
                <label className="tw-block tw-font-semibold tw-text-sm tw-text-slate-700 tw-mb-1">Comorbilità / Patologie associate</label>
                <textarea value={datiCliniciForm.comorbilita} onChange={e => setDatiCliniciForm(p => ({ ...p, comorbilita: e.target.value }))} placeholder="es. Diabete mellito tipo 2, Ipertensione arteriosa, ..." rows={3} className="tw-w-full tw-px-3 tw-py-2 tw-rounded-lg tw-border tw-border-slate-300 tw-text-[0.9rem] tw-resize-y" />
              </div>
              <div>
                <label className="tw-block tw-font-semibold tw-text-sm tw-text-red-600 tw-mb-1">⚠️ Allergie / Intolleranze farmacologiche</label>
                <textarea value={datiCliniciForm.allergie} onChange={e => setDatiCliniciForm(p => ({ ...p, allergie: e.target.value }))} placeholder="es. Penicillina, FANS, lattice, ... (NESSUNA se assenti)" rows={2} className="tw-w-full tw-px-3 tw-py-2 tw-rounded-lg tw-border tw-border-red-300 tw-text-[0.9rem] tw-resize-y tw-bg-red-50/50" />
              </div>
              <div className="tw-grid sm:tw-grid-cols-2 tw-gap-3">
                <div>
                  <label className="tw-block tw-font-semibold tw-text-sm tw-text-slate-700 tw-mb-1">Caregiver / Familiare di riferimento</label>
                  <input type="text" value={datiCliniciForm.caregiverRiferimento} onChange={e => setDatiCliniciForm(p => ({ ...p, caregiverRiferimento: e.target.value }))} placeholder="Nome e cognome" className="tw-w-full tw-px-3 tw-py-2 tw-rounded-lg tw-border tw-border-slate-300 tw-text-[0.9rem]" />
                </div>
                <div>
                  <label className="tw-block tw-font-semibold tw-text-sm tw-text-slate-700 tw-mb-1">Telefono caregiver</label>
                  <input type="tel" value={datiCliniciForm.caregiverTelefono} onChange={e => setDatiCliniciForm(p => ({ ...p, caregiverTelefono: e.target.value }))} placeholder="es. 3331234567" className="tw-w-full tw-px-3 tw-py-2 tw-rounded-lg tw-border tw-border-slate-300 tw-text-[0.9rem]" />
                </div>
              </div>
            </div>

            <button
              type="button"
              disabled={salvandoDatiCliniciADI}
              onClick={async () => {
                setSalvandoDatiCliniciADI(true);
                try {
                  const res = await api.patch(`/patients/${datiCliniciPaziente._id}/dati-clinici`, datiCliniciForm);
                  setPatients(prev => prev.map(p => p._id === datiCliniciPaziente._id ? { ...p, ...res.data } : p));
                  setFilteredPatients(prev => prev.map(p => p._id === datiCliniciPaziente._id ? { ...p, ...res.data } : p));
                  setShowDatiCliniciModal(false);
                  setSuccess('✅ Dati clinici ADI salvati!');
                  setTimeout(() => setSuccess(''), 3000);
                } catch (err: any) {
                  alert(err?.response?.data?.message || 'Errore nel salvataggio');
                } finally { setSalvandoDatiCliniciADI(false); }
              }}
              className={`tw-w-full tw-mt-5 tw-py-3.5 tw-rounded-xl tw-text-white tw-font-bold tw-text-base tw-border-0 tw-flex tw-items-center tw-justify-center tw-gap-2 tw-cursor-pointer ${salvandoDatiCliniciADI ? 'tw-bg-sky-300 tw-cursor-not-allowed' : 'tw-bg-sky-700 hover:tw-bg-sky-800'}`}
            >
              {salvandoDatiCliniciADI ? <Loader2 size={18} className="tw-animate-spin" /> : <CheckCircle size={18} />}
              {salvandoDatiCliniciADI ? 'Salvataggio...' : 'Salva dati clinici ADI'}
            </button>
          </div>
        </div>
      )}

      {/* Documents Modal */}
      {/* Modal: nuova attività collegata al paziente */}
      {attivitaPatient && (
        <Modal
          isOpen={!!attivitaPatient}
          onClose={() => setAttivitaPatient(null)}
          title={`Attività su ${attivitaPatient.firstName} ${attivitaPatient.lastName}`}
          size="lg"
        >
          <NuovaAttivitaForm
            area={isConsulenza ? 'consulenza' : isConvenzione ? 'convenzione' : 'privato'}
            defaultPratica={{
              id: attivitaPatient._id,
              tipo: 'paziente',
              label: `${attivitaPatient.firstName} ${attivitaPatient.lastName}`,
            }}
            onSaved={() => setAttivitaPatient(null)}
            onCancel={() => setAttivitaPatient(null)}
          />
        </Modal>
      )}

      {percorsoPatient && (
        <div className="tw-fixed tw-inset-0 tw-z-50 tw-bg-black/60 tw-flex tw-items-start tw-justify-center tw-p-4 tw-overflow-y-auto" onClick={closePercorso}>
          <div className="tw-bg-white tw-rounded-2xl tw-shadow-2xl tw-w-full tw-max-w-[900px] tw-my-10 tw-p-6" onClick={(e) => e.stopPropagation()}>
            <div className="tw-flex tw-justify-between tw-items-center tw-mb-4 tw-gap-3 tw-flex-wrap">
              <div>
                <h3 className="tw-m-0 tw-flex tw-items-center tw-gap-2.5 tw-text-lg tw-text-slate-800">
                  <FileText size={22} />
                  Percorso pratica
                </h3>
                <p className="tw-m-0 tw-mt-1 tw-text-slate-500 tw-text-[0.92rem]">
                  {percorsoPatient.firstName} {percorsoPatient.lastName} · {percorsoPatient.address}
                </p>
              </div>
              <button onClick={closePercorso} className="tw-bg-slate-100 tw-border tw-border-slate-200 tw-rounded-md tw-px-2.5 tw-py-1.5 tw-cursor-pointer hover:tw-bg-slate-200">✕</button>
            </div>

            {percorsoLoading && <p className="tw-text-slate-500">Caricamento percorso…</p>}
            {!percorsoLoading && percorsoData?.errore && <p className="tw-text-red-600">Errore nel caricamento del percorso.</p>}

            {!percorsoLoading && percorsoData && !percorsoData.errore && (() => {
              const d = percorsoData;
              const statoDoc = (doc: any) => {
                if (doc.stato === 'annullato') return <span className="tw-text-red-600 tw-font-semibold">Annullato</span>;
                if (doc.tipo === 'preventivo' && doc.accettazione?.accettato) return <span className="tw-text-emerald-600 tw-font-semibold">Accettato</span>;
                if (doc.firma?.firmato) return <span className="tw-text-emerald-600 tw-font-semibold">Firmato</span>;
                if (doc.tipo === 'fattura' && doc.pagamento?.stato === 'saldato') return <span className="tw-text-emerald-600 tw-font-semibold">Saldato</span>;
                if (doc.tipo === 'fattura' && doc.pagamento?.stato === 'parziale') return <span className="tw-text-amber-600 tw-font-semibold">Parziale</span>;
                return <span className="tw-text-slate-500">Emesso</span>;
              };
              const fase = (num: number, titolo: string, count: number, stato: 'fatto' | 'corso' | 'vuoto', corpo: ReactNode, azione?: ReactNode) => (
                <div className="tw-mb-3">
                  <div className={`tw-flex tw-items-center tw-gap-2 tw-px-3 tw-py-2 tw-rounded-t-lg tw-border ${stato === 'fatto' ? 'tw-bg-emerald-50 tw-border-emerald-200' : stato === 'corso' ? 'tw-bg-amber-50 tw-border-amber-200' : 'tw-bg-slate-50 tw-border-slate-200'}`}>
                    <span className={`tw-w-6 tw-h-6 tw-rounded-full tw-flex tw-items-center tw-justify-center tw-text-xs tw-font-bold ${stato === 'fatto' ? 'tw-bg-emerald-600 tw-text-white' : stato === 'corso' ? 'tw-bg-amber-500 tw-text-white' : 'tw-bg-slate-300 tw-text-slate-600'}`}>{num}</span>
                    <span className="tw-font-semibold tw-text-slate-800">{titolo}</span>
                    <span className="tw-ml-auto tw-flex tw-items-center tw-gap-2">
                      {azione}
                      <span className="tw-text-xs tw-text-slate-500">{count > 0 ? `${count} elemento${count > 1 ? 'i' : ''}` : '—'}</span>
                    </span>
                  </div>
                  {corpo && <div className="tw-border tw-border-t-0 tw-border-slate-200 tw-rounded-b-lg tw-p-2 tw-bg-white">{corpo}</div>}
                </div>
              );
              const btnFase = (label: string, onClick: () => void) => (
                <button type="button" onClick={onClick} className="tw-text-xs tw-px-2 tw-py-1 tw-rounded-md tw-bg-brand-700 tw-text-white hover:tw-bg-brand-800">
                  {label}
                </button>
              );
              const rigaDoc = (doc: any) => (
                <div key={doc._id} className="tw-flex tw-flex-wrap tw-items-center tw-gap-2 tw-py-1.5 tw-px-2 tw-border-b tw-border-slate-100 last:tw-border-0 tw-text-sm">
                  <span className="tw-font-mono tw-font-semibold tw-text-slate-700">{doc.numero}</span>
                  <span className="tw-text-slate-500">{formatDate(doc.data)}</span>
                  <span className="tw-text-slate-700 tw-font-semibold">€ {Number(doc.totale || 0).toFixed(2)}</span>
                  {statoDoc(doc)}
                  {doc.tipoDocumentoFiscale === 'nota_credito' && <span className="tw-text-xs tw-bg-purple-100 tw-text-purple-700 tw-px-1.5 tw-py-0.5 tw-rounded">nota credito</span>}
                </div>
              );
              const nRich = (d.richieste?.length || 0) + (d.schedeServizio?.length || 0);
              const STATO_ESIGENZA: Record<string, string> = { aperta: 'Aperta', preventivo_emesso: 'Preventivo emesso', accettata: 'Accettata', fatturata: 'Fatturata', annullata: 'Annullata' };
              if (isConsulenza || percorsoPatient.categoriaPrivata === 'intermediazione_badanti') {
                const cafSuggerito = Math.max(0, ...(d.esigenze || []).map((e: any) => Number(e.gestioneAmministrativa) || 0));
                return (
                  <>
                    <div className={`tw-mb-3 tw-flex tw-flex-wrap tw-items-center tw-gap-2 tw-p-3 tw-rounded-lg tw-border ${d.paziente?.cafAttivo ? 'tw-border-emerald-300 tw-bg-emerald-50' : 'tw-border-brand-200 tw-bg-brand-50'}`}>
                      <span className="tw-font-semibold tw-text-slate-800">CAF sanitario</span>
                      <span className="tw-text-xs tw-text-slate-500">
                        {d.paziente?.cafAttivo
                          ? `attivo dal ${formatDate(d.paziente.cafDa)} · € ${Number(d.paziente.cafImporto || 0).toFixed(2)}/mese + IVA — clicca per sospendere`
                          : 'spunta quando la famiglia ha stipulato il contratto CCNL con la badante'}
                      </span>
                      <span className="tw-ml-auto">
                        <button
                          onClick={() => toggleCafPaziente(d.paziente, cafSuggerito, percorsoPatient)}
                          className={`tw-text-xs tw-px-2.5 tw-py-1.5 tw-rounded-md tw-border tw-cursor-pointer ${d.paziente?.cafAttivo ? 'tw-bg-emerald-600 tw-text-white tw-border-emerald-600' : 'tw-bg-brand-700 tw-text-white tw-border-brand-700 hover:tw-bg-brand-800'}`}
                        >
                          {d.paziente?.cafAttivo ? '✓ CAF attivo' : '☑ Attiva CAF'}
                        </button>
                      </span>
                    </div>
                    {fase(1, 'Esigenza', (d.esigenze?.length || 0) + nRich, ((d.esigenze?.length || 0) + nRich) ? 'fatto' : 'vuoto',
                      ((d.esigenze?.length || 0) + nRich) > 0 && (
                        <>
                          {d.esigenze?.map((e: any) => (
                            <div key={e._id} className="tw-py-1.5 tw-px-2 tw-text-sm tw-border-b tw-border-slate-100 last:tw-border-0">
                              <span className="tw-font-semibold">{e.contrattoTipo === 'convivente' ? 'Convivente' : 'Orario non convivente'} — livello {e.livello}</span>
                              {e.oreSettimanali ? <span className="tw-text-slate-500 tw-ml-2">{e.oreSettimanali}h/sett</span> : null}
                              <span className={`tw-ml-2 tw-text-xs tw-px-1.5 tw-py-0.5 tw-rounded ${e.stato === 'annullata' ? 'tw-bg-red-100 tw-text-red-700' : e.stato === 'fatturata' ? 'tw-bg-emerald-100 tw-text-emerald-700' : 'tw-bg-slate-100 tw-text-slate-600'}`}>{STATO_ESIGENZA[e.stato] || e.stato}</span>

                              {(e.costoMensile != null || e.gestioneAmministrativa != null) && (
                                <div className="tw-text-xs tw-text-slate-500 tw-mt-0.5">
                                  Costo lavoratore: € {Number(e.costoMensile || 0).toFixed(2)}/mese · Compenso Abbraccio: € {Number(e.gestioneAmministrativa || 0).toFixed(2)}
                                </div>
                              )}
                            </div>
                          ))}
                          {d.richieste?.map((r: any) => (
                            <div key={r._id} className="tw-py-1.5 tw-px-2 tw-text-sm tw-border-b tw-border-slate-100 last:tw-border-0">
                              <span className="tw-font-semibold">{r.tipoServizio || 'Richiesta'}</span>
                              <span className="tw-text-slate-500 tw-ml-2">{formatDate(r.createdAt)}</span>
                              <span className="tw-ml-2 tw-text-xs tw-px-1.5 tw-py-0.5 tw-rounded tw-bg-slate-100 tw-text-slate-600">{r.stato}</span>
                            </div>
                          ))}
                        </>
                      ),
                      btnFase('→ Calcolatore CCNL', () => { closePercorso(); navigate('/badanti-intermediazione'); }))}
                    {fase(2, 'Preventivo', d.preventivi?.length || 0, d.preventivi?.some((p: any) => p.accettazione?.accettato) ? 'fatto' : d.preventivi?.length ? 'corso' : 'vuoto',
                      d.preventivi?.length > 0 && d.preventivi.map(rigaDoc))}
                    {fase(3, 'Accordo', d.contratti?.length || 0, d.contratti?.length ? 'fatto' : 'vuoto',
                      d.contratti?.length > 0 && d.contratti.map((c: any) => (
                        <div key={c._id} className="tw-py-1.5 tw-px-2 tw-text-sm tw-border-b tw-border-slate-100 last:tw-border-0">
                          <span className="tw-font-semibold">Contratto {c.profilo}</span>
                          <span className="tw-text-slate-500 tw-ml-2">{formatDate(c.data)}</span>
                          <span className={`tw-ml-2 tw-text-xs tw-px-1.5 tw-py-0.5 tw-rounded ${c.stato === 'firmato' ? 'tw-bg-emerald-100 tw-text-emerald-700' : 'tw-bg-slate-100 tw-text-slate-600'}`}>{c.stato}</span>
                        </div>
                      )),
                      btnFase('+ Contratto', () => { closePercorso(); apriContrattoModal(percorsoPatient); }))}
                    {fase(4, 'Compenso e fattura', d.fatture?.length || 0, d.fatture?.some((f: any) => f.pagamento?.stato === 'saldato') ? 'fatto' : d.fatture?.length ? 'corso' : 'vuoto',
                      d.fatture?.length > 0 && d.fatture.map(rigaDoc),
                      btnFase('→ Fatturazione', () => { closePercorso(); navigate(`/gestione-fatturazione?paziente=${percorsoPatient._id}`); }))}
                    <div className="tw-mt-4 tw-flex tw-gap-2 tw-flex-wrap">
                      <button onClick={() => { closePercorso(); openDocumentsModal(percorsoPatient); }} className="tw-bg-indigo-600 tw-text-white tw-text-sm tw-px-3 tw-py-2 tw-rounded-lg">Documenti</button>
                      <button onClick={() => { closePercorso(); setAttivitaPatient(percorsoPatient); }} className="tw-bg-teal-600 tw-text-white tw-text-sm tw-px-3 tw-py-2 tw-rounded-lg">+ Attività</button>
                      <button onClick={() => { closePercorso(); navigate(`/ricerca?paziente=${percorsoPatient._id}`); }} className="tw-bg-slate-700 tw-text-white tw-text-sm tw-px-3 tw-py-2 tw-rounded-lg">Storico completo</button>
                    </div>
                  </>
                );
              }
              return (
                <>
                  {fase(1, 'Richiesta', nRich, nRich > 0 ? 'fatto' : 'vuoto', nRich > 0 && (
                    <>
                      {d.richieste?.map((r: any) => (
                        <div key={r._id} className="tw-py-1.5 tw-px-2 tw-text-sm tw-border-b tw-border-slate-100 last:tw-border-0">
                          <span className="tw-font-semibold">{r.tipoServizio || 'Richiesta'}</span>
                          <span className="tw-text-slate-500 tw-ml-2">{formatDate(r.createdAt)}</span>
                          <span className="tw-ml-2 tw-text-xs tw-px-1.5 tw-py-0.5 tw-rounded tw-bg-slate-100 tw-text-slate-600">{r.stato}</span>
                        </div>
                      ))}
                      {d.schedeServizio?.map((s: any) => (
                        <div key={s._id} className="tw-py-1.5 tw-px-2 tw-text-sm tw-border-b tw-border-slate-100 last:tw-border-0">
                          <span className="tw-font-semibold">Scheda servizio</span>
                          <span className="tw-text-slate-500 tw-ml-2">{formatDate(s.createdAt)}</span>
                          <span className="tw-ml-2 tw-text-xs tw-px-1.5 tw-py-0.5 tw-rounded tw-bg-slate-100 tw-text-slate-600">{s.stato}</span>
                        </div>
                      ))}
                    </>
                  ))}
                  {fase(2, 'Preventivo', d.preventivi?.length || 0, d.preventivi?.some((p: any) => p.accettazione?.accettato) ? 'fatto' : d.preventivi?.length ? 'corso' : 'vuoto',
                    d.preventivi?.length > 0 && d.preventivi.map(rigaDoc),
                    btnFase('+ Preventivo', () => { closePercorso(); apriPreventivoRapido(percorsoPatient); }))}
                  {fase(3, 'Incarico', (d.contratti?.length || 0) + (d.incarichi?.length || 0), (d.contratti?.length || d.incarichi?.length) ? 'fatto' : 'vuoto',
                    (d.contratti?.length || d.incarichi?.length) > 0 && (
                      <>
                        {d.contratti?.map((c: any) => (
                          <div key={c._id} className="tw-py-1.5 tw-px-2 tw-text-sm tw-border-b tw-border-slate-100 last:tw-border-0">
                            <span className="tw-font-semibold">Contratto {c.profilo}</span>
                            <span className="tw-text-slate-500 tw-ml-2">{formatDate(c.data)}</span>
                            <span className={`tw-ml-2 tw-text-xs tw-px-1.5 tw-py-0.5 tw-rounded ${c.stato === 'firmato' ? 'tw-bg-emerald-100 tw-text-emerald-700' : 'tw-bg-slate-100 tw-text-slate-600'}`}>{c.stato}</span>
                          </div>
                        ))}
                        {d.incarichi?.map((w: any) => (
                          <div key={w._id} className="tw-py-1.5 tw-px-2 tw-text-sm tw-border-b tw-border-slate-100 last:tw-border-0">
                            <span className="tw-font-semibold">{w.serviceType || 'Piano'}</span>
                            <span className="tw-text-slate-500 tw-ml-2">{formatDate(w.date)} {w.startTime || ''}</span>
                            <span className="tw-ml-2 tw-text-xs tw-px-1.5 tw-py-0.5 tw-rounded tw-bg-slate-100 tw-text-slate-600">{w.statoAccettazione || w.status}</span>
                          </div>
                        ))}
                      </>
                    ),
                    btnFase('+ Contratto', () => { closePercorso(); apriContrattoModal(percorsoPatient); }))}
                  {fase(4, 'Firme', d.firme?.length || 0, d.firme?.length ? 'fatto' : 'vuoto',
                    d.firme?.length > 0 && d.firme.map((f: any, i: number) => (
                      <div key={i} className="tw-py-1.5 tw-px-2 tw-text-sm tw-border-b tw-border-slate-100 last:tw-border-0">
                        <span className="tw-font-semibold">{f.tipo}</span>
                        <span className="tw-text-slate-500 tw-ml-2">{f.data ? formatDate(f.data) : ''}</span>
                        {f.revocato ? <span className="tw-ml-2 tw-text-xs tw-px-1.5 tw-py-0.5 tw-rounded tw-bg-red-100 tw-text-red-700">revocato</span>
                          : <span className="tw-ml-2 tw-text-xs tw-px-1.5 tw-py-0.5 tw-rounded tw-bg-emerald-100 tw-text-emerald-700">firmato</span>}
                      </div>
                    )),
                    btnFase('✉ Consenso GDPR', () => { closePercorso(); inviaConsensoEmail(percorsoPatient); }))}
                  {fase(5, 'Fattura', d.fatture?.length || 0, d.fatture?.some((f: any) => f.pagamento?.stato === 'saldato') ? 'fatto' : d.fatture?.length ? 'corso' : 'vuoto',
                    d.fatture?.length > 0 && d.fatture.map(rigaDoc),
                    btnFase('→ Fatturazione', () => { closePercorso(); navigate(`/gestione-fatturazione?paziente=${percorsoPatient._id}`); }))}

                  {(d.attivita?.length > 0 || d.allegati?.length > 0) && (
                    <div className="tw-mt-4 tw-grid tw-grid-cols-1 md:tw-grid-cols-2 tw-gap-3">
                      {d.attivita?.length > 0 && (
                        <div className="tw-border tw-border-slate-200 tw-rounded-lg tw-p-3">
                          <h4 className="tw-m-0 tw-mb-2 tw-text-sm tw-font-bold tw-text-slate-700">Attività collegate ({d.attivita.length})</h4>
                          {d.attivita.slice(0, 8).map((a: any) => (
                            <div key={a._id} className="tw-text-xs tw-py-1 tw-text-slate-600 tw-border-b tw-border-slate-100 last:tw-border-0">
                              {a.titolo} — <span className="tw-text-slate-400">{a.stato}</span>
                            </div>
                          ))}
                        </div>
                      )}
                      {d.allegati?.length > 0 && (
                        <div className="tw-border tw-border-slate-200 tw-rounded-lg tw-p-3">
                          <h4 className="tw-m-0 tw-mb-2 tw-text-sm tw-font-bold tw-text-slate-700">Allegati ({d.allegati.length})</h4>
                          {d.allegati.slice(0, 8).map((a: any) => (
                            <div key={a._id} className="tw-text-xs tw-py-1 tw-text-slate-600 tw-border-b tw-border-slate-100 last:tw-border-0">
                              {a.title} — <span className="tw-text-slate-400">{a.category}</span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  <div className="tw-mt-4 tw-flex tw-gap-2 tw-flex-wrap">
                    <button
                      onClick={() => { closePercorso(); apriPreventivoRapido(percorsoPatient); }}
                      className="tw-bg-brand-700 tw-text-white tw-text-sm tw-px-3 tw-py-2 tw-rounded-lg"
                    >
                      + Preventivo
                    </button>
                    <button
                      onClick={() => { closePercorso(); apriContrattoModal(percorsoPatient); }}
                      className="tw-bg-slate-700 tw-text-white tw-text-sm tw-px-3 tw-py-2 tw-rounded-lg"
                    >
                      + Contratto
                    </button>
                    <button
                      onClick={() => { closePercorso(); openDocumentsModal(percorsoPatient); }}
                      className="tw-bg-indigo-600 tw-text-white tw-text-sm tw-px-3 tw-py-2 tw-rounded-lg"
                    >
                      Documenti
                    </button>
                    <button
                      onClick={() => { closePercorso(); setAttivitaPatient(percorsoPatient); }}
                      className="tw-bg-teal-600 tw-text-white tw-text-sm tw-px-3 tw-py-2 tw-rounded-lg"
                    >
                      + Attività
                    </button>
                    <button
                      onClick={() => { closePercorso(); navigate(`/ricerca?paziente=${percorsoPatient._id}`); }}
                      className="tw-bg-slate-700 tw-text-white tw-text-sm tw-px-3 tw-py-2 tw-rounded-lg"
                    >
                      Storico completo
                    </button>
                  </div>
                </>
              );
            })()}
          </div>
        </div>
      )}

      {showDocumentsModal && selectedPatient && (
        <div className="tw-fixed tw-inset-0 tw-z-50 tw-bg-black/60 tw-flex tw-items-start tw-justify-center tw-p-4 tw-overflow-y-auto" onClick={closeDocumentsModal}>
          <div className="tw-bg-white tw-rounded-2xl tw-shadow-2xl tw-w-full tw-max-w-[800px] tw-my-10 tw-p-6" onClick={(e) => e.stopPropagation()}>
            <div className="tw-flex tw-justify-between tw-items-center tw-mb-5 tw-gap-3 tw-flex-wrap">
              <div>
                <h3 className="tw-m-0 tw-flex tw-items-center tw-gap-2.5 tw-text-lg tw-text-slate-800">
                  <FolderOpen size={24} />
                  Documenti Paziente
                </h3>
                <p className="tw-m-0 tw-mt-1 tw-text-slate-500 tw-text-[0.92rem]">
                  {selectedPatient.firstName} {selectedPatient.lastName} - {formatDate(selectedPatient.birthDate)}
                </p>
              </div>
              <div className="tw-flex tw-flex-wrap tw-gap-2">
                <button
                  type="button"
                  onClick={() => openPatientSummaryPdf(selectedPatient)}
                  className="tw-bg-brand-700 tw-text-white tw-px-3.5 tw-py-2.5 tw-rounded-lg tw-flex tw-items-center tw-gap-2 tw-text-sm tw-font-semibold hover:tw-bg-brand-700"
                >
                  <Eye size={16} />
                  Visualizza PDF
                </button>
                <button
                  type="button"
                  onClick={() => printPatientSummaryPdf(selectedPatient)}
                  className="tw-bg-emerald-600 tw-text-white tw-px-3.5 tw-py-2.5 tw-rounded-lg tw-flex tw-items-center tw-gap-2 tw-text-sm tw-font-semibold hover:tw-bg-emerald-700"
                >
                  <Printer size={16} />
                  Stampa PDF
                </button>
                <button
                  onClick={closeDocumentsModal}
                  className="tw-bg-transparent tw-border-0 tw-cursor-pointer tw-p-2 tw-text-slate-400 hover:tw-text-slate-600"
                >
                  <X size={24} />
                </button>
              </div>
            </div>

            {/* Upload Section */}
            {canEdit && (
              <div className="tw-mb-6 tw-p-5 tw-border-2 tw-border-dashed tw-border-slate-300 tw-rounded-xl tw-bg-slate-50">
                <h4 className="tw-m-0 tw-mb-4 tw-flex tw-items-center tw-gap-2 tw-text-base tw-font-bold tw-text-slate-700">
                  <Upload size={18} />
                  Carica Nuovo Documento
                </h4>

                <div className="tw-grid sm:tw-grid-cols-2 tw-gap-4 tw-mb-4">
                  <label className="tw-block tw-text-sm tw-font-semibold tw-text-slate-700">
                    Titolo *
                    <input
                      type="text"
                      value={uploadForm.title}
                      onChange={(e) => setUploadForm({ ...uploadForm, title: e.target.value })}
                      placeholder="Es. Emocromo completo"
                      className="tw-w-full tw-px-3 tw-py-2 tw-rounded-lg tw-border tw-border-slate-300 tw-text-[0.9rem]"
                    />
                  </label>
                  <label className="tw-block tw-text-sm tw-font-semibold tw-text-slate-700">
                    Categoria *
                    <select
                      value={uploadForm.category}
                      onChange={(e) => setUploadForm({ ...uploadForm, category: e.target.value })}
                      className="tw-w-full tw-px-3 tw-py-2 tw-rounded-lg tw-border tw-border-slate-300 tw-text-[0.9rem]"
                    >
                      <option value="">Seleziona categoria...</option>
                      <option value="cartella_clinica">Cartella Clinica</option>
                      <option value="esame">Esame</option>
                      <option value="risultato_analisi">Risultato Analisi</option>
                      <option value="consulenza">Consulenza</option>
                    </select>
                  </label>
                </div>

                <label className="tw-block tw-text-sm tw-font-semibold tw-text-slate-700 tw-mb-4">
                  Descrizione (opzionale)
                  <textarea
                    value={uploadForm.description}
                    onChange={(e) => setUploadForm({ ...uploadForm, description: e.target.value })}
                    placeholder="Breve descrizione del documento..."
                    rows={2}
                    className="tw-w-full tw-px-3 tw-py-2 tw-rounded-lg tw-border tw-border-slate-300 tw-text-[0.9rem] tw-resize-y"
                  />
                </label>

                <div className="tw-flex tw-items-center tw-gap-3">
                  <input
                    ref={fileInputRef}
                    type="file"
                    className="tw-hidden"
                    accept=".pdf,.jpg,.jpeg,.png,.doc,.docx"
                  />
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="tw-bg-slate-500 tw-text-white tw-px-3.5 tw-py-2 tw-rounded-lg tw-text-sm tw-font-semibold hover:tw-bg-slate-600"
                  >
                    Scegli file...
                  </button>
                  {fileInputRef.current?.files?.[0] && (
                    <span className="tw-text-slate-600 tw-text-[0.92rem]">
                      {fileInputRef.current.files[0].name}
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={handleUpload}
                    disabled={uploading || !fileInputRef.current?.files?.[0]}
                    className={`tw-ml-auto tw-px-3.5 tw-py-2 tw-rounded-lg tw-text-white tw-font-semibold tw-flex tw-items-center tw-gap-1.5 ${uploading || !fileInputRef.current?.files?.[0] ? 'tw-bg-green-400 tw-cursor-not-allowed' : 'tw-bg-green-600 tw-cursor-pointer hover:tw-bg-green-700'}`}
                  >
                    {uploading ? (
                      <>
                        <Loader2 size={16} className="tw-animate-spin" />
                        Caricamento...
                      </>
                    ) : (
                      <>
                        <Upload size={16} />
                        Carica
                      </>
                    )}
                  </button>
                </div>
              </div>
            )}

            {/* Filter by Category */}
            <div className="tw-flex tw-flex-wrap tw-gap-2 tw-mb-4">
              <button
                type="button"
                onClick={() => { setSelectedCategory(''); loadPatientDocuments(selectedPatient._id); }}
                className={`tw-px-4 tw-py-2 tw-rounded-lg tw-text-sm tw-font-semibold ${!selectedCategory ? 'tw-bg-brand tw-text-white' : 'tw-bg-slate-200 tw-text-slate-700 hover:tw-bg-slate-300'}`}
              >
                Tutti
              </button>
              {(Object.keys(categoryLabels) as string[]).map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => { setSelectedCategory(cat); loadPatientDocuments(selectedPatient._id); }}
                  className={`tw-px-4 tw-py-2 tw-rounded-lg tw-text-sm tw-font-semibold ${selectedCategory === cat ? 'tw-text-white' : 'tw-bg-slate-200 tw-text-slate-700 hover:tw-bg-slate-300'}`}
                  style={{ background: selectedCategory === cat ? categoryColors[cat] : undefined }}
                >
                  {categoryLabels[cat]}
                </button>
              ))}
            </div>

            {/* Documents List */}
            {documents.length === 0 ? (
              <p className="tw-text-center tw-py-8 tw-text-slate-500">
                Nessun documento presente per questo paziente.
              </p>
            ) : (
              <div className="tw-flex tw-flex-col tw-gap-3">
                {documents.map((doc) => {
                  const Icon = categoryIcons[doc.category] || FolderOpen;
                  return (
                    <div
                      key={doc._id}
                      className="tw-flex tw-items-center tw-gap-4 tw-p-4 tw-border tw-border-slate-200 tw-rounded-xl tw-bg-white"
                    >
                      <div
                        className="tw-w-12 tw-h-12 tw-rounded-lg tw-flex tw-items-center tw-justify-center tw-flex-shrink-0"
                        style={{ backgroundColor: `${categoryColors[doc.category]}20` }}
                      >
                        <Icon size={24} color={categoryColors[doc.category]} />
                      </div>
                      <div className="tw-flex-1 tw-min-w-0">
                        <div className="tw-flex tw-items-center tw-gap-2 tw-mb-1">
                          <span
                            className="tw-text-xs tw-px-2 tw-py-0.5 tw-rounded-full tw-font-semibold tw-whitespace-nowrap"
                            style={{ backgroundColor: `${categoryColors[doc.category]}20`, color: categoryColors[doc.category] }}
                          >
                            {categoryLabels[doc.category]}
                          </span>
                          <strong className="tw-truncate">
                            {doc.title}
                          </strong>
                        </div>
                        {doc.description && (
                          <p className="tw-m-0 tw-text-[0.85rem] tw-text-slate-500 tw-mb-1">
                            {doc.description}
                          </p>
                        )}
                        <p className="tw-m-0 tw-text-[0.8rem] tw-text-slate-400">
                          {formatDate(doc.createdAt)} {doc.uploadedByNome && `• Caricato da ${doc.uploadedByNome}`}
                        </p>
                      </div>
                      <div className="tw-flex tw-flex-wrap tw-gap-2 tw-flex-shrink-0">
                        <button
                          type="button"
                          onClick={() => openDocument(doc._id, doc.contentType, doc.fileName)}
                          className="tw-bg-brand-700 tw-text-white tw-px-3 tw-py-2 tw-rounded-lg tw-flex tw-items-center tw-gap-1.5 tw-text-sm tw-font-semibold hover:tw-bg-brand-700"
                        >
                          <Eye size={16} />
                          Apri
                        </button>
                        <button
                          type="button"
                          onClick={() => printDocument(doc._id, doc.contentType, doc.fileName)}
                          className="tw-bg-teal-700 tw-text-white tw-px-3 tw-py-2 tw-rounded-lg tw-flex tw-items-center tw-gap-1.5 tw-text-sm tw-font-semibold hover:tw-bg-teal-800"
                        >
                          <Printer size={16} />
                          Stampa
                        </button>
                        <button
                          type="button"
                          onClick={() => downloadDocument(doc._id, doc.fileName)}
                          className="tw-bg-green-600 tw-text-white tw-px-3 tw-py-2 tw-rounded-lg tw-flex tw-items-center tw-gap-1.5 tw-text-sm tw-font-semibold hover:tw-bg-green-700"
                        >
                          <Download size={16} />
                          Scarica
                        </button>
                        {canEdit && (
                          <button
                            type="button"
                            onClick={() => deleteDocument(doc._id)}
                            className="tw-bg-red-600 tw-text-white tw-px-3 tw-py-2 tw-rounded-lg tw-flex tw-items-center tw-gap-1.5 tw-text-sm tw-font-semibold hover:tw-bg-red-700"
                          >
                            <Trash2 size={16} />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ═══ MODAL CHAT PAZIENTE ═══ */}
      {chatPatient && (
        <div className="tw-fixed tw-inset-0 tw-z-50 tw-bg-black/60 tw-flex tw-items-start tw-justify-center tw-p-4 tw-overflow-y-auto" onClick={() => setChatPatient(null)}>
          <div className="tw-bg-white tw-rounded-2xl tw-shadow-2xl tw-w-full tw-max-w-[720px] tw-my-10 tw-p-6" onClick={e => e.stopPropagation()}>
            <div className="tw-flex tw-justify-between tw-items-center tw-mb-4 tw-flex-wrap tw-gap-2">
              <h3 className="tw-m-0 tw-text-brand tw-text-lg">
                💬 Chat con operatore — {chatPatient.firstName} {chatPatient.lastName}
              </h3>
              <button onClick={() => setChatPatient(null)} className="tw-bg-slate-100 tw-border tw-border-slate-200 tw-rounded-md tw-px-2.5 tw-py-1.5 tw-cursor-pointer hover:tw-bg-slate-200">
                <X size={18} />
              </button>
            </div>
            <ChatWidget
              scope="patient"
              patientId={chatPatient._id}
              title=""
              height={520}
            />
          </div>
        </div>
      )}

      {/* ═══ MODAL ANAGRAFICA COMPLETA ═══ */}
      {showAnagraficaModal && selectedAnagrafica && (
        <div className="tw-fixed tw-inset-0 tw-z-50 tw-bg-black/60 tw-flex tw-items-start tw-justify-center tw-p-4 tw-overflow-y-auto" onClick={() => setShowAnagraficaModal(false)}>
          <div className="tw-bg-white tw-rounded-2xl tw-shadow-2xl tw-w-full tw-max-w-[700px] tw-my-10 tw-p-6" onClick={e => e.stopPropagation()}>
            <div className="tw-flex tw-justify-between tw-items-center tw-mb-4 tw-flex-wrap tw-gap-2">
              <h3 className="tw-m-0 tw-text-brand tw-text-lg">
                <User size={22} className="tw-inline tw-mr-2" />
                Anagrafica completa — {selectedAnagrafica.firstName} {selectedAnagrafica.lastName}
              </h3>
              <button onClick={() => setShowAnagraficaModal(false)} className="tw-bg-slate-100 tw-border tw-border-slate-200 tw-rounded-md tw-px-2.5 tw-py-1.5 tw-cursor-pointer hover:tw-bg-slate-200">
                <X size={18} />
              </button>
            </div>

            <div className="tw-grid tw-grid-cols-1 sm:tw-grid-cols-2 tw-gap-4 tw-text-sm">
              <div className="tw-bg-slate-50 tw-rounded-lg tw-p-3">
                <div className="tw-text-slate-500 tw-text-xs tw-mb-1">Nome</div>
                <div className="tw-font-semibold tw-text-slate-800">{selectedAnagrafica.firstName}</div>
              </div>
              <div className="tw-bg-slate-50 tw-rounded-lg tw-p-3">
                <div className="tw-text-slate-500 tw-text-xs tw-mb-1">Cognome</div>
                <div className="tw-font-semibold tw-text-slate-800">{selectedAnagrafica.lastName}</div>
              </div>
              <div className="tw-bg-slate-50 tw-rounded-lg tw-p-3">
                <div className="tw-text-slate-500 tw-text-xs tw-mb-1">Data di nascita</div>
                <div className="tw-font-semibold tw-text-slate-800">{formatDate(selectedAnagrafica.birthDate)}</div>
              </div>
              <div className="tw-bg-slate-50 tw-rounded-lg tw-p-3">
                <div className="tw-text-slate-500 tw-text-xs tw-mb-1">Codice Fiscale</div>
                <div className="tw-font-semibold tw-text-slate-800">
                  {selectedAnagrafica.codiceFiscale || '—'}
                  {selectedAnagrafica.codiceFiscaleCalcolato && (
                    <span className="tw-ml-2 tw-align-middle tw-text-[0.68rem] tw-font-medium tw-text-amber-700 tw-bg-amber-100 tw-rounded tw-px-1.5 tw-py-0.5" title="CF generato dal sistema dai dati di nascita — da verificare con documento ufficiale">calcolato</span>
                  )}
                </div>
              </div>
              {(selectedAnagrafica.sesso || selectedAnagrafica.luogoNascita || selectedAnagrafica.statoNascita) && (
                <div className="tw-bg-slate-50 tw-rounded-lg tw-p-3">
                  <div className="tw-text-slate-500 tw-text-xs tw-mb-1">Nato/a</div>
                  <div className="tw-font-semibold tw-text-slate-800">
                    {selectedAnagrafica.statoNascita
                      ? selectedAnagrafica.statoNascita
                      : `${selectedAnagrafica.luogoNascita || '—'}${selectedAnagrafica.provinciaNascita ? ` (${selectedAnagrafica.provinciaNascita})` : ''}`}
                    {selectedAnagrafica.sesso && <span className="tw-text-slate-500 tw-font-normal"> · {selectedAnagrafica.sesso === 'M' ? 'M' : 'F'}</span>}
                  </div>
                </div>
              )}
              <div className="tw-bg-slate-50 tw-rounded-lg tw-p-3 sm:tw-col-span-2">
                <div className="tw-text-slate-500 tw-text-xs tw-mb-1">Indirizzo</div>
                <div className="tw-font-semibold tw-text-slate-800">{selectedAnagrafica.address || '—'}</div>
              </div>
              <div className="tw-bg-slate-50 tw-rounded-lg tw-p-3">
                <div className="tw-text-slate-500 tw-text-xs tw-mb-1">Telefono</div>
                <div className="tw-font-semibold tw-text-slate-800">{selectedAnagrafica.contactPhone || '—'}</div>
              </div>
              <div className="tw-bg-slate-50 tw-rounded-lg tw-p-3">
                <div className="tw-text-slate-500 tw-text-xs tw-mb-1">Email</div>
                <div className="tw-font-semibold tw-text-slate-800">{selectedAnagrafica.email || '—'}</div>
              </div>
              <div className="tw-bg-slate-50 tw-rounded-lg tw-p-3 sm:tw-col-span-2">
                <div className="tw-text-slate-500 tw-text-xs tw-mb-1">Fabbisogni assistenziali</div>
                <div className="tw-font-semibold tw-text-slate-800">{selectedAnagrafica.assistanceNeeds || '—'}</div>
              </div>
              {selectedAnagrafica.diagnosiAmmissione && (
                <div className="tw-bg-slate-50 tw-rounded-lg tw-p-3 sm:tw-col-span-2">
                  <div className="tw-text-slate-500 tw-text-xs tw-mb-1">Diagnosi di ammissione</div>
                  <div className="tw-font-semibold tw-text-slate-800">{selectedAnagrafica.diagnosiAmmissione}</div>
                </div>
              )}
              {selectedAnagrafica.comorbilita && (
                <div className="tw-bg-slate-50 tw-rounded-lg tw-p-3 sm:tw-col-span-2">
                  <div className="tw-text-slate-500 tw-text-xs tw-mb-1">Comorbilità</div>
                  <div className="tw-font-semibold tw-text-slate-800">{selectedAnagrafica.comorbilita}</div>
                </div>
              )}
              {selectedAnagrafica.allergie && (
                <div className="tw-bg-slate-50 tw-rounded-lg tw-p-3 sm:tw-col-span-2">
                  <div className="tw-text-slate-500 tw-text-xs tw-mb-1">Allergie</div>
                  <div className="tw-font-semibold tw-text-slate-800">{selectedAnagrafica.allergie}</div>
                </div>
              )}
              {selectedAnagrafica.caregiverRiferimento && (
                <div className="tw-bg-slate-50 tw-rounded-lg tw-p-3">
                  <div className="tw-text-slate-500 tw-text-xs tw-mb-1">Caregiver di riferimento</div>
                  <div className="tw-font-semibold tw-text-slate-800">{selectedAnagrafica.caregiverRiferimento}</div>
                </div>
              )}
              {selectedAnagrafica.caregiverTelefono && (
                <div className="tw-bg-slate-50 tw-rounded-lg tw-p-3">
                  <div className="tw-text-slate-500 tw-text-xs tw-mb-1">Telefono caregiver</div>
                  <div className="tw-font-semibold tw-text-slate-800">{selectedAnagrafica.caregiverTelefono}</div>
                </div>
              )}
              {selectedAnagrafica.tipoGestione === 'convenzione' && selectedAnagrafica.siat && (
                <div className="tw-bg-slate-50 tw-rounded-lg tw-p-3 sm:tw-col-span-2">
                  <div className="tw-text-slate-500 tw-text-xs tw-mb-1">Dati SIAT / Convenzione</div>
                  <div className="tw-font-semibold tw-text-slate-800">
                    NPI: {selectedAnagrafica.siat.npi || '—'} — Auth: {selectedAnagrafica.siat.codiceAutorizzazione || '—'}
                  </div>
                </div>
              )}
            </div>

            <div className="tw-flex tw-justify-end tw-gap-3 tw-mt-6">
              <button
                type="button"
                onClick={() => setShowAnagraficaModal(false)}
                className="tw-px-4 tw-py-2 tw-rounded-lg tw-border tw-border-slate-200 tw-bg-white tw-text-slate-700 tw-font-semibold hover:tw-bg-slate-50"
              >
                Chiudi
              </button>
              {canEdit && (
                <button
                  type="button"
                  onClick={() => { setShowAnagraficaModal(false); apriModificaPaziente(selectedAnagrafica); }}
                  className="tw-px-4 tw-py-2 tw-rounded-lg tw-bg-brand tw-text-white tw-font-semibold hover:tw-bg-brand-dark tw-flex tw-items-center tw-gap-2"
                >
                  <Pencil size={16} />
                  Modifica
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ═══ MODAL CONTRATTO D'INCARICO ═══ */}
      {showContrattoModal && contrattoPatient && (
        <div className="tw-fixed tw-inset-0 tw-z-50 tw-bg-black/60 tw-flex tw-items-start tw-justify-center tw-p-4 tw-overflow-y-auto" onClick={chiudiContrattoModal}>
          <div className="tw-bg-white tw-rounded-2xl tw-shadow-2xl tw-w-full tw-max-w-[480px] tw-my-10 tw-p-6" onClick={e => e.stopPropagation()}>
            <div className="tw-flex tw-justify-between tw-items-center tw-mb-4 tw-flex-wrap tw-gap-2">
              <h3 className="tw-m-0 tw-text-brand tw-text-lg">
                <FileText size={22} className="tw-inline tw-mr-2" />
                Contratto d'incarico
              </h3>
              <button onClick={chiudiContrattoModal} className="tw-bg-slate-100 tw-border tw-border-slate-200 tw-rounded-md tw-px-2.5 tw-py-1.5 tw-cursor-pointer hover:tw-bg-slate-200">
                <X size={18} />
              </button>
            </div>

            <p className="tw-text-sm tw-text-slate-600 tw-mb-4">
              Genera il contratto per <strong>{contrattoPatient.firstName} {contrattoPatient.lastName}</strong>.
            </p>

            <div className="tw-mb-4">
              <label className="tw-block tw-text-sm tw-font-semibold tw-text-slate-700 tw-mb-2">Profilo da reclutare</label>
              <select
                value={contrattoProfilo}
                onChange={(e) => {
                  const nuovoProfilo = e.target.value as 'Operatore generale' | 'Assistente familiare';
                  setContrattoProfilo(nuovoProfilo);
                  setContrattoImporto(nuovoProfilo === 'Assistente familiare' ? '250' : '150');
                }}
                className="tw-w-full tw-px-3 tw-py-2 tw-rounded-lg tw-border tw-border-slate-300 tw-text-[0.9rem]"
              >
                <option value="Operatore generale">Operatore generale</option>
                <option value="Assistente familiare">Assistente familiare (badante/colf)</option>
              </select>
            </div>

            <div className="tw-mb-4 tw-bg-emerald-50 tw-border tw-border-emerald-200 tw-rounded-lg tw-p-3">
              <label className="tw-block tw-text-sm tw-font-semibold tw-text-emerald-800 tw-mb-2">💶 Importo da addebitare (€, prima dell'IVA)</label>
              <input
                type="number"
                min="0"
                step="0.01"
                value={contrattoImporto}
                onChange={(e) => setContrattoImporto(e.target.value)}
                className="tw-w-full tw-px-3 tw-py-2 tw-rounded-lg tw-border tw-border-emerald-300 tw-text-[0.9rem]"
              />
              {contrattoProfilo === 'Assistente familiare' ? (
                <p className="tw-text-xs tw-text-emerald-700 tw-mt-1 tw-mb-0">
                  IVA 22%: € {(Number(contrattoImporto || 0) * 0.22).toFixed(2).replace('.', ',')} — Totale IVA inclusa: € {(Number(contrattoImporto || 0) * 1.22).toFixed(2).replace('.', ',')}
                </p>
              ) : (
                <p className="tw-text-xs tw-text-emerald-700 tw-mt-1 tw-mb-0">Importo oltre IVA, come indicato nel contratto.</p>
              )}
            </div>

            <div className="tw-mb-4">
              <label className="tw-block tw-text-sm tw-font-semibold tw-text-slate-700 tw-mb-2">Email destinatario (per firma)</label>
              <input
                type="email"
                value={contrattoEmail}
                onChange={(e) => setContrattoEmail(e.target.value)}
                placeholder="paziente@email.com"
                className="tw-w-full tw-px-3 tw-py-2 tw-rounded-lg tw-border tw-border-slate-300 tw-text-[0.9rem]"
              />
            </div>

            <div className="tw-mb-4 tw-bg-amber-50 tw-border tw-border-amber-200 tw-rounded-lg tw-p-3">
              <label className="tw-block tw-text-sm tw-font-semibold tw-text-slate-700 tw-mb-2">📎 Documento preventivo da allegare (opzionale)</label>
              {contrattoPreventivi.length > 0 && (
                <select
                  value={contrattoPreventivoId}
                  onChange={(e) => setContrattoPreventivoId(e.target.value)}
                  className="tw-w-full tw-px-3 tw-py-2 tw-rounded-lg tw-border tw-border-slate-300 tw-text-[0.9rem] tw-mb-2"
                >
                  <option value="">Nessun preventivo dal gestionale</option>
                  {contrattoPreventivi.map(p => (
                    <option key={p._id} value={p._id}>
                      {p.numero} — €{Number(p.totale || 0).toFixed(2)} ({new Date(p.data).toLocaleDateString('it-IT')})
                    </option>
                  ))}
                </select>
              )}
              <input
                type="file"
                accept=".pdf,image/*"
                onChange={(e) => setContrattoAllegato(e.target.files?.[0] || null)}
                className="tw-w-full tw-text-sm tw-text-slate-600"
              />
              <p className="tw-text-xs tw-text-slate-500 tw-mt-1 tw-mb-0">
                Puoi allegare un preventivo già emesso (verrà inviato in PDF) e/o caricare un file. Il paziente lo riceverà in allegato e potrà scaricarlo prima di firmare.
              </p>
            </div>

            <div className="tw-flex tw-justify-end tw-gap-3">
              <button
                onClick={chiudiContrattoModal}
                className="tw-px-4 tw-py-2 tw-rounded-lg tw-border tw-border-slate-200 tw-bg-white tw-text-slate-700 tw-font-semibold hover:tw-bg-slate-50"
              >
                Annulla
              </button>
              <button
                onClick={stampaContratto}
                disabled={contrattoLoading}
                className="tw-px-4 tw-py-2 tw-rounded-lg tw-bg-brand tw-text-white tw-font-semibold hover:tw-bg-brand-dark tw-flex tw-items-center tw-gap-2"
              >
                <Printer size={16} />
                {contrattoLoading ? 'Creazione...' : 'Stampa / PDF'}
              </button>
              <button
                onClick={inviaContrattoEmail}
                disabled={contrattoLoading}
                className="tw-px-4 tw-py-2 tw-rounded-lg tw-bg-emerald-600 tw-text-white tw-font-semibold hover:tw-bg-emerald-700 tw-flex tw-items-center tw-gap-2"
              >
                <Mail size={16} />
                {contrattoLoading ? 'Invio...' : 'Invia firma'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ═══ MODAL MANDATO RX TEAM (foglio di accompagnamento diagnostica domiciliare) ═══ */}
      {showRxTeamModal && rxTeamPatient && (
        <div className="tw-fixed tw-inset-0 tw-z-50 tw-bg-black/60 tw-flex tw-items-start tw-justify-center tw-p-4 tw-overflow-y-auto" onClick={chiudiRxTeamModal}>
          <div className="tw-bg-white tw-rounded-2xl tw-shadow-2xl tw-w-full tw-max-w-[560px] tw-my-10 tw-p-6" onClick={e => e.stopPropagation()}>
            <div className="tw-flex tw-justify-between tw-items-center tw-mb-4 tw-flex-wrap tw-gap-2">
              <h3 className="tw-m-0 tw-text-brand tw-text-lg">
                <Stethoscope size={22} className="tw-inline tw-mr-2" />
                Foglio di accompagnamento RX Team
              </h3>
              <button onClick={chiudiRxTeamModal} className="tw-bg-slate-100 tw-border tw-border-slate-200 tw-rounded-md tw-px-2.5 tw-py-1.5 tw-cursor-pointer hover:tw-bg-slate-200">
                <X size={18} />
              </button>
            </div>

            <p className="tw-text-sm tw-text-slate-600 tw-mb-4">
              Prestazione diagnostica domiciliare per <strong>{rxTeamPatient.firstName} {rxTeamPatient.lastName}</strong> — collaborazione Abbraccio Cure Domiciliari × RX Team.
            </p>

            <div className="tw-mb-4">
              <label className="tw-block tw-text-sm tw-font-semibold tw-text-slate-700 tw-mb-2">Esame/i richiesto/i</label>
              <div className="tw-flex tw-flex-col tw-gap-2 tw-bg-slate-50 tw-border tw-border-slate-200 tw-rounded-lg tw-p-3">
                {([
                  ['rx_domiciliare', 'RX domiciliare', 'Distretto / sede'],
                  ['ecografia_domiciliare', 'Ecografia domiciliare', 'Tipo'],
                  ['ecocolordoppler', 'EcoColorDoppler', 'Distretto'],
                  ['ecocolordoppler_tsa', 'EcoColorDoppler TSA', 'Note'],
                  ['altro', 'Altro esame', 'Specificare'],
                ] as const).map(([key, label, placeholder]) => (
                  <div key={key} className="tw-flex tw-items-center tw-gap-2">
                    <input
                      type="checkbox"
                      checked={rxTeamEsami[key]?.attivo || false}
                      onChange={(e) => setRxTeamEsami(prev => ({ ...prev, [key]: { ...prev[key], attivo: e.target.checked } }))}
                    />
                    <span className="tw-text-sm tw-text-slate-700 tw-w-44 tw-flex-shrink-0">{label}</span>
                    <input
                      type="text"
                      value={rxTeamEsami[key]?.dettaglio || ''}
                      onChange={(e) => setRxTeamEsami(prev => ({ ...prev, [key]: { ...prev[key], dettaglio: e.target.value } }))}
                      placeholder={placeholder}
                      disabled={!rxTeamEsami[key]?.attivo}
                      className="tw-flex-1 tw-px-2 tw-py-1.5 tw-rounded-md tw-border tw-border-slate-300 tw-text-sm disabled:tw-bg-slate-100"
                    />
                  </div>
                ))}
              </div>
            </div>

            <div className="tw-mb-4">
              <label className="tw-block tw-text-sm tw-font-semibold tw-text-slate-700 tw-mb-2">Prescrizione medica</label>
              <select
                value={rxTeamPrescrizione}
                onChange={(e) => setRxTeamPrescrizione(e.target.value as any)}
                className="tw-w-full tw-px-3 tw-py-2 tw-rounded-lg tw-border tw-border-slate-300 tw-text-[0.9rem]"
              >
                <option value="allegata">Allegata</option>
                <option value="da_consegnare">Da consegnare al professionista</option>
                <option value="non_prevista">Non prevista per la prestazione concordata</option>
              </select>
            </div>

            <div className="tw-mb-4">
              <label className="tw-block tw-text-sm tw-font-semibold tw-text-slate-700 tw-mb-2">Quesito clinico / indicazioni</label>
              <textarea
                value={rxTeamQuesitoClinico}
                onChange={(e) => setRxTeamQuesitoClinico(e.target.value)}
                rows={2}
                className="tw-w-full tw-px-3 tw-py-2 tw-rounded-lg tw-border tw-border-slate-300 tw-text-[0.9rem]"
              />
            </div>

            <div className="tw-mb-4 tw-bg-emerald-50 tw-border tw-border-emerald-200 tw-rounded-lg tw-p-3">
              <label className="tw-block tw-text-sm tw-font-semibold tw-text-emerald-800 tw-mb-2">💶 Compenso dell'esame (€)</label>
              <input
                type="number"
                min="0"
                step="0.01"
                value={rxTeamCompenso}
                onChange={(e) => setRxTeamCompenso(e.target.value)}
                placeholder="es. 80.00"
                className="tw-w-full tw-px-3 tw-py-2 tw-rounded-lg tw-border tw-border-emerald-300 tw-text-[0.9rem]"
              />
              <p className="tw-text-xs tw-text-emerald-700 tw-mt-1 tw-mb-0">
                Il compenso viene corrisposto direttamente a RX Team dal paziente. Comparirà nel documento come importo da accettare alla firma.
              </p>
            </div>

            <div className="tw-grid tw-grid-cols-2 tw-gap-3 tw-mb-4">
              <div>
                <label className="tw-block tw-text-sm tw-font-semibold tw-text-slate-700 tw-mb-2">Data esecuzione concordata</label>
                <input
                  type="text"
                  value={rxTeamDataEsecuzione}
                  onChange={(e) => setRxTeamDataEsecuzione(e.target.value)}
                  placeholder="es. 15/10/2026"
                  className="tw-w-full tw-px-3 tw-py-2 tw-rounded-lg tw-border tw-border-slate-300 tw-text-[0.9rem]"
                />
              </div>
              <div>
                <label className="tw-block tw-text-sm tw-font-semibold tw-text-slate-700 tw-mb-2">Fascia oraria</label>
                <input
                  type="text"
                  value={rxTeamFasciaOraria}
                  onChange={(e) => setRxTeamFasciaOraria(e.target.value)}
                  placeholder="es. 9:00-12:00"
                  className="tw-w-full tw-px-3 tw-py-2 tw-rounded-lg tw-border tw-border-slate-300 tw-text-[0.9rem]"
                />
              </div>
              <div>
                <label className="tw-block tw-text-sm tw-font-semibold tw-text-slate-700 tw-mb-2">Referente RX Team</label>
                <input
                  type="text"
                  value={rxTeamReferente}
                  onChange={(e) => setRxTeamReferente(e.target.value)}
                  className="tw-w-full tw-px-3 tw-py-2 tw-rounded-lg tw-border tw-border-slate-300 tw-text-[0.9rem]"
                />
              </div>
              <div>
                <label className="tw-block tw-text-sm tw-font-semibold tw-text-slate-700 tw-mb-2">Recapito / note</label>
                <input
                  type="text"
                  value={rxTeamRecapitoNote}
                  onChange={(e) => setRxTeamRecapitoNote(e.target.value)}
                  className="tw-w-full tw-px-3 tw-py-2 tw-rounded-lg tw-border tw-border-slate-300 tw-text-[0.9rem]"
                />
              </div>
            </div>

            <div className="tw-mb-4">
              <label className="tw-block tw-text-sm tw-font-semibold tw-text-slate-700 tw-mb-2">Informazioni per l'accesso domiciliare</label>
              <div className="tw-grid tw-grid-cols-2 tw-gap-x-3 tw-gap-y-1.5 tw-bg-slate-50 tw-border tw-border-slate-200 tw-rounded-lg tw-p-3">
                {([
                  ['allettato', 'Allettato'],
                  ['deambulante', 'Deambulante'],
                  ['carrozzina', 'Carrozzina'],
                  ['ascensore', 'Ascensore'],
                  ['scaleAccessoDifficoltoso', 'Scale/accesso difficoltoso'],
                  ['ossigenoterapia', 'Ossigenoterapia'],
                ] as const).map(([key, label]) => (
                  <label key={key} className="tw-flex tw-items-center tw-gap-2 tw-text-sm tw-text-slate-700">
                    <input
                      type="checkbox"
                      checked={rxTeamAccesso[key] || false}
                      onChange={(e) => setRxTeamAccesso(prev => ({ ...prev, [key]: e.target.checked }))}
                    />
                    {label}
                  </label>
                ))}
              </div>
            </div>

            <div className="tw-mb-4">
              <label className="tw-block tw-text-sm tw-font-semibold tw-text-slate-700 tw-mb-2">Note organizzative</label>
              <textarea
                value={rxTeamNoteOrganizzative}
                onChange={(e) => setRxTeamNoteOrganizzative(e.target.value)}
                rows={2}
                className="tw-w-full tw-px-3 tw-py-2 tw-rounded-lg tw-border tw-border-slate-300 tw-text-[0.9rem]"
              />
            </div>

            <div className="tw-mb-4">
              <label className="tw-block tw-text-sm tw-font-semibold tw-text-slate-700 tw-mb-2">Email destinatario (per firma)</label>
              <input
                type="email"
                value={rxTeamEmail}
                onChange={(e) => setRxTeamEmail(e.target.value)}
                placeholder="paziente@email.com"
                className="tw-w-full tw-px-3 tw-py-2 tw-rounded-lg tw-border tw-border-slate-300 tw-text-[0.9rem]"
              />
            </div>

            <div className="tw-flex tw-justify-end tw-gap-3">
              <button
                onClick={chiudiRxTeamModal}
                className="tw-px-4 tw-py-2 tw-rounded-lg tw-border tw-border-slate-200 tw-bg-white tw-text-slate-700 tw-font-semibold hover:tw-bg-slate-50"
              >
                Annulla
              </button>
              <button
                onClick={stampaMandatoRxTeam}
                disabled={rxTeamLoading}
                className="tw-px-4 tw-py-2 tw-rounded-lg tw-bg-brand tw-text-white tw-font-semibold hover:tw-bg-brand-dark tw-flex tw-items-center tw-gap-2"
              >
                <Printer size={16} />
                {rxTeamLoading ? 'Creazione...' : 'Stampa / PDF'}
              </button>
              <button
                onClick={inviaMandatoRxTeamEmail}
                disabled={rxTeamLoading}
                className="tw-px-4 tw-py-2 tw-rounded-lg tw-bg-emerald-600 tw-text-white tw-font-semibold hover:tw-bg-emerald-700 tw-flex tw-items-center tw-gap-2"
              >
                <Mail size={16} />
                {rxTeamLoading ? 'Invio...' : 'Invia firma'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ═══ MODAL PREVENTIVO RAPIDO (senza piano di lavoro) ═══ */}
      {preventivoRapidoPaziente && (
        <div className="tw-fixed tw-inset-0 tw-z-50 tw-bg-black/60 tw-flex tw-items-start tw-justify-center tw-p-4 tw-overflow-y-auto" onClick={chiudiPreventivoRapido}>
          <div className={`tw-bg-white tw-rounded-2xl tw-shadow-2xl tw-w-full ${preventivoRapidoCalc ? 'tw-max-w-[920px]' : 'tw-max-w-[640px]'} tw-my-10 tw-p-6`} onClick={e => e.stopPropagation()}>
            <h3 className="tw-m-0 tw-mb-1 tw-text-brand tw-text-lg tw-font-bold">
              📄 Nuovo preventivo
            </h3>
            <p className="tw-text-sm tw-text-slate-500 tw-mb-4">
              {preventivoRapidoPaziente.firstName} {preventivoRapidoPaziente.lastName} — generato subito, senza creare un piano di lavoro
            </p>
            <form onSubmit={generaPreventivoRapido}>
              <div className="tw-flex tw-flex-col sm:tw-flex-row tw-gap-3 tw-mb-4">
                <div className="tw-flex-1">
                  <label className="tw-block tw-text-sm tw-font-semibold tw-mb-1.5">Data prestazione</label>
                  <input
                    type="date"
                    value={preventivoRapidoData}
                    onChange={e => setPreventivoRapidoData(e.target.value)}
                    className="tw-w-full tw-p-2.5 tw-rounded-lg tw-border tw-border-slate-300 tw-box-border"
                  />
                </div>
                <div className="tw-flex-1">
                  <label className="tw-block tw-text-sm tw-font-semibold tw-mb-1.5">Codice Fiscale paziente</label>
                  <input
                    type="text"
                    value={preventivoRapidoCF}
                    onChange={e => setPreventivoRapidoCF(e.target.value.toUpperCase())}
                    placeholder="RSSMRA70A01H501Z"
                    className="tw-w-full tw-p-2.5 tw-rounded-lg tw-border tw-border-slate-300 tw-box-border tw-font-mono tw-uppercase"
                  />
                </div>
              </div>

              {/* Calcolatore dal listino (stessa UI della landing pubblica /preventivo) */}
              <button
                type="button"
                onClick={() => setPreventivoRapidoCalc(o => !o)}
                className="tw-w-full tw-mb-4 tw-py-2.5 tw-rounded-lg tw-font-bold tw-border-0 tw-flex tw-items-center tw-justify-center tw-gap-2 tw-cursor-pointer"
                style={{ background: preventivoRapidoCalc ? 'var(--brand-100)' : 'linear-gradient(135deg,var(--brand-800),var(--brand-700))', color: preventivoRapidoCalc ? 'var(--brand-800)' : '#fff' }}
              >
                <Calculator size={17} />
                {preventivoRapidoCalc ? 'Chiudi il calcolatore' : '🧮 Apri il calcolatore dal listino'}
              </button>
              {preventivoRapidoCalc && (
                <div className="tw-mb-4">
                  <CalcolatorePreventivoListino
                    onConferma={applicaCalcolatorePreventivoRapido}
                    onChiudi={() => setPreventivoRapidoCalc(false)}
                    labelConferma="Usa questo preventivo nelle righe"
                    prezziModificabili
                  />
                </div>
              )}

              <div className="tw-mb-4">
                <label className="tw-block tw-text-sm tw-font-semibold tw-mb-2">Prestazioni</label>
                {preventivoRapidoRighe.map((riga, i) => (
                  <div key={i} className="tw-flex tw-flex-col tw-gap-1.5 tw-mb-2.5 tw-p-2 tw-rounded-lg tw-bg-slate-50 tw-border tw-border-slate-200">
                  <div className="tw-flex tw-gap-2">
                    <select
                      value={riga.tariffarioId}
                      onChange={e => selezionaTariffarioRiga(i, e.target.value)}
                      className="tw-w-full tw-p-2 tw-rounded-lg tw-border tw-border-slate-300 tw-bg-white"
                      title="Carica dal tariffario"
                    >
                      <option value="">— Scegli dal tariffario (opzionale) —</option>
                      {Object.keys(TARIFFARIO_CATEGORIE_LABEL).map(cat => {
                        const vociCat = tariffarioVoci.filter(v => v.categoria === cat);
                        if (vociCat.length === 0) return null;
                        return (
                          <optgroup key={cat} label={TARIFFARIO_CATEGORIE_LABEL[cat]}>
                            {vociCat.map(v => (
                              <option key={v._id} value={v._id}>{v.nome} ({v.prezzo.toLocaleString('it-IT', { style: 'currency', currency: 'EUR' })})</option>
                            ))}
                          </optgroup>
                        );
                      })}
                      {(() => {
                        const altre = tariffarioVoci.filter(v => !TARIFFARIO_CATEGORIE_LABEL[v.categoria]);
                        if (altre.length === 0) return null;
                        return (
                          <optgroup label="Altro">
                            {altre.map(v => (
                              <option key={v._id} value={v._id}>{v.nome} ({v.prezzo.toLocaleString('it-IT', { style: 'currency', currency: 'EUR' })})</option>
                            ))}
                          </optgroup>
                        );
                      })()}
                    </select>
                  </div>
                  <div className="tw-flex tw-flex-wrap tw-gap-2 tw-items-start">
                    <input
                      type="text"
                      value={riga.descrizione}
                      onChange={e => aggiornaRigaPreventivoRapido(i, 'descrizione', e.target.value)}
                      placeholder="Descrizione prestazione"
                      className="tw-w-full sm:tw-w-auto sm:tw-flex-[2] tw-p-2 tw-rounded-lg tw-border tw-border-slate-300"
                    />
                    <input
                      type="number"
                      min={0.01}
                      step={0.01}
                      value={riga.quantita}
                      onChange={e => aggiornaRigaPreventivoRapido(i, 'quantita', Number(e.target.value))}
                      title="Quantità"
                      className="tw-flex-1 sm:tw-flex-none sm:tw-w-[64px] tw-p-2 tw-rounded-lg tw-border tw-border-slate-300"
                    />
                    <input
                      type="number"
                      min={0}
                      step={0.01}
                      value={riga.prezzoUnitario}
                      onChange={e => aggiornaRigaPreventivoRapido(i, 'prezzoUnitario', Number(e.target.value))}
                      placeholder="€"
                      title="Prezzo unitario"
                      className="tw-flex-1 sm:tw-flex-none sm:tw-w-[90px] tw-p-2 tw-rounded-lg tw-border tw-border-slate-300"
                    />
                    <select
                      value={riga.aliquotaIva}
                      onChange={e => aggiornaRigaPreventivoRapido(i, 'aliquotaIva', Number(e.target.value))}
                      title="IVA"
                      className="tw-flex-1 sm:tw-flex-none sm:tw-w-[92px] tw-p-2 tw-rounded-lg tw-border tw-border-slate-300"
                    >
                      <option value={0}>Esente</option>
                      <option value={4}>IVA 4%</option>
                      <option value={5}>IVA 5%</option>
                      <option value={10}>IVA 10%</option>
                      <option value={22}>IVA 22%</option>
                    </select>
                    <button
                      type="button"
                      onClick={() => rimuoviRigaPreventivoRapido(i)}
                      disabled={preventivoRapidoRighe.length === 1}
                      className="tw-px-2.5 tw-py-2 tw-rounded-lg tw-bg-red-50 tw-text-red-700 tw-font-bold tw-border-0 disabled:tw-opacity-40"
                    >
                      ✕
                    </button>
                  </div>
                  </div>
                ))}
                <button
                  type="button"
                  onClick={aggiungiRigaPreventivoRapido}
                  className="tw-px-3.5 tw-py-2 tw-rounded-lg tw-border tw-border-slate-300 tw-bg-slate-50 tw-font-semibold"
                >
                  + Aggiungi riga
                </button>
              </div>

              <div className="tw-mb-4">
                <label className="tw-block tw-text-sm tw-font-semibold tw-mb-1.5">Note (opzionale)</label>
                <textarea
                  value={preventivoRapidoNote}
                  onChange={e => setPreventivoRapidoNote(e.target.value)}
                  rows={2}
                  className="tw-w-full tw-p-2.5 tw-rounded-lg tw-border tw-border-slate-300 tw-box-border"
                />
              </div>

              <div className="tw-flex tw-justify-between tw-items-center tw-mb-4 tw-gap-2 tw-bg-emerald-50 tw-border tw-border-emerald-200 tw-rounded-lg tw-p-3">
                <div className="tw-text-sm tw-text-emerald-800">
                  Imponibile {totalePreventivoRapido.imponibile.toLocaleString('it-IT', { style: 'currency', currency: 'EUR' })}
                  {totalePreventivoRapido.iva > 0
                    ? ` + IVA ${totalePreventivoRapido.iva.toLocaleString('it-IT', { style: 'currency', currency: 'EUR' })}`
                    : ' · esente art. 10 c.1 n.18 DPR 633/72'}
                </div>
                <div className="tw-text-lg tw-font-bold tw-text-emerald-800">
                  {(totalePreventivoRapido.imponibile + totalePreventivoRapido.iva).toLocaleString('it-IT', { style: 'currency', currency: 'EUR' })}
                </div>
              </div>

              {preventivoRapidoError && (
                <div className="tw-text-red-600 tw-text-sm tw-mb-3">{preventivoRapidoError}</div>
              )}

              <div className="tw-flex tw-gap-2.5 tw-justify-end">
                <button
                  type="button"
                  onClick={chiudiPreventivoRapido}
                  className="tw-px-4 tw-py-2.5 tw-rounded-lg tw-border tw-border-slate-300 tw-bg-slate-50 tw-font-semibold"
                >
                  Annulla
                </button>
                <button
                  type="submit"
                  disabled={preventivoRapidoLoading}
                  className="tw-px-4.5 tw-py-2.5 tw-rounded-lg tw-bg-brand tw-text-white tw-font-bold tw-border-0"
                >
                  {preventivoRapidoLoading ? 'Generazione...' : 'Genera preventivo'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

    </section>
  );
}

export default Patients;
