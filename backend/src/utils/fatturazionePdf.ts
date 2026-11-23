import PDFDocument from 'pdfkit';
import { decrypt } from './encryption';
import { calcolaCodiceFiscale } from './codiceFiscale';

const AZIENDA = {
  nome: process.env.AZIENDA_NOME || 'ABBRACCIO CURE DOMICILIARI S.R.L.S.',
  indirizzo: process.env.AZIENDA_INDIRIZZO || 'ROMA (RM) VIA DI S MARIA AUSILIATRICE 4B',
  capCitta: process.env.AZIENDA_CAP_CITTA || 'CAP 00181',
  pec: process.env.AZIENDA_PEC || 'abbracciocuredomiciliari@facilepec.com',
  rea: process.env.AZIENDA_REA || 'RM - 1777027',
  cf: process.env.AZIENDA_CF || '18316251000',
  piva: process.env.AZIENDA_PIVA || 'P.IVA da configurare',
  formaGiuridica: process.env.AZIENDA_FORMA_GIURIDICA || "societa' a responsabilita' limitata semplificata",
  amministratore: process.env.AZIENDA_AMMINISTRATORE || 'SCHEMBRI SIMONA',
};

// Coordinate bancarie per il pagamento del preventivo con bonifico.
// Stampate sul PDF preventivo e riportate nell'email inviata dopo la firma.
export const BANCA = {
  intestatario: process.env.BANCA_INTESTATARIO || 'ABBRACCIO CURE DOMICILIARI S.R.L.S.',
  istituto: process.env.BANCA_ISTITUTO || 'UniCredit',
  iban: process.env.BANCA_IBAN || 'IT20 B020 0805 1130 0010 7454 488',
  bic: process.env.BANCA_BIC || 'UNCRITM1722',
};

function formatEuro(n: number) {
  return `€ ${(Number(n) || 0).toFixed(2).replace('.', ',')}`;
}

function formatData(d: any) {
  if (!d) return '-';
  try {
    return new Date(d).toLocaleDateString('it-IT');
  } catch {
    return String(d);
  }
}

