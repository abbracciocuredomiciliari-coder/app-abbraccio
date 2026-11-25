import { useState, useEffect, Suspense, lazy } from 'react';
import { ToastContainer } from './components/ToastContainer';
import { useToast } from './hooks/useToast';
import { Link, useLocation, useNavigate, Route, Routes, Navigate } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import { ModalitaProvider, useModalita } from './context/ModalitaContext';
import ProtectedRoute from './components/ProtectedRoute';
import LoadingScreen from './components/LoadingScreen';
import Breadcrumb from './components/Breadcrumb';
import { ChatBadge } from './components/ChatBadge';
import { ConsegneBadge } from './components/ConsegneBadge';
import { EmailRicevuteBadge } from './components/EmailRicevuteBadge';
import AbbraccinoInterno from './components/AbbraccinoInterno';
import PromemoriaConsegne from './components/PromemoriaConsegne';

// Eager load per pagine leggere (login, dashboard)
import Login from './pages/Login';
import Register from './pages/Register';
import Dashboard from './pages/Dashboard';
const ForgotPassword = lazy(() => import('./pages/ForgotPassword'));
const ResetPassword = lazy(() => import('./pages/ResetPassword'));
const FirmaContratto = lazy(() => import('./pages/FirmaContratto'));
const FirmaContrattoPaziente = lazy(() => import('./pages/FirmaContrattoPaziente'));
const FirmaMandatoRxTeam = lazy(() => import('./pages/FirmaMandatoRxTeam'));
const FirmaVerbaleEsterno = lazy(() => import('./pages/FirmaVerbaleEsterno'));
const FirmaDocumento = lazy(() => import('./pages/FirmaDocumento'));
const FirmaRitenuta = lazy(() => import('./pages/FirmaRitenuta'));
const FirmaConsenso = lazy(() => import('./pages/FirmaConsenso'));
const FirmaPresenze = lazy(() => import('./pages/FirmaPresenze'));
const GestioneRitenute = lazy(() => import('./pages/GestioneRitenute'));
const RicercaGlobale = lazy(() => import('./pages/RicercaGlobale'));

// Lazy load per pagine pesanti
const Patients = lazy(() => import('./pages/Patients'));
const Staff = lazy(() => import('./pages/Staff'));
const WorkPlan = lazy(() => import('./pages/WorkPlan'));
const PlanningLavoro = lazy(() => import('./pages/PlanningLavoro'));
const Documentazione = lazy(() => import('./pages/Documentazione'));
const Protocolli = lazy(() => import('./pages/Protocolli'));
const Procedure = lazy(() => import('./pages/Procedure'));
const Strumenti = lazy(() => import('./pages/Strumenti'));
const WorkPlanAccessPage = lazy(() => import('./pages/WorkPlanAccessPage'));
const AccessiDiretti = lazy(() => import('./pages/AccessiDiretti'));
const StoricoCliniche = lazy(() => import('./pages/StoricoCliniche'));
const ArchivioCartelle = lazy(() => import('./pages/ArchivioCartelle'));
const CheckList = lazy(() => import('./pages/CheckList'));
const SchedaControlloDefibrillatore = lazy(() => import('./pages/SchedaControlloDefibrillatore'));
const CheckListGlucometro = lazy(() => import('./pages/CheckListGlucometro'));
const CheckListHub = lazy(() => import('./pages/CheckListHub'));
const GestioneUtenti = lazy(() => import('./pages/GestioneUtenti'));
const PortaleOperatore = lazy(() => import('./pages/PortaleOperatore'));
const ChatPage = lazy(() => import('./pages/ChatPage'));
const SignedReportsPage = lazy(() => import('./pages/SignedReportsPage'));
const ProfiloPersonale = lazy(() => import('./pages/ProfiloPersonale'));
const CompensoIncarichi = lazy(() => import('./pages/CompensoIncarichi'));
const EsamiStrumentali = lazy(() => import('./pages/EsamiStrumentali'));
const RichiestePresidiPage = lazy(() => import('./pages/RichiestePresidiPage'));
const ProtocolliProcedure = lazy(() => import('./pages/ProtocolliProcedure'));
const ReportConsegne = lazy(() => import('./pages/ReportConsegne'));
const GestioneFatturazione = lazy(() => import('./pages/GestioneFatturazione'));
const ArchivioFatture = lazy(() => import('./pages/ArchivioFatture'));
const ArchivioPreventivi = lazy(() => import('./pages/ArchivioPreventivi'));
const PreventivoVeloce = lazy(() => import('./pages/PreventivoVeloce'));
const ConsegneAmministrative = lazy(() => import('./pages/ConsegneAmministrative'));
const ConsegneHub = lazy(() => import('./pages/ConsegneHub'));
const ConsegnaEsterna = lazy(() => import('./pages/ConsegnaEsterna'));
const IscrizioneIntermediazione = lazy(() => import('./pages/IscrizioneIntermediazione'));
const CompletaCandidatura = lazy(() => import('./pages/CompletaCandidatura'));
const AreaFamiglia = lazy(() => import('./pages/AreaFamiglia'));
const ArchivioEmail = lazy(() => import('./pages/ArchivioEmail'));
const SitiWeb = lazy(() => import('./pages/SitiWeb'));
const BadantiIntermediazione = lazy(() => import('./pages/BadantiIntermediazione'));
const ArchiviIntermediazione = lazy(() => import('./pages/ArchiviIntermediazione'));
const RiunioniColloquio = lazy(() => import('./pages/RiunioniColloquio'));
const ColloquioPubblico = lazy(() => import('./pages/ColloquioPubblico'));
const GestioneContratti = lazy(() => import('./pages/GestioneContratti'));
const Tariffario = lazy(() => import('./pages/Tariffario'));
const GestioneConsensiGDPR = lazy(() => import('./pages/GestioneConsensiGDPR'));
const EsportazioneSIAT = lazy(() => import('./pages/EsportazioneSIAT'));
const RegistrazioneAccesso = lazy(() => import('./pages/RegistrazioneAccesso'));
const PazientiConvenzione = lazy(() => import('./pages/PazientiConvenzione'));
const PianificazionePrelievi = lazy(() => import('./pages/PianificazionePrelievi'));
const CentroPrelievi = lazy(() => import('./pages/CentroPrelievi'));
const AssegnazionePAI = lazy(() => import('./pages/AssegnazionePAI'));
const CentroPrenotazioniPrivato = lazy(() => import('./pages/CentroPrenotazioniPrivato'));
const CentroPrenotazioni = lazy(() => import('./pages/CentroPrenotazioni'));
const CentroPrenotazioniConvenzione = lazy(() => import('./pages/CentroPrenotazioniConvenzione'));
const GestioneRichieste = lazy(() => import('./pages/GestioneRichieste'));

