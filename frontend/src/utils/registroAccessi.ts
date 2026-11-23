// ══════════════════════════════════════════════════════════════════════════
// Registro accessi / foglio firme — HTML stampabile condiviso tra
// Piano di lavoro (WorkPlan) e Centro Prenotazioni.
// I dati arrivano da GET /api/workplan/:id/accessi/export.
// ══════════════════════════════════════════════════════════════════════════

function cellaFirme(acc: any): string {
  const parti: string[] = [];
  if (acc.firmaOperatore) {
    parti.push(`<img src="${acc.firmaOperatore}" style="height:34px;display:block;margin-bottom:2px" alt=""/><span style="font-size:9px;color:#555">operatore</span>`);
  }
  if (acc.firmaPaziente) {
    parti.push(`<img src="${acc.firmaPaziente}" style="height:34px;display:block;margin-bottom:2px" alt=""/><span style="font-size:9px;color:#555">${acc.nomeFirmatarioPaziente || 'paziente'}${acc.ruoloFirmatario ? ` (${acc.ruoloFirmatario})` : ''}</span>`);
  }
  return parti.length ? parti.join('<div style="height:6px"></div>') : '—';
}

/** Genera il documento HTML del registro accessi con firme, pronto per
 *  visualizzazione/stampa/PDF in una nuova finestra. */
export function htmlRegistroAccessi(exportData: any): string {
  if (!exportData) return '';
  const righe = (exportData.accessi || []).map((acc: any) => `<tr>
    <td>${acc.data}</td><td>${acc.oraEntrata}</td><td>${acc.oraUscita || '—'}</td>
    <td>${acc.durataOre}</td><td>${acc.note || '—'}</td><td>${acc.compenso || '—'}</td>
    <td>${cellaFirme(acc)}</td>
  </tr>`).join('');
  return `<html><head><title>Registro Accessi</title>
  <style>
    body{font-family:Arial,sans-serif;font-size:12px;color:#222;margin:20px}
    h1{font-size:18px;color:var(--brand-700);margin-bottom:4px}
    h2{font-size:14px;color:#444;margin:0 0 16px}
    table{width:100%;border-collapse:collapse;margin-top:16px}
    th{background:var(--brand-700);color:#fff;padding:8px;text-align:left;font-size:11px}
    td{padding:7px 8px;border-bottom:1px solid #e2e8f0;font-size:11px;vertical-align:top}
    tr:nth-child(even) td{background:#f8fafc}
    .riepilogo{margin-top:20px;background:#f1f5f9;padding:12px;border-radius:6px}
    .riepilogo p{margin:4px 0}
    @media print{body{margin:0}}
  </style></head><body>
  <h1>Registro Accessi e Foglio Firme — ${exportData.piano.paziente}</h1>
  <h2>Operatore: ${exportData.piano.operatore} (${exportData.piano.ruoloOperatore})</h2>
  <p><strong>Attività:</strong> ${exportData.piano.task}</p>
  <p><strong>Periodo:</strong> ${exportData.periodo.da} — ${exportData.periodo.a}</p>
  <table>
    <thead><tr>
      <th>Data</th><th>Entrata</th><th>Uscita</th><th>Durata</th><th>Note / lavori eseguiti</th><th>Compenso</th><th>Firme</th>
    </tr></thead>
    <tbody>${righe}</tbody>
  </table>
  <div class="riepilogo">
    <p><strong>Totale accessi:</strong> ${exportData.riepilogo.totaleAccessi}</p>
    <p><strong>Ore totali:</strong> ${exportData.riepilogo.oreTotali}</p>
    <p><strong>Compenso totale:</strong> ${exportData.riepilogo.compensoTotale || '—'}</p>
  </div>
  </body></html>`;
}

/** Apre il documento in una nuova scheda (da li' si stampa o salva in PDF). */
export function apriRegistroAccessi(exportData: any, stampa = false): void {
  const html = htmlRegistroAccessi(exportData);
  if (!html) return;
  const win = window.open('', '_blank');
  if (!win) return;
  win.document.write(html);
  win.document.close();
  win.focus();
  if (stampa) setTimeout(() => win.print(), 500);
}