export function generaDocumentoPDF(doc: any): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    try {
      const pdf = new PDFDocument({ size: 'A4', margin: 50 });
      const chunks: Buffer[] = [];

      pdf.on('data', (chunk) => chunks.push(chunk));
      pdf.on('end', () => resolve(Buffer.concat(chunks)));

      // ─── Intestazione azienda (sinistra)
      pdf.font('Helvetica-Bold').fontSize(18).fillColor('#1e4d8c');
      const titleH = pdf.heightOfString(AZIENDA.nome, { width: 260 });
      pdf.text(AZIENDA.nome, 50, 50, { width: 260 });

      pdf.font('Helvetica').fontSize(9).fillColor('#333333');
      const dettagliAzienda = [
        AZIENDA.indirizzo,
        AZIENDA.capCitta,
        `PEC: ${AZIENDA.pec}`,
        `REA: ${AZIENDA.rea}`,
        `C.F. / P.IVA: ${AZIENDA.cf} / ${AZIENDA.piva}`,
        `Forma giuridica: ${AZIENDA.formaGiuridica}`,
        `Amministratrice Unica: ${AZIENDA.amministratore}`,
      ];
      let y = 50 + titleH + 10;
      for (const linea of dettagliAzienda) {
        const h = pdf.heightOfString(linea, { width: 260, lineGap: 1 });
        pdf.text(linea, 50, y, { width: 260, lineGap: 1 });
        y += h + 4;
      }

      // ─── Tipo documento (destra)
      const isNC = doc.tipoDocumentoFiscale === 'nota_credito';
      const tipoLabel = isNC ? 'NOTA DI CREDITO' : doc.tipo === 'fattura' ? 'FATTURA' : 'PREVENTIVO';
      pdf.font('Helvetica-Bold').fontSize(isNC ? 19 : 26).fillColor(isNC ? '#b91c1c' : '#1e4d8c').text(tipoLabel, 340, 50, { width: 210, align: 'right' });
      pdf.font('Helvetica').fontSize(10).fillColor('#333333');
      pdf.text(`n. ${doc.numero || '-'}`, 340, 82, { width: 210, align: 'right' });
      pdf.text(`Data: ${formatData(doc.data)}`, 340, 97, { width: 210, align: 'right' });
      const ncDiNumero = (doc as any).notaCreditoDiId?.numero;
      if (isNC && ncDiNumero) {
        pdf.font('Helvetica-Oblique').fontSize(9).fillColor('#b91c1c')
          .text(`Storna la fattura n. ${ncDiNumero}`, 340, 127, { width: 210, align: 'right' });
      }
      if (doc.dataPrestazione) {
        pdf.text(`Data prestazione: ${formatData(doc.dataPrestazione)}`, 340, 112, { width: 210, align: 'right' });
      }

      // ─── Box dati cliente
      const rawPatient = doc.patient || {};
      const patient = rawPatient.toJSON ? rawPatient.toJSON() : { ...rawPatient };
      patient.address = decrypt(patient.address);
      patient.codiceFiscale = decrypt(patient.codiceFiscale);
      patient.contactPhone = decrypt(patient.contactPhone);
      patient.email = decrypt(patient.email);
      // CF mancante in anagrafica: prova a ricostruirlo dai dati di nascita e salvalo sul paziente
      if (!patient.codiceFiscale) {
        const r = calcolaCodiceFiscale({
          nome: patient.firstName, cognome: patient.lastName, nascita: patient.birthDate,
          sesso: patient.sesso, comune: patient.luogoNascita,
          provincia: patient.provinciaNascita, statoEstero: patient.statoNascita,
        });
        if (r.codice) {
          patient.codiceFiscale = r.codice;
          const pDoc = doc.patient as any;
          if (pDoc?.save) {
            pDoc.codiceFiscale = r.codice;
            pDoc.codiceFiscaleCalcolato = true;
            pDoc.codiceFiscaleCalcolatoIl = new Date();
            pDoc.save().catch(() => { /* il PDF esce comunque col CF calcolato */ });
          }
        }
      }
      const nomePaziente = `${patient.firstName || ''} ${patient.lastName || ''}`.trim() || 'Nominativo non disponibile';
      const cf = patient.codiceFiscale || '—';
      const address = patient.address || '—';

      const boxWidth = 300;
      const labelHeight = 18;
      pdf.font('Helvetica').fontSize(9).fillColor('#000000');
      const nameH = Math.max(14, pdf.heightOfString(`Nome: ${nomePaziente}`, { width: boxWidth - 20 }));
      const addrH = Math.max(14, pdf.heightOfString(`Indirizzo: ${address}`, { width: boxWidth - 20 }));
      const cfH = Math.max(14, pdf.heightOfString(`Codice Fiscale: ${cf}`, { width: boxWidth - 20 }));
      const boxHeight = labelHeight + 10 + nameH + addrH + cfH + 16;

      const boxY = y + 25;
      pdf.rect(50, boxY, boxWidth, boxHeight).fillAndStroke('#f8fafc', '#1e4d8c');
      pdf.font('Helvetica-Bold').fontSize(11).fillColor('#1e4d8c').text('DATI CLIENTE', 60, boxY + 8);
      pdf.font('Helvetica').fontSize(9).fillColor('#000000');
      let py = boxY + 28;
      pdf.text(`Nome: ${nomePaziente}`, 60, py, { width: boxWidth - 20, lineGap: 1 });
      py += nameH + 4;
      pdf.text(`Indirizzo: ${address}`, 60, py, { width: boxWidth - 20, lineGap: 1 });
      py += addrH + 4;
      pdf.text(`Codice Fiscale: ${cf}`, 60, py, { width: boxWidth - 20 });

      // ─── Tabella prestazioni
      const startY = boxY + boxHeight + 30;
      const colX = [50, 290, 330, 410, 470];
      const colW = [240, 40, 80, 60, 90];
      const rowH = 22;

      pdf.font('Helvetica-Bold').fontSize(9).fillColor('#ffffff');
      pdf.rect(colX[0], startY, colW[0], rowH).fillAndStroke('#1e4d8c', '#1e4d8c');
      pdf.rect(colX[1], startY, colW[1], rowH).fillAndStroke('#1e4d8c', '#1e4d8c');
      pdf.rect(colX[2], startY, colW[2], rowH).fillAndStroke('#1e4d8c', '#1e4d8c');
      pdf.rect(colX[3], startY, colW[3], rowH).fillAndStroke('#1e4d8c', '#1e4d8c');
      pdf.rect(colX[4], startY, colW[4], rowH).fillAndStroke('#1e4d8c', '#1e4d8c');

      const prestazioni = Array.isArray(doc.prestazioni) ? doc.prestazioni : [];
      // Una voce è "oraria" se flaggata tipo='orario' oppure (preventivo da workplan) con quantità ≠ 1
      const isVoceOraria = (p: any) =>
        p.tipo === 'orario' ||
        (doc.tipo === 'preventivo' && doc.riferimentoTipo === 'workplan' && Number(p.quantita) !== 1);
      const hasOre = prestazioni.some(isVoceOraria);

      pdf.fillColor('#ffffff');
      pdf.text('Prestazione', colX[0] + 5, startY + 6, { width: colW[0] - 10 });
      pdf.fillColor('#ffffff');
      pdf.text(hasOre ? 'Ore' : 'Qtà', colX[1] + 5, startY + 6, { width: colW[1] - 10, align: 'center' });
      pdf.fillColor('#ffffff');
      pdf.text(hasOre ? '€/ora' : 'Prezzo un.', colX[2] + 5, startY + 6, { width: colW[2] - 10, align: 'right' });
      pdf.fillColor('#ffffff');
      pdf.text('IVA', colX[3] + 5, startY + 6, { width: colW[3] - 10, align: 'center' });
      pdf.fillColor('#ffffff');
      pdf.text('Importo', colX[4] + 5, startY + 6, { width: colW[4] - 10, align: 'right' });

      let rowY = startY + rowH;
      pdf.font('Helvetica').fontSize(9).fillColor('#000000');
      let totaleOre = 0;
      for (const p of prestazioni) {
        let desc = String(p.descrizione || '').trim() || 'Prestazione';
        const prof = String(p.tipoProfessionista || '').trim();
        if (prof && !desc.toLowerCase().includes(prof.toLowerCase())) {
          desc += ` — ${doc.tipo === 'fattura' ? 'Prestazione eseguita da' : 'Prestazione a cura di'} ${prof}`;
        }
        const qty = Number(p.quantita) || 1;
        const unit = Number(p.prezzoUnitario) || 0;
        const importo = Number(p.importo) || 0;
        const aliquota = Number(p.aliquotaIva) || 0;
        const oraria = isVoceOraria(p);
        if (oraria) totaleOre += qty;

        const descH = pdf.heightOfString(desc, { width: colW[0] - 10 });
        const h = Math.max(20, descH + 10);

        // Check new page
        if (rowY + h > 740) {
          pdf.addPage();
          rowY = 50;
          pdf.font('Helvetica').fontSize(9).fillColor('#000000');
        }

        pdf.rect(colX[0], rowY, colW[0], h).fillAndStroke('#ffffff', '#e2e8f0');
        pdf.rect(colX[1], rowY, colW[1], h).fillAndStroke('#ffffff', '#e2e8f0');
        pdf.rect(colX[2], rowY, colW[2], h).fillAndStroke('#ffffff', '#e2e8f0');
        pdf.rect(colX[3], rowY, colW[3], h).fillAndStroke('#ffffff', '#e2e8f0');
        pdf.rect(colX[4], rowY, colW[4], h).fillAndStroke('#ffffff', '#e2e8f0');

        pdf.fillColor('#000000').font('Helvetica').fontSize(9);
        pdf.text(desc, colX[0] + 5, rowY + 5, { width: colW[0] - 10, lineGap: 1 });
        pdf.fillColor('#000000');
        pdf.text(oraria ? `${String(qty).replace('.', ',')} h` : String(qty), colX[1] + 5, rowY + 5, { width: colW[1] - 10, align: 'center' });
        pdf.fillColor('#000000');
        pdf.text(oraria ? `${formatEuro(unit)}/h` : formatEuro(unit), colX[2] + 5, rowY + 5, { width: colW[2] - 10, align: 'right' });
        pdf.fillColor('#000000');
        pdf.text(aliquota > 0 ? `${aliquota}%` : 'Esente', colX[3] + 5, rowY + 5, { width: colW[3] - 10, align: 'center' });
        pdf.fillColor('#000000');
        pdf.text(formatEuro(importo), colX[4] + 5, rowY + 5, { width: colW[4] - 10, align: 'right' });

        rowY += h;
      }

      // ─── Totale
      let totalY = rowY + 25;
      if (totalY > 740) {
        pdf.addPage();
        totalY = 50;
      }
      const totaleLabel = doc.totaleLabel || 'TOTALE';
      // IVA: usa i campi salvati se valorizzati, altrimenti li ricalcola dalle righe
      // (imponibile/totaleIva hanno default 0 nel modello: uno 0 salvato è da considerarsi "non impostato")
      const imponibileCalc = Math.round(prestazioni.reduce((a: number, p: any) => a + (Number(p.importo) || 0), 0) * 100) / 100;
      const ivaCalc = Math.round(prestazioni.reduce((a: number, p: any) => a + (Number(p.importo) || 0) * ((Number(p.aliquotaIva) || 0) / 100), 0) * 100) / 100;
      // Per i documenti badante/consulenza le righe includono costi ricorrenti annuali solo informativi:
      // il "TOTALE UNA TANTUM" è doc.totale, non la somma delle righe
      const isBadante = doc.riferimentoTipo === 'badante';
      const imponibile = isBadante
        ? (Number(doc.totale) || imponibileCalc)
        : (Number(doc.imponibile) || imponibileCalc);
      const totaleIva = isBadante ? 0 : (Number(doc.totaleIva) || ivaCalc);
      const importoBollo = isBadante ? 0 : (Number(doc.importoBollo) || 0);
      const totaleLordo = Math.round((imponibile + totaleIva + importoBollo) * 100) / 100;
      const haIva = totaleIva > 0.004;
      const haBollo = importoBollo > 0.004;
      const boxH = haIva ? (haBollo ? 86 : 72) : (haBollo ? 59 : 45);
      if (hasOre && totaleOre > 0) {
        pdf.font('Helvetica-Bold').fontSize(10).fillColor('#1e4d8c')
          .text(`Totale ore preventivo: ${String(Math.round(totaleOre * 100) / 100).replace('.', ',')} h`, 50, totalY + 16, { width: 300 });
      }
      pdf.rect(360, totalY, 200, boxH).fillAndStroke('#f0fdf4', '#16a34a');
      if (haIva) {
        pdf.font('Helvetica').fontSize(9).fillColor('#166534')
          .text(`Imponibile: ${formatEuro(imponibile)}`, 370, totalY + 8, { width: 180, align: 'left' });
        pdf.text(`IVA: ${formatEuro(totaleIva)}`, 370, totalY + 22, { width: 180, align: 'left' });
        if (haBollo) pdf.text(`Imposta di bollo: ${formatEuro(importoBollo)}`, 370, totalY + 36, { width: 180, align: 'left' });
        pdf.font('Helvetica-Bold').fontSize(10).fillColor('#166534').text(totaleLabel, 370, totalY + (haBollo ? 52 : 38), { width: 130, align: 'left' });
        pdf.font('Helvetica-Bold').fontSize(18).fillColor('#166534').text(formatEuro(totaleLordo), 370, totalY + (haBollo ? 64 : 50), { width: 180, align: 'right' });
      } else {
        if (haBollo) {
          pdf.font('Helvetica').fontSize(9).fillColor('#166534')
            .text(`Imponibile: ${formatEuro(imponibile)} · Imposta di bollo assolta in modo virtuale: ${formatEuro(importoBollo)}`, 370, totalY + 6, { width: 180, align: 'left' });
        }
        pdf.font('Helvetica-Bold').fontSize(10).fillColor('#166534').text(totaleLabel, 370, totalY + (haBollo ? 20 : 8), { width: 130, align: 'left' });
        pdf.font('Helvetica-Bold').fontSize(18).fillColor('#166534').text(formatEuro(totaleLordo), 370, totalY + (haBollo ? 32 : 22), { width: 180, align: 'right' });
      }

      // ─── Costo mensile stimato (Intermediazioni / badanti) — evidenziato a parte dal totale una tantum
      let noteY = totalY + boxH + 20;
      const totaleMensile = Number(doc.totaleMensileStimato) || 0;
      if (totaleMensile > 0) {
        if (noteY + 50 > 740) {
          pdf.addPage();
          noteY = 50;
        }
        const mensileLabel = doc.totaleMensileLabel || 'COSTO MENSILE STIMATO';
        pdf.rect(50, noteY, 500, 42).fillAndStroke('#eff6ff', '#1e4d8c');
        pdf.font('Helvetica-Bold').fontSize(10).fillColor('#1e4d8c').text(mensileLabel, 62, noteY + 9, { width: 320, align: 'left' });
        pdf.font('Helvetica-Bold').fontSize(16).fillColor('#1e4d8c').text(formatEuro(totaleMensile) + ' /mese', 350, noteY + 10, { width: 190, align: 'right' });
        noteY += 54;
      }

      if (noteY > 700) {
        pdf.addPage();
        noteY = 50;
      }

      if (doc.tipo === 'fattura') {
        const testoIva = haIva
          ? 'IVA applicata nei limiti di legge sulle prestazioni soggette. Le prestazioni sanitarie contrassegnate come esenti sono senza applicazione dell\'IVA ai sensi dell\'art. 10, comma 1, n. 18, D.P.R. 26 ottobre 1972, n. 633.'
          : 'Operazione esente da IVA ai sensi dell\'art. 10, comma 1, n. 18, D.P.R. 26 ottobre 1972, n. 633 — prestazione sanitaria di cura, diagnosi e riabilitazione della persona resa da professionisti sanitari.';
        pdf.font('Helvetica-Oblique').fontSize(9).fillColor('#555555').text(testoIva, 50, noteY, { width: 500 });
        noteY += 28;
      }

      if (doc.tipo === 'preventivo' && doc.riferimentoTipo !== 'badante') {
        const totale = Number(doc.totale) || 0;
        const FRANCHIGIA = 129.11;
        const baseDetraibile = Math.max(0, totale - FRANCHIGIA);
        const detrazione = Math.round(baseDetraibile * 0.19 * 100) / 100;
        const testoDetrazione = baseDetraibile > 0
          ? `Detrazione fiscale: le spese sanitarie sono detraibili al 19% nella dichiarazione dei redditi, per la parte che eccede la franchigia di ${formatEuro(FRANCHIGIA)}. Detrazione stimata su questo preventivo: ${formatEuro(detrazione)} (19% di ${formatEuro(baseDetraibile)} = ${formatEuro(totale)} - ${formatEuro(FRANCHIGIA)} di franchigia).`
          : `Detrazione fiscale: le spese sanitarie sono detraibili al 19% nella dichiarazione dei redditi, per la parte che eccede la franchigia di ${formatEuro(FRANCHIGIA)}. Questo preventivo non supera la franchigia: nessuna detrazione stimata.`;
        pdf.font('Helvetica-Oblique').fontSize(9).fillColor('#555555').text(
          testoDetrazione,
          50, noteY, { width: 500, lineGap: 1 }
        );
        noteY += 34;
      }

      // ─── Coordinate bancarie per il pagamento (solo preventivo)
      if (doc.tipo === 'preventivo') {
        const importoDaPagare = Number(doc.totale) || totaleLordo;
        const payH = 88;
        if (noteY + payH > 740) {
          pdf.addPage();
          noteY = 50;
        }
        pdf.rect(50, noteY, 500, payH).fillAndStroke('#eff6ff', '#1e4d8c');
        pdf.font('Helvetica-Bold').fontSize(10).fillColor('#1e4d8c')
          .text('PAGAMENTO CON BONIFICO BANCARIO', 62, noteY + 9);
        pdf.font('Helvetica').fontSize(9).fillColor('#1e3a5f');
        pdf.text(`Intestatario: ${BANCA.intestatario}`, 62, noteY + 27, { width: 330 });
        pdf.text(`Banca: ${BANCA.istituto}`, 62, noteY + 41, { width: 330 });
        pdf.text(`IBAN: ${BANCA.iban}`, 62, noteY + 55, { width: 330 });
        pdf.text(`BIC/SWIFT: ${BANCA.bic}`, 62, noteY + 69, { width: 330 });
        pdf.text(`Causale: Preventivo n. ${doc.numero || '-'}`, 400, noteY + 27, { width: 140 });
        pdf.font('Helvetica-Bold').fontSize(9).fillColor('#166534')
          .text('Importo da pagare:', 400, noteY + 51, { width: 140 });
        pdf.font('Helvetica-Bold').fontSize(14).fillColor('#166534')
          .text(formatEuro(importoDaPagare), 400, noteY + 63, { width: 140 });
        noteY += payH + 14;
      }

      if (doc.note) {
        pdf.font('Helvetica-Bold').fontSize(9).fillColor('#333333').text('Note:', 50, noteY);
        const noteH = pdf.heightOfString(String(doc.note), { width: 500 });
        if (noteY + noteH + 20 > 760) {
          pdf.addPage();
          noteY = 50;
        }
        pdf.font('Helvetica').fontSize(9).fillColor('#333333').text(String(doc.note), 50, noteY + 13, { width: 500, lineGap: 1 });
        noteY += noteH + 25;
      }

      // ─── Firma / Rifiuto Sistema TS
      let signatureY = noteY + 40;
      if (signatureY > 650) {
        pdf.addPage();
        signatureY = 50;
      }

      if (isNC) {
        // La nota di credito non richiede firma del cliente
      } else if (doc.firma?.firmato) {
        pdf.rect(50, signatureY, 500, 120).fillAndStroke('#f0fdf4', '#16a34a');
        pdf.font('Helvetica-Bold').fontSize(11).fillColor('#166534').text('DOCUMENTO FIRMATO DIGITALMENTE', 60, signatureY + 10);
        pdf.font('Helvetica').fontSize(9).fillColor('#000000');
        let sy = signatureY + 30;
        const nomeFirmatario = doc.firma.nome || 'Sottoscrittore';
        pdf.text(`Firmato da: ${nomeFirmatario} il ${formatData(doc.firma.firmatoIl)}`, 60, sy);
        sy += 16;
        if (doc.tipo === 'preventivo') {
          if (doc.firma.rifiutoRegistro) {
            pdf.text('Il paziente/caregiver ha esplicitamente RIFIUTATO la comunicazione dei dati al Sistema TS (spese sanitarie).', 60, sy);
          } else {
            pdf.text('Il paziente/caregiver ha ACCONSENTITO alla comunicazione dei dati al Sistema TS (spese sanitarie).', 60, sy);
          }
          sy += 20;
        } else {
          sy += 4;
        }
        if (doc.firma.firmaImg) {
          const base64Data = String(doc.firma.firmaImg).replace(/^data:image\/\w+;base64,/, '');
          try {
            const imgBuffer = Buffer.from(base64Data, 'base64');
            pdf.image(imgBuffer, 60, sy, { width: 180 });
          } catch (imgErr) {
            console.warn('Errore inserimento firma nel PDF:', (imgErr as Error).message);
          }
        }
      } else {
        pdf.rect(50, signatureY, 500, 110).fillAndStroke('#ffffff', '#e2e8f0');
        if (doc.tipo === 'fattura') {
          pdf.font('Helvetica-Bold').fontSize(10).fillColor('#1e4d8c').text('FIRMA PER ACCETTAZIONE', 60, signatureY + 10);
          pdf.font('Helvetica').fontSize(9).fillColor('#000000');
          pdf.text('Il paziente/caregiver, preso atto del documento, dichiara di accettare quanto indicato.', 60, signatureY + 28);
          pdf.text('Firma: ____________________________________________    Data: _______________', 60, signatureY + 52);
        } else {
          pdf.font('Helvetica-Bold').fontSize(10).fillColor('#1e4d8c').text('FIRMA PER ACCETTAZIONE / RIFIUTO COMUNICAZIONE SISTEMA TS', 60, signatureY + 10);
          pdf.font('Helvetica').fontSize(9).fillColor('#000000');
          pdf.text('Il paziente/caregiver, preso atto del documento, dichiara:', 60, signatureY + 28);
          pdf.text('☐ ACCONSENTE alla comunicazione dei dati al Sistema TS (spese sanitarie)', 60, signatureY + 46);
          pdf.text('☐ RIFIUTA la comunicazione dei dati al Sistema TS (spese sanitarie)', 60, signatureY + 62);
          pdf.text('Firma: ____________________________________________    Data: _______________', 60, signatureY + 88);
        }
      }

      // ─── Footer
      pdf.font('Helvetica').fontSize(8).fillColor('#888888').text('Documento generato elettronicamente da Abbraccio Cure Domiciliari S.R.L.S.', 50, 790, { width: 500, align: 'center' });

      pdf.end();
    } catch (err) {
      reject(err);
    }
  });
}

export default generaDocumentoPDF;