const Amministrazione = lazy(() => import('./pages/Amministrazione'));
const AreaCommercialista = lazy(() => import('./pages/AreaCommercialista'));
const TrovaOperatori = lazy(() => import('./pages/TrovaOperatori'));
const PortalePaziente = lazy(() => import('./pages/PortalePaziente'));
const RichiestaServizio = lazy(() => import('./pages/RichiestaServizio'));
const LandingBadante = lazy(() => import('./pages/LandingBadante'));
const LandingPreventivo = lazy(() => import('./pages/LandingPreventivo'));
const RichiestaAssistenza = lazy(() => import('./pages/RichiestaAssistenza'));
const VerbaliEquipe = lazy(() => import('./pages/VerbaliEquipeRiunioni'));
const SchedaServizio = lazy(() => import('./pages/SchedaServizio'));
const Telemedicina = lazy(() => import('./pages/Telemedicina'));
const TelemedicinaSala = lazy(() => import('./pages/TelemedicinaSala'));
const TelemedicinaPaziente = lazy(() => import('./pages/TelemedicinaPaziente'));
import {
  Heart,
  LayoutDashboard,
  Users,
  UserPlus,
  ClipboardList,
  FileText,
  Mail,
  Calendar,
  Stethoscope,
  LogOut,
  User,
  BookOpen,
  Archive,
  CheckSquare,
  ShieldCheck,
  Shield,
  Briefcase,
  UserCircle,
  HeartPulse,
  Menu,
  X,
  Package,
  Building2,
  ArrowLeftRight,
  ChevronDown,
  Syringe,
  Map,
  Home,
  CalendarCheck,
  MessageCircle,
  Video,
  Calculator,
  Search,
  FileDown,
  Globe,
} from 'lucide-react';

// Ruoli con accesso completo (admin/coordinamento/direzione)
const RUOLI_PRIVILEGIATI = ['admin', 'coordinator', 'direttore'];
// Ruoli operativi (vedono solo il portale operatore)
const RUOLI_OPERATORI = ['caregiver', 'infermiere', 'oss', 'fisioterapista', 'medico'];

function isPrivilegiato(role: string) {
  return RUOLI_PRIVILEGIATI.includes(role);
}

// Destinazione iniziale coerente dopo il cambio area di lavoro
const HOME_PER_MODALITA: Record<string, string> = {
  privato: '/dashboard',
  convenzione: '/dashboard',
  consulenza: '/badanti-intermediazione',
  organizzativa: '/consegne',
};

