/**
 * @fileoverview Invoice PDF Section Renderers (§1-§10)
 * @description Each function draws one section and returns the new Y position.
 *   §1 κεφαλίδα + §2 πελάτης ζουν στο `invoice-pdf-parties.ts` (ADR-ACC-018 §14).
 * @see ADR-ACC-018 Invoice PDF Generation
 */

import type jsPDF from 'jspdf';
import autoTable, { type Styles } from 'jspdf-autotable';
import { forceRobotoCell, yAfterTable } from '@/services/report-engine/report-pdf-chrome';
import { formatAccountingCurrency } from '../../utils/format';
import type { Invoice, InvoiceIssuer, InvoiceLineItem, InvoicePaymentAccount } from '../../types';
import { showsPaymentInstructions } from '../payments/invoice-payment-accounts';
import {
  invoicePayableAmount, invoicePaymentReference, paymentBeneficiaryOf, paymentQrPayload,
} from '../payments/invoice-payment-instructions';
import {
  PAYMENT_QR_CAPTION_MM, PAYMENT_QR_SIZE_MM, drawPaymentQr, paymentQrX,
} from './invoice-pdf-payment-qr';
import {
  COLORS, LAYOUT, LABELS, PAYMENT_METHOD_LABELS, INVOICE_DOCUMENT_LANGUAGE,
  ensureSpace, drawHR, setColor, setWeight,
  drawPaymentStamp, buildColumnStyles, issuerWebsiteHref,
} from './invoice-pdf-constants';
import { uomLabelIn } from '@/lib/uom/uom-label-bundle';
// Ο ΕΝΑΣ μορφοποιητής IBAN (ομάδες των 4) — ίδιος με την οθόνη, τη σελίδα πληρωμής και τις επαφές.
import { formatIBAN } from '@/types/contacts/banking';

/** Το σώμα των πινάκων του τιμολογίου (γραμμές · τράπεζες) — ΕΝΑ στυλ. */
const TABLE_BODY_STYLES = {
  fontSize: 7.5, font: 'Roboto', cellPadding: 1.5, textColor: [COLORS.gray[0], COLORS.gray[1], COLORS.gray[2]],
} satisfies Partial<Styles>;

/**
 * §3: Credit note reference (conditional)
 */
export function drawCreditNoteReference(pdf: jsPDF, invoice: Invoice, startY: number): number {
  if (invoice.type !== 'credit_invoice' || !invoice.relatedInvoiceId) return startY;

  const y = ensureSpace(pdf, startY, 10);
  setColor(pdf, COLORS.navy);
  pdf.setFontSize(8);
  pdf.text(`${LABELS.creditRef}: ${invoice.relatedInvoiceId}`, LAYOUT.marginLeft, y + 4);
  return y + 8;
}

/**
 * §4: Line items table
 */
export function drawLineItemsTable(pdf: jsPDF, invoice: Invoice, startY: number): number {
  const y = ensureSpace(pdf, startY, 30);

  const hasDiscount = invoice.lineItems.some((li) => {
    const expected = li.quantity * li.unitPrice;
    return Math.abs(li.netAmount - expected) > 0.01;
  });

  const headers: string[] = [LABELS.lineNumber, LABELS.description, LABELS.unit, LABELS.quantity, LABELS.unitPrice];
  if (hasDiscount) headers.push(LABELS.discount);
  headers.push(LABELS.vatRate, LABELS.lineTotal);

  const colWidths = hasDiscount
    ? [8, 62, 14, 14, 22, 18, 16, 26]
    : [8, 72, 16, 16, 24, 18, 26];

  const body = invoice.lineItems.map((li: InvoiceLineItem) => {
    const expectedNet = li.quantity * li.unitPrice;
    const discountAmount = expectedNet - li.netAmount;
    const discountPct = expectedNet > 0 ? (discountAmount / expectedNet) * 100 : 0;

    const row: string[] = [String(li.lineNumber), li.description, uomLabelIn(li.unit, INVOICE_DOCUMENT_LANGUAGE), String(li.quantity), formatAccountingCurrency(li.unitPrice)];
    if (hasDiscount) row.push(discountAmount > 0.01 ? `${discountPct.toFixed(0)}%` : '-');
    row.push(`${li.vatRate}%`, formatAccountingCurrency(li.netAmount));
    return row;
  });

  autoTable(pdf, {
    head: [headers], body, startY: y, theme: 'grid',
    styles: TABLE_BODY_STYLES,
    headStyles: { fillColor: [COLORS.navyDark[0], COLORS.navyDark[1], COLORS.navyDark[2]], textColor: [255, 255, 255], fontSize: 7, halign: 'center' },
    columnStyles: buildColumnStyles(colWidths, hasDiscount),
    didParseCell: forceRobotoCell,
  });

  return yAfterTable(pdf, y, 0) + 3;
}

