import { existsSync } from 'fs';
import { join } from 'path';
import PDFDocument from 'pdfkit';
import { Party } from './seller';

export interface InvoiceLine {
  description: string;
  quantity: number;
  unitAed: number;
  amountAed: number;
}

export interface PdfInvoice {
  type: 'invoice' | 'credit_note';
  number: string | null;
  status: string;
  issueDate: Date;
  periodStart: Date | null;
  periodEnd: Date | null;
  seller: Party;
  buyer: Party;
  lines: InvoiceLine[];
  subtotal: number;
  vatRate: number;
  vatAmount: number;
  total: number;
  paidAt: Date | null;
  paidWith: string | null;
  /** credit note: the invoice it corrects */
  creditForNumber?: string | null;
  /** credit note: why */
  note?: string | null;
  refunded?: boolean;
}

const NAVY = '#14213d';
const INK = '#141b2d';
const MUTED = '#5b6578';
const LINE = '#dfe3ea';

const money = (n: number) => n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const day = (d: Date) => d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Dubai' });

const FONT_DIR = join(process.cwd(), 'assets', 'fonts');
const font = (w: 400 | 700 | 800) => join(FONT_DIR, `public-sans-latin-${w}-normal.woff`);

/**
 * A4 UAE tax invoice / tax credit note as a PDF.
 * Shows what the UAE requires: "Tax Invoice", seller + TRN, buyer (+ TRN), number, date,
 * each line, VAT rate and amount, and the total in AED.
 */
