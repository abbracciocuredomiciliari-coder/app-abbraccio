import { Router, Request, Response, NextFunction } from 'express';
import { requestProof, redeem, viewFoglio, resumeSessione, submitFirma, pdfFirmato, ErroreFirma } from '../utils/foglioFirma';

// ═══════════════════════════════════════════════════════════════════════════
// API PUBBLICA FOGLIO FIRMA — senza login. Token nel frammento URL (mai in
// path/query), OTP sul recapito del professionista, sessione httpOnly breve
// con CSRF. Rate limit per IP; Origin verificato sulle mutazioni.
// ═══════════════════════════════════════════════════════════════════════════

const router = Router();
const COOKIE_NAME = 'abbraccio_firma';
const PUBLIC_ORIGIN = process.env.FRONTEND_URL || 'https://app.abbracciocuredomiciliari.it';

// Rate limit in memoria: max 30 richieste/min per IP su questo gruppo
const buckets = new Map<string, { n: number; reset: number }>();
const limitPublic = (req: Request, res: Response, next: NextFunction) => {
  const ip = req.ip || 'na';
  const now = Date.now();
  const b = buckets.get(ip);
  if (!b || b.reset <= now) { buckets.set(ip, { n: 1, reset: now + 60000 }); return next(); }
  if (++b.n > 30) return res.status(429).json({ error: 'troppe_richieste' });
  next();
};

// Le mutazioni browser devono arrivare dalla nostra pagina (Origin esatto)
const verifyOrigin = (req: Request, res: Response, next: NextFunction) => {
  const origin = req.get('Origin');
  if (origin && origin !== PUBLIC_ORIGIN) return res.status(403).json({ error: 'origine_non_consentita' });
  if (!origin && req.get('Sec-Fetch-Site') === 'cross-site') return res.status(403).json({ error: 'origine_non_consentita' });
  next();
};

const noStore = (_req: Request, res: Response, next: NextFunction) => {
  res.set({ 'Cache-Control': 'no-store, private', 'Referrer-Policy': 'no-referrer', 'X-Content-Type-Options': 'nosniff' });
  next();
};

const wrap = (fn: (req: Request, res: Response) => Promise<any>) => async (req: Request, res: Response, next: NextFunction) => {
  try { await fn(req, res); } catch (e: any) {
    if (e instanceof ErroreFirma) return res.status(e.status || 400).json({ error: e.code });
    next(e);
  }
};

const readSigningCookie = (req: Request): string | undefined => {
  const header = req.get('Cookie') || '';
  const m = new RegExp(`(?:^|;\\s*)${COOKIE_NAME}=([^;\\s]+)`).exec(header);
  return m ? decodeURIComponent(m[1]) : undefined;
};

router.use(noStore, limitPublic);

// POST /codice { token } — invia OTP all'email associata al grant
router.post('/codice', verifyOrigin, wrap(async (req, res) => {
  res.json(await requestProof(req.body?.token));
}));

// POST /scambia { token, proof } — verifica OTP, crea sessione httpOnly
router.post('/scambia', verifyOrigin, wrap(async (req, res) => {
  const s = await redeem(req.body?.token, req.body?.proof);
  res.set('Set-Cookie', `${COOKIE_NAME}=${encodeURIComponent(s.sessionSecret)}; HttpOnly; Secure; SameSite=Strict; Path=/api/firma-pubblica; Max-Age=${Math.max(1, Math.floor((s.expiresAt.getTime() - Date.now()) / 1000))}`);
  res.json({ csrf: s.csrf, expiresAt: s.expiresAt });
}));

// GET /foglio — foglio da mostrare (sessione valida)
router.get('/foglio', wrap(async (req, res) => {
  res.json(await viewFoglio(readSigningCookie(req)));
}));

// POST /riprendi — ripristina sessione dopo refresh e ruota CSRF
router.post('/riprendi', verifyOrigin, wrap(async (req, res) => {
  res.json(await resumeSessione(readSigningCookie(req)));
}));

// POST /firma — firma definitiva (CSRF richiesto, idempotente)
router.post('/firma', verifyOrigin, wrap(async (req, res) => {
  res.json(await submitFirma(readSigningCookie(req), req.get('X-Signing-CSRF'), req.body, req.ip));
}));

// GET /pdf — scarica il PDF firmato (fino a scadenza sessione)
router.get('/pdf', wrap(async (req, res) => {
  const bytes = await pdfFirmato(readSigningCookie(req));
  res.set({ 'Content-Type': 'application/pdf', 'Content-Disposition': 'attachment; filename="foglio-firmato.pdf"' });
  res.send(bytes);
}));

export default router;