/**
 * §5: Totals section
 */
export function drawTotalsSection(pdf: jsPDF, invoice: Invoice, startY: number, withholdingAmount: number): number {
  let y = ensureSpace(pdf, startY, 40);
  const rightCol = LAYOUT.pageWidth - LAYOUT.marginRight;
  const labelX = rightCol - 80;
  const valueX = rightCol;

  pdf.setFontSize(8);
  setColor(pdf, COLORS.gray);
  pdf.text(LABELS.subtotal, labelX, y);
  pdf.text(formatAccountingCurrency(invoice.totalNetAmount), valueX, y, { align: 'right' });
  y += 5;

  for (const vb of invoice.vatBreakdown) {
    pdf.text(`ΦΠΑ / VAT ${vb.vatRate}%`, labelX, y);
    pdf.text(formatAccountingCurrency(vb.vatAmount), valueX, y, { align: 'right' });
    y += 5;
  }

  setColor(pdf, COLORS.navy);
  pdf.setFontSize(9);
  setWeight(pdf, 'bold');
  pdf.text(LABELS.grossTotal, labelX, y);
  pdf.text(formatAccountingCurrency(invoice.totalGrossAmount), valueX, y, { align: 'right' });
  setWeight(pdf, 'normal');
  y += 5;

  if (withholdingAmount > 0) {
    setColor(pdf, COLORS.gray);
    pdf.setFontSize(8);
    pdf.text(LABELS.withholding, labelX, y);
    pdf.text(`-${formatAccountingCurrency(withholdingAmount)}`, valueX, y, { align: 'right' });
    y += 5;
  }

  const payable = invoicePayableAmount(invoice, withholdingAmount);
  y = drawHR(pdf, y, COLORS.navy);
  setColor(pdf, COLORS.navy);
  pdf.setFontSize(11);
  setWeight(pdf, 'bold');
  pdf.text(LABELS.payable, labelX, y + 3);
  pdf.text(formatAccountingCurrency(payable), valueX, y + 3, { align: 'right' });
  setWeight(pdf, 'normal');
  y += 8;

  return y + 3;
}

/**
 * §6: Payment section
 */
export function drawPaymentSection(pdf: jsPDF, invoice: Invoice, startY: number): number {
  const y = ensureSpace(pdf, startY, 15);
  setColor(pdf, COLORS.gray);
  pdf.setFontSize(8);
  const methodLabel = PAYMENT_METHOD_LABELS[invoice.paymentMethod];
  pdf.text(`${LABELS.paymentMethod}: ${methodLabel}`, LAYOUT.marginLeft, y + 4);

  const stampX = LAYOUT.pageWidth - LAYOUT.marginRight - 35;
  const stampY = y - 2;

  if (invoice.paymentStatus === 'paid') {
    drawPaymentStamp(pdf, 'ΕΞΟΦΛΗΘΗΚΕ / PAID', stampX, stampY, COLORS.greenPaid);
  } else if (invoice.paymentStatus === 'partial') {
    drawPaymentStamp(pdf, 'ΜΕΡΙΚΗ / PARTIAL', stampX, stampY, COLORS.orangePartial);
  }

  return y + 10;
}