function AppShell() {
  const { user, logout } = useAuth();
  const { modalita, setModalita, isConvenzione, isConsulenza, isOrganizzativa, modalitaAbilitata, canSwitch } = useModalita();
  const location = useLocation();
  const navigate = useNavigate();
  const [menuOpen, setMenuOpen] = useState(false);
  const [modalitaMenuOpen, setModalitaMenuOpen] = useState(false);
  const { toasts, removeToast } = useToast();

  const isActive = (path: string) => location.pathname === path;
  // Sezione menu aperta solo se contiene la pagina corrente (menu ridotto, stile demo)
  const secOpen = (...paths: string[]) => paths.some(p => location.pathname === p || location.pathname.startsWith(p + '/'));
  const isFirma = location.pathname.startsWith('/firma-');
  // Landing pubbliche e link esterni del sito: pagina dedicata senza menu/login
  const isLanding = ['/badante', '/preventivo', '/register', '/richiesta-servizio', '/richiesta-assistenza', '/scrivi-consegna', '/iscriviti-intermediazione', '/area-famiglia', '/colloquio'].includes(location.pathname)
    || location.pathname.startsWith('/completa-candidatura')
    || location.pathname.startsWith('/accessi-diretti');
  const operatore = user && !isPrivilegiato(user.role);

  // Chiudi il menu mobile a ogni cambio pagina
  useEffect(() => { setMenuOpen(false); }, [location.pathname]);

  // Register service worker for PWA — con aggiornamento automatico:
  // quando una nuova versione del SW prende il controllo ricarica la pagina
  // (evita che gli utenti restino su bundle vecchi in cache).
  useEffect(() => {
    if ('serviceWorker' in navigator) {
      let reloaded = false;
      navigator.serviceWorker.addEventListener('controllerchange', () => {
        if (reloaded) return;
        reloaded = true;
        window.location.reload();
      });
      // Rimuove registrazioni orfane di service-worker con percorso diverso
      // (es. vecchi /sw.js): il browser le aggiorna periodicamente e produce
      // l'errore 'Not found' in console.
      navigator.serviceWorker.getRegistrations?.().then(regs => {
        for (const r of regs) {
          const url = r.active?.scriptURL || r.waiting?.scriptURL || r.installing?.scriptURL || '';
          if (url && !url.endsWith('/service-worker.js')) r.unregister().catch(() => {});
        }
      }).catch(() => {});
      navigator.serviceWorker.register('/service-worker.js', { updateViaCache: 'none' })
        .then((registration) => {
          registration.update();
        })
        .catch(() => {});
    }
  }, []);

  return (
    <div className="app-shell">
      {/* Barra superiore mobile con hamburger */}
      {!isLanding && (
      <header className="mobile-topbar">
        {!isFirma && (
          <button type="button" className="hamburger" onClick={() => setMenuOpen(true)} aria-label="Apri menu">
            <Menu size={24} />
          </button>
        )}
        <img src="/logo.png" alt="Abbraccio Cure Domiciliari" className="mobile-topbar-logo" />
      </header>
      )}

      {/* Overlay scuro quando il menu mobile è aperto */}
      {!isFirma && !isLanding && menuOpen && <div className="sidebar-overlay" onClick={() => setMenuOpen(false)} />}

      {!isFirma && !isLanding && (
        <aside className={`sidebar${menuOpen ? ' open' : ''}`}>
        <button type="button" className="sidebar-close" onClick={() => setMenuOpen(false)} aria-label="Chiudi menu">
          <X size={22} />
        </button>
        <div style={{ padding: '14px 12px 10px', textAlign: 'center', borderBottom: '1px solid rgba(255,255,255,0.15)', marginBottom: '8px' }}>
          <div style={{ background: '#fff', borderRadius: '12px', padding: '10px 12px', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <img src="/logo.png" alt="Abbraccio Cure Domiciliari" style={{ width: '100%', maxWidth: '150px', maxHeight: '84px', objectFit: 'contain', display: 'block', margin: '0 auto' }} />
          </div>
          {/* Menu a tendina switch modalità */}
          {user && (
            <div style={{ position: 'relative' }}>
              <button
                type="button"
                onClick={() => { if (canSwitch) setModalitaMenuOpen(v => !v); }}
                title={
                  !canSwitch
                    ? `Abilitazione: solo ${modalitaAbilitata === 'privato' ? 'pazienti privati' : 'pazienti in convenzione'}`
                    : 'Cambia area di lavoro'
                }
                style={{
                  marginTop: '12px',
                  width: '100%',
                  padding: '8px 12px',
                  borderRadius: '8px',
                  border: canSwitch ? 'none' : '1px solid rgba(255,255,255,0.15)',
                  cursor: canSwitch ? 'pointer' : 'not-allowed',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '8px',
                  fontWeight: '700',
                  fontSize: '0.8rem',
                  background: isConvenzione ? 'rgba(2, 132, 199, 0.25)' : 'rgba(255,255,255,0.1)',
                  color: !canSwitch ? 'rgba(255,255,255,0.35)' : isConvenzione ? '#7dd3fc' : 'rgba(255,255,255,0.7)',
                  transition: 'all 0.2s',
                  opacity: canSwitch ? 1 : 0.6,
                }}
              >
                <ArrowLeftRight size={14} />
                {isConvenzione ? '🏥 Convenzione SIAT' : isConsulenza ? '🤝 Intermediazioni' : isOrganizzativa ? '📋 Procedure Organizzative' : '👤 Gestione Privata'}
                {canSwitch ? <ChevronDown size={13} style={{ marginLeft: 'auto' }} /> : <span style={{ fontSize: '0.65rem', opacity: 0.7 }}>🔒</span>}
              </button>
              {canSwitch && modalitaMenuOpen && (
                <>
                  <div onClick={() => setModalitaMenuOpen(false)} style={{ position: 'fixed', inset: 0, zIndex: 999 }} />
                  <div style={{ position: 'absolute', top: '100%', left: 0, right: 0, marginTop: '6px', background: '#ffffff', borderRadius: '10px', boxShadow: '0 8px 28px rgba(0,0,0,0.35)', overflow: 'hidden', zIndex: 1000 }}>
                    {([
                      ['privato', '👤', 'Gestione Privata'],
                      ['convenzione', '🏥', 'Convenzione SIAT'],
                      ['consulenza', '🤝', 'Intermediazioni'],
                      ['organizzativa', '📋', 'Procedure Organizzative'],
                    ] as const).map(([val, icona, nome]) => (
                      <button
                        key={val}
                        type="button"
                        onClick={() => {
                          setModalitaMenuOpen(false);
                          if (val === modalita) return;
                          if (window.confirm(`Vuoi passare a ${nome}?`)) {
                            setModalita(val);
                            navigate(HOME_PER_MODALITA[val] || '/dashboard');
                          }
                        }}
                        style={{
                          width: '100%',
                          display: 'flex',
                          alignItems: 'center',
                          gap: '10px',
                          padding: '11px 14px',
                          border: 'none',
                          borderBottom: '1px solid #f1f5f9',
                          background: modalita === val ? '#eef6f8' : '#ffffff',
                          color: modalita === val ? '#12566c' : '#334155',
                          fontWeight: modalita === val ? 700 : 600,
                          fontSize: '0.85rem',
                          cursor: 'pointer',
                          textAlign: 'left',
                        }}
                      >
                        <span>{icona}</span>
                        <span style={{ flex: 1 }}>{nome}</span>
                        {modalita === val && <span style={{ color: 'var(--brand-700)', fontWeight: 800 }}>✓</span>}
                      </button>
                    ))}
                  </div>
                </>
              )}
            </div>
          )}
        </div>
        <nav onClick={(e) => { if ((e.target as HTMLElement).closest('a')) setMenuOpen(false); }}>
          {/* ===== MENU PUBBLICO (non autenticati) ===== */}
          {!user && (
            <>
              <span className="nav-section-label">Accesso</span>
              <Link to="/" className={isActive('/') ? 'active' : ''}>
                <LayoutDashboard size={18} />
                Login
              </Link>

              <span className="nav-section-label">Pazienti & Caregiver</span>
              <Link to="/richiesta-assistenza" className={isActive('/richiesta-assistenza') ? 'active' : ''}>
                <Heart size={18} />
                Richiedi assistenza domiciliare
              </Link>
              <Link to="/richiesta-servizio" className={isActive('/richiesta-servizio') ? 'active' : ''}>
                <CalendarCheck size={18} />
                Prenota singolo servizio
              </Link>
              <Link to="/scheda-servizio" className={isActive('/scheda-servizio') ? 'active' : ''}>
                <FileText size={18} />
                Scheda Servizi Assistenza
              </Link>

              <span className="nav-section-label">Operatori</span>
              <Link to="/register" className={isActive('/register') ? 'active' : ''}>
                <UserPlus size={18} />
                Registrazione nuovo operatore
              </Link>
            </>
          )}

          {/* ===== MENU PAZIENTE/CAREGIVER REGISTRATO ===== */}
          {user && user.role === 'paziente_registrato' && (
            <>
              <Link to="/portale-paziente" className={isActive('/portale-paziente') ? 'active' : ''}>
                <Calendar size={18} />
                Prenota Servizio
              </Link>
              <Link to="/telemedicina-paziente" className={isActive('/telemedicina-paziente') ? 'active' : ''}>
                <Video size={18} />
                Telemedicina
              </Link>
              <Link to="/scheda-servizio" className={isActive('/scheda-servizio') ? 'active' : ''}>
                <FileText size={18} />
                Scheda Servizi
              </Link>
              <Link to="/profilo-personale" className={isActive('/profilo-personale') ? 'active' : ''}>
                <UserCircle size={18} />
                Il mio profilo
              </Link>
            </>
          )}

          {/* ===== MENU OPERATORI (infermieristico, oss, riabilitativo, medico) ===== */}
          {user && operatore && user.role !== 'paziente_registrato' && (
            <>
              <Link to="/portale-operatore" className={isActive('/portale-operatore') ? 'active' : ''}>
                <LayoutDashboard size={18} />
                Dashboard
              </Link>
              <Link to="/chat" className={isActive('/chat') ? 'active' : ''} style={{ display: 'flex', alignItems: 'center' }}>
                <MessageCircle size={18} />
                Chat coordinatore
                <ChatBadge />
              </Link>
              <Link to="/consegne" className={isActive('/consegne') || isActive('/oggi') ? 'active' : ''} style={{ display: 'flex', alignItems: 'center' }}>
                <ClipboardList size={18} />
                Consegne e attività
                <ConsegneBadge />
              </Link>
              <Link to="/piani-lavorativi" className={isActive('/piani-lavorativi') ? 'active' : ''}>
                <Calendar size={18} />
                Piani lavorativi
              </Link>
              <Link to="/protocolli-procedure" className={isActive('/protocolli-procedure') ? 'active' : ''}>
                <ClipboardList size={18} />
                Protocolli e Procedure
              </Link>
              <Link to="/esami-strumentali" className={isActive('/esami-strumentali') ? 'active' : ''}>
                <HeartPulse size={18} />
                Esami Strumentali
              </Link>
              <Link to="/richieste-presidi" className={isActive('/richieste-presidi') ? 'active' : ''}>
                <Briefcase size={18} />
                Richiesta Presidi/Farmaci
              </Link>
              <Link to="/verbali-equipe" className={isActive('/verbali-equipe') ? 'active' : ''}>
                <Users size={18} />
                Riunione Équipe
              </Link>
              <Link to="/telemedicina" className={isActive('/telemedicina') ? 'active' : ''}>
                <Video size={18} />
                Telemedicina
              </Link>
              <Link to="/profilo-personale" className={isActive('/profilo-personale') ? 'active' : ''}>
                <UserCircle size={18} />
                Il mio profilo
              </Link>
            </>
          )}

          {/* ===== MENU COMMERCIALISTA — accesso limitato ai soli documenti ===== */}
          {user && user.role === 'commercialista' && (
            <>
              <span className="nav-section-label">Documentazione</span>
              <Link to="/area-commercialista" className={isActive('/area-commercialista') ? 'active' : ''}>
                <FileDown size={18} />
                Documenti amministrativi
              </Link>
            </>
          )}

          {/* ===== MENU PRIVILEGIATI (admin, coordinator, direttore) — aree Privato/Convenzione ===== */}
          {user && isPrivilegiato(user.role) && !isConsulenza && !isOrganizzativa && (
            <>
              {/* Ricerca globale sempre visibile */}
              <Link to="/ricerca" className={isActive('/ricerca') ? 'active' : ''}>
                <Search size={18} />
                Ricerca globale
              </Link>
              {/* — Da fare — */}
              <details className="nav-section" open={secOpen('/oggi','/dashboard','/consegne','/bacheca')}>
              <summary className="nav-section-label">Da fare</summary>
              <Link to="/consegne" className={isActive('/consegne') || isActive('/oggi') ? 'active' : ''} style={{ display: 'flex', alignItems: 'center' }}>
                <ClipboardList size={18} />
                Consegne e attività
                <ConsegneBadge />
              </Link>
              <Link to="/bacheca" className={isActive('/bacheca') ? 'active' : ''}>
                <ClipboardList size={18} />
                Bacheca consegne
              </Link>
              <Link to="/dashboard" className={isActive('/dashboard') ? 'active' : ''}>
                <LayoutDashboard size={18} />
                Dashboard
              </Link>

              </details>
              {/* — Comunicazioni — archivi chat, email e riunioni in un posto solo */}
              <details className="nav-section" open={secOpen('/chat','/archivio-email','/verbali-equipe')}>
              <summary className="nav-section-label">Comunicazioni</summary>
              <Link to="/chat" className={isActive('/chat') ? 'active' : ''} style={{ display: 'flex', alignItems: 'center' }}>
                <MessageCircle size={18} />
                Chat operatore
                <ChatBadge />
              </Link>
              <Link to="/archivio-email" className={isActive('/archivio-email') ? 'active' : ''} style={{ display: 'flex', alignItems: 'center' }}>
                <Mail size={18} />
                Email gestione
                <EmailRicevuteBadge />
              </Link>
              <Link to="/verbali-equipe" className={isActive('/verbali-equipe') ? 'active' : ''}>
                <Users size={18} />
                Riunione Équipe
              </Link>

              </details>
              {/* — Pratiche — */}
              <details className="nav-section" open={secOpen('/patients','/pazienti-convenzione','/gestione-richieste','/telemedicina','/relazioni-firmate')}>
              <summary className="nav-section-label">Pratiche</summary>
              {!isConvenzione && (
                <Link to="/patients" className={isActive('/patients') ? 'active' : ''}>
                  <Users size={18} />
                  Pazienti
                </Link>
              )}
              {isConvenzione && (
                <Link to="/pazienti-convenzione" className={isActive('/pazienti-convenzione') ? 'active' : ''}>
                  <Building2 size={18} />
                  Pazienti Convenzione
                </Link>
              )}
              {user.role === 'admin' && (
                <Link to="/gestione-richieste" className={isActive('/gestione-richieste') ? 'active' : ''}>
                  <Calendar size={18} />
                  Gestione Richieste
                </Link>
              )}
              <Link to="/telemedicina" className={isActive('/telemedicina') ? 'active' : ''}>
                <Video size={18} />
                Telemedicina
              </Link>
              <Link to="/relazioni-firmate" className={isActive('/relazioni-firmate') ? 'active' : ''}>
                <FileText size={18} />
                Relazioni firmate
              </Link>

              </details>
              {/* — Agenda — */}
              <details className="nav-section" open={secOpen('/centro-prenotazioni','/assegnazione-pai','/piani-lavorativi')}>
              <summary className="nav-section-label">Agenda</summary>
              {!isConvenzione && (
                <Link to="/centro-prenotazioni" className={isActive('/centro-prenotazioni') ? 'active' : ''}>
                  <Calendar size={18} />
                  Centro Prenotazioni
                </Link>
              )}
              {isConvenzione && (
                <Link to="/centro-prenotazioni-convenzione" className={isActive('/centro-prenotazioni-convenzione') ? 'active' : ''}>
                  <Calendar size={18} />
                  Centro Prenotazioni
                </Link>
              )}
              <Link to="/assegnazione-pai" className={isActive('/assegnazione-pai') ? 'active' : ''}>
                <Map size={18} />
                {isConvenzione ? 'Assegnazione PAI' : 'Assegnazione Piano di Lavoro'}
              </Link>
              {user.role === 'coordinator' && (
                <Link to="/piani-lavorativi" className={isActive('/piani-lavorativi') ? 'active' : ''}>
                  <Calendar size={18} />
                  Piani lavorativi
                </Link>
              )}
              {['admin', 'coordinator', 'direttore'].includes(user.role) && (
                <Link to="/planning-lavoro" className={isActive('/planning-lavoro') ? 'active' : ''}>
                  <ClipboardList size={18} />
                  Planning di lavoro
                </Link>
              )}

              </details>
              {/* — Professionisti — */}
              <details className="nav-section" open={secOpen('/staff','/trova-operatori','/portale-operatore')}>
              <summary className="nav-section-label">Professionisti</summary>
              <Link to="/staff" className={isActive('/staff') ? 'active' : ''}>
                <UserPlus size={18} />
                Personale
              </Link>
              <Link to="/trova-operatori" className={isActive('/trova-operatori') ? 'active' : ''}>
                <Map size={18} />
                Trova operatori
              </Link>
              {user.role === 'coordinator' && (
                <Link to="/portale-operatore" className={isActive('/portale-operatore') ? 'active' : ''}>
                  <LayoutDashboard size={18} />
                  Portale Operatore
                </Link>
              )}

              </details>
              {/* — Amministrazione — unico ingresso; gli strumenti
                  (fatturazione, compensi, ritenute, archivi, tariffario)
                  sono nelle sezioni dell'hub */}
              <details className="nav-section" open={secOpen('/amministrazione','/compenso-incarichi','/gestione-fatturazione','/gestione-ritenute','/archivio-fatture','/archivio-preventivi','/preventivo-veloce','/tariffario')}>
              <summary className="nav-section-label">Amministrazione</summary>
              <Link to="/amministrazione" className={isActive('/amministrazione') ? 'active' : ''}>
                <Calculator size={18} />
                Amministrazione unica
              </Link>
              <Link to="/preventivo-veloce" className={isActive('/preventivo-veloce') ? 'active' : ''}>
                <FileText size={18} />
                Preventivo veloce
              </Link>
              <Link to="/tariffario" className={isActive('/tariffario') ? 'active' : ''}>
                <Calculator size={18} />
                Tariffario
              </Link>
              </details>

              {/* — Strumenti (solo admin) — */}
              {user.role === 'admin' && (
                <>
                  <details className="nav-section" open={secOpen('/siti-web','/gestione-utenti','/gestione-consensi-gdpr','/esportazione-siat')}>
                  <summary className="nav-section-label">Strumenti</summary>
                  <Link to="/gestione-utenti" className={isActive('/gestione-utenti') ? 'active' : ''}>
                    <ShieldCheck size={18} />
                    Gestione Utenti
                  </Link>
                  <Link to="/siti-web" className={isActive('/siti-web') ? 'active' : ''}>
                    <Globe size={18} />
                    Siti web e Shop
                  </Link>
                  <Link to="/gestione-consensi-gdpr" className={isActive('/gestione-consensi-gdpr') ? 'active' : ''}>
                    <Shield size={18} />
                    Consensi GDPR
                  </Link>
                  {isConvenzione && (
                    <Link to="/esportazione-siat" className={isActive('/esportazione-siat') ? 'active' : ''}>
                      <FileText size={18} />
                      Esportazione SIAT
                    </Link>
                  )}
                  </details>
                </>
              )}
            </>
          )}

          {/* ===== SCHERMATA PROCEDURE ORGANIZZATIVE (admin, coordinator, direttore) ===== */}
          {user && isPrivilegiato(user.role) && isOrganizzativa && (
            <>
              <details className="nav-section" open={secOpen('/oggi','/consegne')}>
              <summary className="nav-section-label">Da fare</summary>
              <Link to="/consegne" className={isActive('/consegne') || isActive('/oggi') ? 'active' : ''} style={{ display: 'flex', alignItems: 'center' }}>
                <ClipboardList size={18} />
                Consegne e attività
                <ConsegneBadge />
              </Link>

              </details>
              <details className="nav-section" open={secOpen('/amministrazione')}>
              <summary className="nav-section-label">Amministrazione</summary>
              <Link to="/amministrazione" className={isActive('/amministrazione') ? 'active' : ''}>
                <Calculator size={18} />
                Amministrazione unica
              </Link>

              </details>
              <details className="nav-section" open={secOpen('/protocolli-procedure','/procedure','/protocolli','/modulistica','/checklist','/scheda-controllo','/storico-cliniche','/archivio-cartelle','/strumenti','/report-consegne','/gestione-contratti')}>
              <summary className="nav-section-label">Strumenti</summary>
              <Link to="/protocolli-procedure" className={isActive('/protocolli-procedure') ? 'active' : ''}>
                <ClipboardList size={18} />
                Protocolli e Procedure
              </Link>
              <Link
                to="/checklist-hub"
                className={location.pathname.startsWith('/checklist') || location.pathname.startsWith('/scheda-controllo') ? 'active' : ''}
              >
                <CheckSquare size={18} />
                Check List
              </Link>
              <Link to="/storico-cliniche" className={isActive('/storico-cliniche') ? 'active' : ''}>
                <BookOpen size={18} />
                Storico cartelle
              </Link>
              <Link to="/archivio-cartelle" className={isActive('/archivio-cartelle') ? 'active' : ''}>
                <Archive size={18} />
                Archivio cartelle
              </Link>
              <Link to="/strumenti" className={isActive('/strumenti') ? 'active' : ''}>
                <Stethoscope size={18} />
                Strumenti e presidi
              </Link>
              <Link to="/report-consegne" className={isActive('/report-consegne') ? 'active' : ''}>
                <Package size={18} />
                Richieste e Consegne
              </Link>
              <Link to="/gestione-contratti" className={isActive('/gestione-contratti') ? 'active' : ''}>
                <FileText size={18} />
                Contratti operatori
              </Link>
              </details>
            </>
          )}

          {/* ===== MENU INTERMEDIAZIONI (admin, coordinator, direttore) ===== */}
          {user && isPrivilegiato(user.role) && isConsulenza && (
            <>
              {/* Ricerca globale sempre visibile */}
              <Link to="/ricerca" className={isActive('/ricerca') ? 'active' : ''}>
                <Search size={18} />
                Ricerca globale
              </Link>
              <details className="nav-section" open={secOpen('/oggi','/consegne')}>
              <summary className="nav-section-label">Da fare</summary>
              <Link to="/consegne" className={isActive('/consegne') || isActive('/oggi') ? 'active' : ''} style={{ display: 'flex', alignItems: 'center' }}>
                <ClipboardList size={18} />
                Consegne e attività
                <ConsegneBadge />
              </Link>

              </details>
              {/* — Comunicazioni — */}
              <details className="nav-section" open={secOpen('/chat','/archivio-email')}>
              <summary className="nav-section-label">Comunicazioni</summary>
              <Link to="/chat" className={isActive('/chat') ? 'active' : ''} style={{ display: 'flex', alignItems: 'center' }}>
                <MessageCircle size={18} />
                Chat operatore
                <ChatBadge />
              </Link>
              <Link to="/archivio-email" className={isActive('/archivio-email') ? 'active' : ''} style={{ display: 'flex', alignItems: 'center' }}>
                <Mail size={18} />
                Email gestione
                <EmailRicevuteBadge />
              </Link>

              </details>
              <details className="nav-section" open={secOpen('/badanti-intermediazione','/patients','/gestione-richieste','/archivi-intermediazione')}>
              <summary className="nav-section-label">Pratiche</summary>
              <Link to="/badanti-intermediazione" className={isActive('/badanti-intermediazione') ? 'active' : ''}>
                <Users size={18} />
                Calcolatore CCNL
              </Link>
              <Link to="/patients" className={isActive('/patients') ? 'active' : ''}>
                <UserCircle size={18} />
                Pazienti intermediazioni
              </Link>
              {user.role === 'admin' && (
                <Link to="/gestione-richieste" className={isActive('/gestione-richieste') ? 'active' : ''}>
                  <Calendar size={18} />
                  Gestione Richieste
                </Link>
              )}
              <Link to="/archivi-intermediazione" className={isActive('/archivi-intermediazione') ? 'active' : ''}>
                <Archive size={18} />
                Archivi intermediazione
              </Link>

              </details>
              <details className="nav-section" open={secOpen('/trova-operatori','/staff','/gestione-contratti','/riunioni-colloquio','/assegnazione-pai')}>
              <summary className="nav-section-label">Professionisti</summary>
              <Link to="/trova-operatori?area=intermediazione" className={isActive('/trova-operatori') ? 'active' : ''}>
                <Search size={18} />
                Trova candidati in zona
              </Link>
              <Link to="/staff" className={isActive('/staff') ? 'active' : ''}>
                <UserPlus size={18} />
                Personale (colf/badanti)
              </Link>
              <Link to="/gestione-contratti" className={isActive('/gestione-contratti') ? 'active' : ''}>
                <FileText size={18} />
                Contratti operatori
              </Link>
              <Link to="/riunioni-colloquio" className={isActive('/riunioni-colloquio') ? 'active' : ''}>
                <Video size={18} />
                Riunioni Colloquio
              </Link>
              <Link to="/assegnazione-pai" className={isActive('/assegnazione-pai') ? 'active' : ''}>
                <Map size={18} />
                Assegnazione su mappa
              </Link>

              </details>
              {/* Amministrazione — unico ingresso; fatturazione e archivi
                  sono nelle sezioni dell'hub */}
              <details className="nav-section" open={secOpen('/amministrazione','/gestione-fatturazione','/archivio-fatture','/archivio-preventivi')}>
              <summary className="nav-section-label">Amministrazione</summary>
              <Link to="/amministrazione" className={isActive('/amministrazione') ? 'active' : ''}>
                <Calculator size={18} />
                Amministrazione unica
              </Link>
              </details>

              {/* — Impostazioni (solo admin) — */}
              {user.role === 'admin' && (
                <>
                  <details className="nav-section" open={secOpen('/siti-web','/gestione-utenti')}>
                  <summary className="nav-section-label">Strumenti</summary>
                  <Link to="/gestione-utenti" className={isActive('/gestione-utenti') ? 'active' : ''}>
                    <ShieldCheck size={18} />
                    Gestione Utenti
                  </Link>
                  <Link to="/siti-web" className={isActive('/siti-web') ? 'active' : ''}>
                    <Globe size={18} />
                    Siti web e Shop
                  </Link>
                  </details>
                </>
              )}
            </>
          )}
        </nav>
        {user && (
          <div className="user-area">
            <p>
              <User size={16} />
              {user.name}
            </p>
            <button type="button" onClick={logout} className="logout-button">
              <LogOut size={16} />
              Logout
            </button>
            <span className="user-area-caption">Abbraccio · Gestione</span>
          </div>
        )}
      </aside>
      )}
      <main className={isLanding ? 'content content--bare' : 'content'}>
        {/* Topbar desktop: ricerca globale + contesto area (stile demo) */}
        {!isLanding && !isFirma && user && isPrivilegiato(user.role) && (
          <div className="app-topbar">
            <form
              className="app-topbar-search"
              onSubmit={e => {
                e.preventDefault();
                const q = (e.currentTarget.elements.namedItem('topq') as HTMLInputElement)?.value.trim();
                if (q) navigate(`/ricerca?q=${encodeURIComponent(q)}`);
              }}
            >
              <Search size={17} />
              <input name="topq" type="search" placeholder="Cerca persone, pratiche, documenti…" aria-label="Ricerca globale" />
            </form>
            <div className="app-topbar-right">
              <span className="app-topbar-area">
                {isConvenzione ? 'Convenzione SIAT' : isConsulenza ? 'Intermediazioni' : isOrganizzativa ? 'Procedure' : 'Gestione Privata'}
              </span>
              <span>{user.name}</span>
            </div>
          </div>
        )}
        {/* Breadcrumb Navigation */}
        {!isLanding && <Breadcrumb />}
        
        <Suspense fallback={<LoadingScreen />}>
        <Routes>
          <Route path="/" element={<Login />} />
          <Route path="/register" element={<Register />} />
          <Route path="/richiesta-servizio" element={<RichiestaServizio />} />
          <Route path="/richiesta-assistenza" element={<RichiestaAssistenza />} />
          <Route path="/scrivi-consegna" element={<ConsegnaEsterna />} />
          <Route path="/iscriviti-intermediazione" element={<IscrizioneIntermediazione />} />
          <Route path="/completa-candidatura/:token" element={<CompletaCandidatura />} />
          <Route path="/accessi-diretti/:token" element={<AccessiDiretti />} />
          <Route path="/colloquio" element={<ColloquioPubblico />} />
          <Route path="/area-famiglia" element={<AreaFamiglia />} />
          <Route path="/badante" element={<LandingBadante />} />
          <Route path="/preventivo" element={<LandingPreventivo />} />
          <Route path="/forgot-password" element={<ForgotPassword />} />
          <Route path="/reset-password" element={<ResetPassword />} />
          <Route path="/firma-contratto" element={<FirmaContratto />} />
          <Route path="/firma-contratto-paziente" element={<FirmaContrattoPaziente />} />
          <Route path="/firma-mandato-rx-team" element={<FirmaMandatoRxTeam />} />
          <Route path="/firma-verbale" element={<FirmaVerbaleEsterno />} />
          <Route path="/firma-documento" element={<FirmaDocumento />} />
          <Route path="/firma-ritenuta" element={<FirmaRitenuta />} />
          <Route path="/firma-consenso" element={<FirmaConsenso />} />
          <Route path="/firma-presenze" element={<FirmaPresenze />} />

          {/* Route privilegiati */}
          <Route path="/dashboard" element={<ProtectedRoute><Dashboard /></ProtectedRoute>} />
          <Route path="/oggi" element={<Navigate to="/consegne" replace />} />
          <Route path="/gestione" element={<Navigate to="/consegne" replace />} />
          <Route path="/amministrazione" element={<ProtectedRoute><Amministrazione /></ProtectedRoute>} />
          <Route path="/area-commercialista" element={<ProtectedRoute><AreaCommercialista /></ProtectedRoute>} />
          <Route path="/trova-operatori" element={<ProtectedRoute><TrovaOperatori /></ProtectedRoute>} />
          <Route path="/ricerca" element={<ProtectedRoute><RicercaGlobale /></ProtectedRoute>} />
          <Route path="/patients" element={<ProtectedRoute><Patients /></ProtectedRoute>} />
          <Route path="/staff" element={<ProtectedRoute><Staff /></ProtectedRoute>} />
          <Route path="/workplan" element={<ProtectedRoute><WorkPlan /></ProtectedRoute>} />
          <Route path="/planning-lavoro" element={<ProtectedRoute><PlanningLavoro /></ProtectedRoute>} />
          <Route path="/accesso/:workPlanId" element={<ProtectedRoute><WorkPlanAccessPage /></ProtectedRoute>} />
          <Route path="/workplan-access/:workPlanId" element={<ProtectedRoute><WorkPlanAccessPage /></ProtectedRoute>} />
          <Route path="/strumenti" element={<ProtectedRoute><Strumenti /></ProtectedRoute>} />
          <Route path="/storico-cliniche" element={<ProtectedRoute><StoricoCliniche /></ProtectedRoute>} />
          <Route path="/archivio-cartelle" element={<ProtectedRoute><ArchivioCartelle /></ProtectedRoute>} />
          <Route path="/relazioni-firmate" element={<ProtectedRoute><SignedReportsPage /></ProtectedRoute>} />
          {/* Hub Check List (unico punto di accesso dalla sidebar) */}
          <Route path="/checklist-hub" element={<ProtectedRoute><CheckListHub /></ProtectedRoute>} />
          {/* Redirect vecchie URL → hub (compatibilità link esistenti) */}
          <Route path="/checklist" element={<Navigate to="/checklist-hub" replace />} />
          <Route path="/scheda-controllo-defibrillatore" element={<Navigate to="/checklist-hub" replace />} />
          <Route path="/checklist-glucometro" element={<Navigate to="/checklist-hub" replace />} />
          <Route path="/gestione-utenti" element={<ProtectedRoute><GestioneUtenti /></ProtectedRoute>} />
          <Route path="/gestione-richieste" element={<ProtectedRoute><GestioneRichieste /></ProtectedRoute>} />
          <Route path="/centro-prenotazioni-privato" element={<ProtectedRoute><CentroPrenotazioni /></ProtectedRoute>} />
          <Route path="/portale-paziente" element={<ProtectedRoute><PortalePaziente /></ProtectedRoute>} />
          <Route path="/telemedicina-paziente" element={<ProtectedRoute><TelemedicinaPaziente /></ProtectedRoute>} />
          <Route path="/scheda-servizio" element={<SchedaServizio />} />

          {/* Route condivise (tutti gli utenti autenticati) */}
          <Route path="/consegne" element={<ProtectedRoute><ConsegneHub /></ProtectedRoute>} />
          {/* Alias Fase 1 — gruppi demo: vecchi URL restano validi, questi sono solo scorciatoie */}
          <Route path="/da-fare" element={<Navigate to="/consegne" replace />} />
          <Route path="/pratiche" element={<Navigate to="/patients" replace />} />
          <Route path="/professionisti" element={<Navigate to="/staff" replace />} />
          <Route path="/documenti" element={<Navigate to="/gestione-fatturazione" replace />} />
          <Route path="/bacheca" element={<ProtectedRoute><ConsegneAmministrative /></ProtectedRoute>} />
          <Route path="/archivio-email" element={<ProtectedRoute><ArchivioEmail /></ProtectedRoute>} />
          <Route path="/siti-web" element={<ProtectedRoute><SitiWeb /></ProtectedRoute>} />
          <Route path="/protocolli-procedure" element={<ProtectedRoute><ProtocolliProcedure /></ProtectedRoute>} />
          {/* Redirect vecchie URL protocolli/procedure → pagina unificata */}
          <Route path="/protocolli" element={<Navigate to="/protocolli-procedure" replace />} />
          <Route path="/procedure" element={<Navigate to="/protocolli-procedure" replace />} />

          {/* Esami Strumentali */}
          <Route path="/esami-strumentali" element={<ProtectedRoute><EsamiStrumentali /></ProtectedRoute>} />
          {/* Pianificazione Prelievi (vecchia pagina, mantenuta per compatibilità) */}
          <Route path="/pianificazione-prelievi" element={<ProtectedRoute><PianificazionePrelievi /></ProtectedRoute>} />
          {/* Centro Prenotazioni unificato (privato) — admin/coordinator */}
          <Route path="/centro-prenotazioni" element={<ProtectedRoute><CentroPrenotazioni /></ProtectedRoute>} />
          {/* Centro Prenotazioni convenzione SIAT */}
          <Route path="/centro-prenotazioni-convenzione" element={<ProtectedRoute><CentroPrenotazioniConvenzione /></ProtectedRoute>} />
          {/* Centro Prenotazioni Prelievi — mantenuto per compatibilità */}
          <Route path="/centro-prelievi" element={<ProtectedRoute><CentroPrelievi /></ProtectedRoute>} />
          {/* Assegnazione PAI */}
          <Route path="/assegnazione-pai" element={<ProtectedRoute><AssegnazionePAI /></ProtectedRoute>} />

          {/* Richieste Presidi/Farmaci */}
          <Route path="/richieste-presidi" element={<ProtectedRoute><RichiestePresidiPage /></ProtectedRoute>} />
          {/* Gestione richieste ora integrata come scheda dentro /strumenti */}
          <Route path="/gestione-richieste-presidi" element={<Navigate to="/strumenti" replace />} />

          {/* Route operatori */}
          <Route path="/portale-operatore" element={<ProtectedRoute><PortaleOperatore mode="dashboard" /></ProtectedRoute>} />
          <Route path="/piani-lavorativi" element={<ProtectedRoute><PortaleOperatore mode="piani" /></ProtectedRoute>} />
          <Route path="/chat" element={<ProtectedRoute><ChatPage /></ProtectedRoute>} />
          <Route path="/verbali-equipe" element={<ProtectedRoute><VerbaliEquipe /></ProtectedRoute>} />
          <Route path="/verbali-equipe/:id" element={<ProtectedRoute><VerbaliEquipe /></ProtectedRoute>} />
          <Route path="/telemedicina" element={<ProtectedRoute><Telemedicina /></ProtectedRoute>} />
          <Route path="/telemedicina/sala" element={<ProtectedRoute><TelemedicinaSala /></ProtectedRoute>} />
          <Route path="/profilo-personale" element={<ProtectedRoute><ProfiloPersonale /></ProtectedRoute>} />
          <Route path="/compenso-incarichi" element={<ProtectedRoute><CompensoIncarichi /></ProtectedRoute>} />
          <Route path="/report-consegne" element={<ProtectedRoute><ReportConsegne /></ProtectedRoute>} />
          <Route path="/gestione-fatturazione" element={<ProtectedRoute><GestioneFatturazione /></ProtectedRoute>} />
          <Route path="/gestione-ritenute" element={<ProtectedRoute><GestioneRitenute /></ProtectedRoute>} />
          <Route path="/archivio-fatture" element={<ProtectedRoute><ArchivioFatture /></ProtectedRoute>} />
          <Route path="/archivio-preventivi" element={<ProtectedRoute><ArchivioPreventivi /></ProtectedRoute>} />
          <Route path="/preventivo-veloce" element={<ProtectedRoute><PreventivoVeloce /></ProtectedRoute>} />
          <Route path="/badanti-intermediazione" element={<ProtectedRoute><BadantiIntermediazione /></ProtectedRoute>} />
          <Route path="/archivi-intermediazione" element={<ProtectedRoute><ArchiviIntermediazione /></ProtectedRoute>} />
          <Route path="/riunioni-colloquio" element={<ProtectedRoute><RiunioniColloquio /></ProtectedRoute>} />
          <Route path="/riunioni-colloquio/:id" element={<ProtectedRoute><RiunioniColloquio /></ProtectedRoute>} />
          <Route path="/tariffario" element={<ProtectedRoute><Tariffario /></ProtectedRoute>} />
          <Route path="/gestione-contratti" element={<ProtectedRoute><GestioneContratti /></ProtectedRoute>} />
          {/* GDPR Compliance - Gestione Consensi */}
          <Route path="/gestione-consensi-gdpr" element={<ProtectedRoute><GestioneConsensiGDPR /></ProtectedRoute>} />
          {/* Esportazione SIAT */}
          <Route path="/esportazione-siat" element={<ProtectedRoute><EsportazioneSIAT /></ProtectedRoute>} />
          {/* Pazienti in Convenzione SIAT Lazio */}
          <Route path="/pazienti-convenzione" element={<ProtectedRoute><PazientiConvenzione /></ProtectedRoute>} />
          {/* Registrazione accesso con firma touch (ottimizzata tablet/mobile) */}
          <Route path="/registrazione-accesso/:workPlanId" element={<ProtectedRoute><RegistrazioneAccesso /></ProtectedRoute>} />
        </Routes>
        </Suspense>
      </main>
      <ToastContainer toasts={toasts} onRemove={removeToast} position="top-right" />
      {user && !isLanding && <AbbraccinoInterno />}
      {user && !isLanding && <PromemoriaConsegne />}
    </div>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <ModalitaProvider>
        <AppShell />
      </ModalitaProvider>
    </AuthProvider>
  );
}
