/*
 * Builds the branded, print-ready A4 landscape certificate (SRS FR-6.2 / FR-6.3).
 * jsPDF and qrcode are loaded on demand so they never weigh on the initial page load.
 */
import { formatDate, formatDateRange } from '../../shared/lib/format.js';

async function imageDataUrl(src) {
  const response = await fetch(src);
  const blob = await response.blob();

  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}

export function verificationUrl(serial) {
  return `${window.location.origin}/verify/${encodeURIComponent(serial)}`;
}

export async function downloadCertificatePdf(certificate, signatories = []) {
  const [{ jsPDF }, QRCodeModule] = await Promise.all([import('jspdf'), import('qrcode')]);
  const QRCode = QRCodeModule.default ?? QRCodeModule;
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const W = 297;
  const H = 210;
  const navy = [16, 56, 128];
  const amber = [248, 160, 0];
  const ink = [13, 27, 51];
  const muted = [90, 104, 128];

  // Zambian flag colours for the frame and edge ribbons (awarded with the Ministry of Education).
  const flagGreen = [25, 138, 0];
  const flagRed = [222, 32, 16];
  const flagBlack = [0, 0, 0];
  const flagOrange = [239, 125, 0];

  // Frame
  doc.setFillColor(255, 255, 255);
  doc.rect(0, 0, W, H, 'F');
  doc.setDrawColor(...flagGreen);
  doc.setLineWidth(1.6);
  doc.roundedRect(8, 8, W - 16, H - 16, 3, 3);
  doc.setDrawColor(...flagOrange);
  doc.setLineWidth(0.4);
  doc.roundedRect(11, 11, W - 22, H - 22, 2, 2);

  // Edge ribbons in the flag's proportions: green field, then the red-black-orange stripes.
  const ribbon = (y, height) => {
    const span = W - 16;
    const parts = [
      [flagGreen, 0.7],
      [flagRed, 0.1],
      [flagBlack, 0.1],
      [flagOrange, 0.1],
    ];
    let x = 8;

    parts.forEach(([colour, share]) => {
      doc.setFillColor(...colour);
      doc.rect(x, y, span * share, height, 'F');
      x += span * share;
    });
  };
  ribbon(H - 14, 6);
  ribbon(8, 2.2);

  // Emblems: Republic of Zambia coat of arms (left) and Healthy Learners (right)
  try {
    const arms = await imageDataUrl('/Zambia.png');
    doc.addImage(arms, 'PNG', 26, 15, 26, 24.4);
  } catch {
    /* emblem optional */
  }

  try {
    const logo = await imageDataUrl('/Health-Learners-logo.png');
    doc.addImage(logo, 'PNG', W - 52, 14, 26, 26);
  } catch {
    /* logo optional */
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(...ink);
  doc.text('REPUBLIC OF ZAMBIA', W / 2, 22, { align: 'center', charSpace: 1 });
  doc.setFontSize(13);
  doc.setTextColor(...flagGreen);
  doc.text('MINISTRY OF EDUCATION', W / 2, 29, { align: 'center', charSpace: 0.8 });
  doc.setFont('helvetica', 'italic');
  doc.setFontSize(9.5);
  doc.setTextColor(...muted);
  doc.text('in partnership with Healthy Learners', W / 2, 35, { align: 'center' });

  doc.setTextColor(...navy);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(26);
  doc.text('CERTIFICATE OF COMPLETION', W / 2, 54, { align: 'center', charSpace: 1.2 });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(12);
  doc.setTextColor(...muted);
  doc.text('This is to certify that', W / 2, 68, { align: 'center' });

  doc.setFont('times', 'bolditalic');
  doc.setFontSize(34);
  doc.setTextColor(...ink);
  doc.text(certificate.learner_name, W / 2, 84, { align: 'center' });
  doc.setDrawColor(...amber);
  doc.setLineWidth(0.8);
  doc.line(W / 2 - 70, 88, W / 2 + 70, 88);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(12);
  doc.setTextColor(...muted);
  doc.text('has successfully completed', W / 2, 98, { align: 'center' });

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(17);
  doc.setTextColor(...navy);
  const titleLines = doc.splitTextToSize(certificate.training_title, 210);
  doc.text(titleLines, W / 2, 108, { align: 'center' });

  const afterTitle = 108 + titleLines.length * 7;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(11);
  doc.setTextColor(...ink);
  const details = [
    certificate.program_name,
    `${formatDateRange(certificate.cohort_start_date, certificate.cohort_end_date)}${certificate.contact_hours ? `  ·  ${Number(certificate.contact_hours)} contact hours` : ''}`,
  ].filter(Boolean);
  doc.text(details, W / 2, afterTitle + 2, { align: 'center', lineHeightFactor: 1.5 });

  doc.setFont('helvetica', 'italic');
  doc.setFontSize(9.5);
  doc.setTextColor(...muted);
  doc.text('Awarded by Healthy Learners in conjunction with the Ministry of Education, Republic of Zambia', W / 2, afterTitle + 16, { align: 'center' });

  // Signatures (up to three: e.g. Healthy Learners and Ministry of Education officials)
  const sigY = 166;
  const sigs = signatories.length ? signatories.slice(0, 3) : [{ name: 'Authorised Signatory', title: 'Healthy Learners' }];
  const positions = sigs.length === 1 ? [W / 2] : sigs.length === 2 ? [W * 0.3, W * 0.56] : [W * 0.2, W * 0.42, W * 0.64];
  sigs.forEach((sig, index) => {
    const x = positions[index];
    doc.setFont('times', 'italic');
    doc.setFontSize(15);
    doc.setTextColor(...navy);
    doc.text(sig.name, x, sigY - 3, { align: 'center' });
    doc.setDrawColor(...muted);
    doc.setLineWidth(0.3);
    doc.line(x - 32, sigY, x + 32, sigY);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(...muted);
    doc.text(doc.splitTextToSize(sig.title, 70), x, sigY + 5, { align: 'center' });
  });

  // QR + serial
  const qr = await QRCode.toDataURL(verificationUrl(certificate.serial_number), { margin: 0, width: 300, color: { dark: '#0b2554', light: '#ffffff' } });
  doc.addImage(qr, 'PNG', W - 56, 140, 32, 32);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(...ink);
  doc.text(certificate.serial_number, W - 40, 177, { align: 'center' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7);
  doc.setTextColor(...muted);
  doc.text('Scan to verify', W - 40, 181, { align: 'center' });

  doc.setFontSize(8);
  doc.text(`Issued ${formatDate(certificate.issued_at)}  ·  Learner ID ${certificate.learner_code ?? ''}`, 24, 181);

  doc.setProperties({ title: `Certificate ${certificate.serial_number}`, author: 'Healthy Learners', subject: certificate.training_title });
  doc.save(`Healthy-Learners-Certificate-${certificate.serial_number}.pdf`);
}
