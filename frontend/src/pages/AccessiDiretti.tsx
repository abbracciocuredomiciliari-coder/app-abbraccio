import { useEffect, useMemo, useRef } from 'react';
import { useParams, Link } from 'react-router-dom';
import WorkPlanAccessPage from './WorkPlanAccessPage';
import { Shield } from 'lucide-react';

function decodeJwt(token: string): any {
  try {
    const parts = token.split('.');
    if (parts.length !== 3) return null;
    return JSON.parse(atob(parts[1].replace(/-/g, '+').replace(/_/g, '/')));
  } catch {
    return null;
  }
}

/**
 * Accesso diretto operatore tramite link dedicato (/accessi-diretti/<jwt>).
 * Il JWT e' scoped a UN piano di lavoro: viene iniettato in localStorage cosi'
 * l'interceptor axios lo manda come Bearer, poi ripristinato all'uscita.
 * Il backend verifica scope (accessoLink === piano) e revoca (linkJti).
 */
export default function AccessiDiretti() {
  const { token } = useParams<{ token: string }>();
  const payload = useMemo(() => (token ? decodeJwt(token) : null), [token]);
  const valido = !!(token && payload?.accessoLink);
  const savedRef = useRef<{ t: string | null; u: string | null } | null>(null);

  // Il body del componente gira PRIMA degli useEffect dei figli: il token e'
  // gia' in localStorage quando WorkPlanAccessPage chiama le API.
  if (valido && !savedRef.current) {
    savedRef.current = {
      t: localStorage.getItem('authToken'),
      u: localStorage.getItem('authUser'),
    };
    localStorage.setItem('authToken', token!);
    localStorage.setItem('authUser', JSON.stringify({
      id: payload.userId || 'link',
      name: payload.name || 'Operatore',
      email: payload.email || '',
      role: payload.role || 'operatore',
    }));
  }

  useEffect(() => {
    return () => {
      const s = savedRef.current;
      if (!s) return;
      if (s.t) localStorage.setItem('authToken', s.t); else localStorage.removeItem('authToken');
      if (s.u) localStorage.setItem('authUser', s.u); else localStorage.removeItem('authUser');
    };
  }, []);

  if (!valido) {
    return (
      <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#f3f4f6', padding: 16 }}>
        <div style={{ background: '#fff', borderRadius: 16, padding: '40px 28px', maxWidth: 440, textAlign: 'center', boxShadow: '0 4px 24px rgba(0,0,0,0.08)' }}>
          <Shield size={48} color="#ef4444" style={{ marginBottom: 16 }} />
          <h1 style={{ fontSize: 20, margin: '0 0 8px', color: '#111827' }}>Link non valido</h1>
          <p style={{ color: '#6b7280', fontSize: 14, margin: '0 0 20px' }}>
            Questo link non è valido o è malformato. Richiedi un nuovo link di accesso alla segreteria.
          </p>
          <Link to="/" style={{ color: '#2563eb', fontSize: 14 }}>Vai alla pagina di accesso</Link>
        </div>
      </div>
    );
  }

  return (
    <div style={{ minHeight: '100vh', background: '#f3f4f6' }}>
      <div style={{
        background: 'linear-gradient(135deg, #1e40af, #2563eb)', color: '#fff',
        padding: '10px 16px', display: 'flex', alignItems: 'center', gap: 10,
        fontSize: 13, position: 'sticky', top: 0, zIndex: 20,
      }}>
        <img src="/logo.png" alt="Abbraccio" style={{ height: 26, borderRadius: 4, background: '#fff', padding: 2 }} />
        <span>
          <strong>Accesso diretto operatore</strong>
          {payload.name ? ` — ${payload.name}` : ''} · registrazione accessi e diario clinico sul piano assegnato
        </span>
      </div>
      <WorkPlanAccessPage workPlanId={payload.accessoLink} />
    </div>
  );
}