/**
 * §7: Οδηγίες πληρωμής (ADR-ACC-018 §15 · EN 16931 BG-16) — πίνακας Τράπεζα · IBAN · BIC · Δικαιούχος, αιτιολογία
 * (RF + αριθμός) και, δεξιά, EPC QR για τον προεπιλεγμένο λογαριασμό. Μόνο όταν το παραστατικό πληρώνεται με μεταφορά.
 *
 * @param payable Το πληρωτέο όπως τυπώθηκε στα σύνολα — το ΙΔΙΟ ποσό μπαίνει στο QR.
 * @param paymentPageUrl Ο σύνδεσμος της δημόσιας σελίδας πληρωμής (ADR-ACC-018 §16), ή `null`.
 */
export function drawBankAccountsSection(
  pdf: jsPDF, invoice: Invoice, payable: number, startY: number, paymentPageUrl: string | null = null,
): number {
  const accounts = invoice.issuer.bankAccounts ?? [];
  if (accounts.length === 0 || !showsPaymentInstructions(invoice)) return startY;

  const reference = invoicePaymentReference(invoice);
  const holderOf = (account: InvoicePaymentAccount) => paymentBeneficiaryOf(account, invoice.issuer.name);
  const [primary] = accounts;
  const qrPayload = paymentQrPayload({
    account: primary, beneficiaryName: holderOf(primary), currency: invoice.currency,
    amount: payable, remittance: reference.remittance,
  });
  const qrRoom = qrPayload ? PAYMENT_QR_SIZE_MM + 4 : 0;
  const tableHeight = 15 + accounts.length * 8;
  const y = ensureSpace(pdf, startY, Math.max(tableHeight, qrPayload ? PAYMENT_QR_SIZE_MM + PAYMENT_QR_CAPTION_MM + 8 : 0));

  setColor(pdf, COLORS.navy);
  pdf.setFontSize(8);
  pdf.text(LABELS.bankAccounts, LAYOUT.marginLeft, y + 4);

  autoTable(pdf, {
    head: [[LABELS.bank, LABELS.iban, LABELS.bic, LABELS.beneficiary]],
    body: accounts.map((account) => [account.bankName, formatIBAN(account.iban), account.bic ?? '—', holderOf(account)]),
    startY: y + 7, theme: 'plain', margin: { left: LAYOUT.marginLeft, right: LAYOUT.marginRight + qrRoom },
    styles: TABLE_BODY_STYLES,
    headStyles: { fillColor: [240, 240, 240], textColor: [COLORS.navy[0], COLORS.navy[1], COLORS.navy[2]], fontSize: 7 },
    columnStyles: { 0: { cellWidth: 34 }, 1: { cellWidth: 60 }, 2: { cellWidth: 24 } },
    didParseCell: forceRobotoCell,
  });

  let after = yAfterTable(pdf, y, 0) + 4;
  setColor(pdf, COLORS.gray);
  pdf.setFontSize(8);
  pdf.text(`${LABELS.paymentReference}: ${reference.label}`, LAYOUT.marginLeft, after);
  after += 3;
  if (paymentPageUrl !== null) after = drawPaymentPageLink(pdf, paymentPageUrl, after + 1);

  if (qrPayload) after = Math.max(after, drawPaymentQr(pdf, qrPayload, paymentQrX(), y + 2));
  return after + 3;
}

/** Η γραμμή «Προβολή & πληρωμή online», ενεργός σύνδεσμος στο PDF. Επιστρέφει το y μετά τη γραμμή. */
function drawPaymentPageLink(pdf: jsPDF, url: string, y: number): number {
  setColor(pdf, COLORS.navy);
  pdf.setFontSize(8);
  pdf.textWithLink(`${LABELS.paymentPage}: ${url}`, LAYOUT.marginLeft, y, { url });
  return y + 4;
}

