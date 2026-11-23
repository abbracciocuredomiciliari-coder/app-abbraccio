import { Router, Response } from 'express';
import { authenticateToken } from '../middleware/auth';
import { authorizeRole } from '../middleware/roles';
import { calcolaCodiceFiscale, cercaLuoghi } from '../utils/codiceFiscale';

const router = Router();
const RUOLI = ['admin', 'coordinator', 'direttore', 'operatore'];

// GET /api/utilita/comuni?q= — autocomplete comuni italiani (nome + sigla provincia)
router.get('/comuni', authenticateToken, authorizeRole(...RUOLI), (req, res: Response) => {
  return res.json(cercaLuoghi(String(req.query.q || ''), 'comuni'));
});

// GET /api/utilita/stati?q= — autocomplete stati esteri di nascita (codici Z)
router.get('/stati', authenticateToken, authorizeRole(...RUOLI), (req, res: Response) => {
  return res.json(cercaLuoghi(String(req.query.q || ''), 'stati'));
});

// POST /api/utilita/codice-fiscale — calcola il CF dai dati anagrafici
router.post('/codice-fiscale', authenticateToken, authorizeRole(...RUOLI), (req, res: Response) => {
  const { nome, cognome, nascita, sesso, comune, provincia, statoEstero } = req.body || {};
  const r = calcolaCodiceFiscale({ nome, cognome, nascita, sesso, comune, provincia, statoEstero });
  if (r.error) return res.status(400).json({ message: r.error });
  return res.json({ codiceFiscale: r.codice });
});

export default router;