export function renderInvoicePdf(inv: PdfInvoice): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: 48, info: { Title: `${inv.number ?? 'Invoice'}`, Author: inv.seller.name } });
    const chunks: Buffer[] = [];
    doc.on('data', (c: Buffer) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    const hasFonts = existsSync(font(400));
    if (hasFonts) {
      doc.registerFont('R', font(400));
      doc.registerFont('B', font(700));
      doc.registerFont('X', font(800));
    }
    const R = hasFonts ? 'R' : 'Helvetica';
    const B = hasFonts ? 'B' : 'Helvetica-Bold';
    const X = hasFonts ? 'X' : 'Helvetica-Bold';
    const L = 48;
    const W = doc.page.width - 96;
    const isCN = inv.type === 'credit_note';

    // ----- header: seller (left), title + number (right) -----
    doc.font(X).fontSize(18).fillColor(NAVY).text(inv.seller.name, L, 48, { width: W / 2 });
    doc.font(R).fontSize(9).fillColor(MUTED).text(inv.seller.address, L, doc.y + 4, { width: W / 2 });
    if (inv.seller.trn) doc.text(`TRN: ${inv.seller.trn}`);
    doc.text(inv.seller.email);
    if (inv.seller.phone) doc.text(inv.seller.phone);
    const leftBottom = doc.y;

    doc.font(X).fontSize(20).fillColor(INK).text(isCN ? 'TAX CREDIT NOTE' : 'TAX INVOICE', L + W / 2, 48, { width: W / 2, align: 'right' });
    doc.font(R).fontSize(10).fillColor(MUTED);
    const meta: [string, string][] = [
      [isCN ? 'Credit note no.' : 'Invoice no.', inv.number ?? 'Draft (unpaid)'],
      ['Date of issue', day(inv.issueDate)],
    ];
    if (isCN && inv.creditForNumber) meta.push(['For invoice', inv.creditForNumber]);
    if (inv.periodStart && inv.periodEnd) meta.push(['Service period', `${day(inv.periodStart)} – ${day(inv.periodEnd)}`]);
    let y = 80;
    for (const [k, v] of meta) {
      doc.font(R).fillColor(MUTED).text(k, L + W / 2, y, { width: W / 4 - 4, align: 'right' });
      doc.font(B).fillColor(INK).text(v, L + (3 * W) / 4, y, { width: W / 4, align: 'right' });
      y += 15;
    }

    // ----- bill to -----
    y = Math.max(leftBottom, y) + 22;
    doc.moveTo(L, y).lineTo(L + W, y).strokeColor(LINE).lineWidth(1).stroke();
    y += 14;
    doc.font(B).fontSize(8).fillColor(MUTED).text(isCN ? 'CREDITED TO' : 'BILL TO', L, y, { characterSpacing: 0.8 });
    doc.font(B).fontSize(11).fillColor(INK).text(inv.buyer.name, L, y + 14, { width: W / 2 });
    doc.font(R).fontSize(9).fillColor(MUTED);
    if (inv.buyer.address) doc.text(inv.buyer.address, { width: W / 2 });
    if (inv.buyer.trn) doc.text(`TRN: ${inv.buyer.trn}`);
    doc.text(inv.buyer.email);

    // status stamp
    const stamp = inv.status === 'paid' ? 'PAID' : inv.status === 'credited' ? 'CREDITED' : inv.status === 'void' ? 'VOID' : isCN ? (inv.refunded ? 'REFUNDED' : 'ISSUED') : 'UNPAID';
    const stampColor = inv.status === 'paid' || isCN ? '#16683a' : inv.status === 'open' ? '#b42318' : MUTED;
    doc.roundedRect(L + W - 110, y + 10, 110, 28, 6).lineWidth(1.5).strokeColor(stampColor).stroke();
    doc.font(X).fontSize(12).fillColor(stampColor).text(stamp, L + W - 110, y + 18, { width: 110, align: 'center', characterSpacing: 1.5 });

    // ----- lines -----
    y = Math.max(doc.y, y + 50) + 22;
    const cols = [
      { t: 'Description', x: L, w: W * 0.5, a: 'left' as const },
      { t: 'Qty', x: L + W * 0.5, w: W * 0.08, a: 'right' as const },
      { t: 'Unit price', x: L + W * 0.58, w: W * 0.14, a: 'right' as const },
      { t: 'VAT', x: L + W * 0.72, w: W * 0.1, a: 'right' as const },
      { t: 'Amount (AED)', x: L + W * 0.82, w: W * 0.18, a: 'right' as const },
    ];
    doc.rect(L, y, W, 24).fill('#f5f6f9');
    doc.font(B).fontSize(8.5).fillColor(MUTED);
    for (const c of cols) doc.text(c.t.toUpperCase(), c.x + (c.a === 'left' ? 8 : 0), y + 8, { width: c.w - 8, align: c.a, characterSpacing: 0.5 });
    y += 30;
    doc.font(R).fontSize(10).fillColor(INK);
    for (const line of inv.lines) {
      const h = Math.max(doc.heightOfString(line.description, { width: cols[0].w - 8 }), 12);
      doc.text(line.description, cols[0].x + 8, y, { width: cols[0].w - 8 });
      doc.text(String(line.quantity), cols[1].x, y, { width: cols[1].w - 8, align: 'right' });
      doc.text(money(line.unitAed), cols[2].x, y, { width: cols[2].w - 8, align: 'right' });
      doc.text(`${inv.vatRate}%`, cols[3].x, y, { width: cols[3].w - 8, align: 'right' });
      doc.text(money(line.amountAed), cols[4].x, y, { width: cols[4].w - 8, align: 'right' });
      y += h + 12;
      doc.moveTo(L, y - 6).lineTo(L + W, y - 6).strokeColor(LINE).lineWidth(0.7).stroke();
    }

    // ----- totals -----
    y += 8;
    const tx = L + W * 0.55;
    const tw = W * 0.45;
    const row = (k: string, v: string, bold = false) => {
      doc.font(bold ? X : R).fontSize(bold ? 12 : 10).fillColor(bold ? INK : MUTED).text(k, tx, y, { width: tw * 0.55 });
      doc.font(bold ? X : B).fillColor(INK).text(v, tx + tw * 0.55, y, { width: tw * 0.45 - 8, align: 'right' });
      y += bold ? 22 : 17;
    };
    row('Subtotal (excl. VAT)', `AED ${money(inv.subtotal)}`);
    row(`VAT ${inv.vatRate}%`, `AED ${money(inv.vatAmount)}`);
    doc.moveTo(tx, y).lineTo(L + W, y).strokeColor(INK).lineWidth(1).stroke();
    y += 8;
    row(isCN ? 'Total credited' : 'Total (AED)', `AED ${money(inv.total)}`, true);

    // ----- payment / note -----
    y += 16;
    doc.font(R).fontSize(9.5).fillColor(MUTED);
    if (!isCN && inv.paidAt) doc.text(`Paid on ${day(inv.paidAt)}${inv.paidWith ? ` by ${inv.paidWith}` : ''}.`, L, y, { width: W });
    if (isCN) {
      doc.text(`This credit note cancels invoice ${inv.creditForNumber ?? ''}${inv.note ? `. Reason: ${inv.note}` : ''}.`, L, y, { width: W });
      if (inv.refunded) doc.text('The amount has been refunded to the original card. It can take 5–10 working days to appear.', { width: W });
    }

    // ----- footer -----
    doc.font(R).fontSize(8).fillColor(MUTED).text(
      `${inv.seller.name}${inv.seller.trn ? ` · TRN ${inv.seller.trn}` : ''} · ${inv.seller.email}\nThis ${isCN ? 'credit note' : 'invoice'} was issued electronically and is valid without a signature. Amounts in UAE dirhams (AED).`,
      L,
      doc.page.height - 80,
      { width: W, align: 'center', lineGap: 2 },
    );
    doc.end();
  });
}