/**
 * §8: myDATA section (conditional). Ο ΚΑΔ είναι **του παραστατικού** (`issuer.kad`, ADR-964) — ζωντανός στο
 * πρόχειρο, παγωμένος από τη διαβίβαση· παλιό παραστατικό χωρίς ΚΑΔ ⇒ δεν τυπώνεται, ποτέ σημερινός.
 */
export function drawMyDataSection(pdf: jsPDF, invoice: Invoice, startY: number): number {
  const kadCode = invoice.issuer.kad?.code ?? null;
  const hasMark = invoice.mydata.mark !== null;
  const hasKad = kadCode !== null;
  if (!hasMark && !hasKad) return startY;

  const y = ensureSpace(pdf, startY, 12);
  setColor(pdf, COLORS.grayLight);
  pdf.setFontSize(7);
  pdf.text(`${LABELS.mydata}`, LAYOUT.marginLeft, y + 4);

  setColor(pdf, COLORS.gray);
  let infoX = LAYOUT.marginLeft + 18;
  if (hasMark) { pdf.text(`${LABELS.mark}: ${invoice.mydata.mark}`, infoX, y + 4); infoX += 60; }
  if (hasKad) { pdf.text(`${LABELS.kad}: ${kadCode}`, infoX, y + 4); }

  return y + 8;
}

/**
 * §9: Notes section (conditional)
 */
export function drawNotesSection(pdf: jsPDF, invoice: Invoice, startY: number): number {
  if (!invoice.notes) return startY;

  const y = ensureSpace(pdf, startY, 15);
  setColor(pdf, COLORS.navy);
  pdf.setFontSize(8);
  pdf.text(LABELS.notes, LAYOUT.marginLeft, y + 4);

  setColor(pdf, COLORS.gray);
  pdf.setFontSize(7.5);
  const lines = pdf.splitTextToSize(invoice.notes, LAYOUT.contentWidth - 5);
  pdf.text(lines, LAYOUT.marginLeft + 2, y + 9);

  return y + 9 + lines.length * 3.5;
}

const FOOTER_SEPARATOR = '  |  ';

/**
 * Website · email του εκδότη στο υποσέλιδο. Το website είναι **σύνδεσμος** (ADR-ACC-018 §17.3) όταν ο κριτής δημόσιου
 * website το δέχεται· αλλιώς τυπώνεται ως κείμενο, χωρίς περιοχή συνδέσμου.
 */
function drawFooterContact(pdf: jsPDF, issuer: InvoiceIssuer, y: number): void {
  let x = LAYOUT.marginLeft;
  if (issuer.website) {
    const href = issuerWebsiteHref(issuer);
    if (href !== null) pdf.textWithLink(issuer.website, x, y, { url: href });
    else pdf.text(issuer.website, x, y);
    x += pdf.getTextWidth(issuer.website);
    if (issuer.email) {
      pdf.text(FOOTER_SEPARATOR, x, y);
      x += pdf.getTextWidth(FOOTER_SEPARATOR);
    }
  }
  if (issuer.email) pdf.text(issuer.email, x, y);
}

/**
 * §10: Page footers on ALL pages
 */
export function addPageFooters(pdf: jsPDF, invoice: Invoice): void {
  const totalPages = pdf.getNumberOfPages();
  const footerY = LAYOUT.pageHeight - 10;

  for (let i = 1; i <= totalPages; i++) {
    pdf.setPage(i);
    pdf.setFontSize(7);

    setColor(pdf, COLORS.grayLight);
    drawFooterContact(pdf, invoice.issuer, footerY);

    pdf.text(
      `${LABELS.page} ${i} / ${totalPages}`,
      LAYOUT.pageWidth - LAYOUT.marginRight, footerY, { align: 'right' }
    );
  }
}
