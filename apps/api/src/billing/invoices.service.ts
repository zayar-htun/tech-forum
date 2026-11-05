import { ConflictException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service';
import { MailService } from '../mail/mail.service';
import { AdvertiserProfile, Invoice } from '../models';
import { VAT_PERCENT } from './billing-rules';
import { InvoiceLine, PdfInvoice, renderInvoicePdf } from './invoice-pdf';
import { CREDIT_NOTE_PREFIX, INVOICE_PREFIX, Party, seller } from './seller';

const ADS = (process.env.ADS_ORIGIN ?? 'http://localhost:3001').replace(/\/$/, '');

/** 2 decimals, avoiding 0.1 + 0.2 problems */
export const round2 = (n: number) => Math.round(n * 100) / 100;

/** "3 Nov 2026" in UAE time */
export const shortDay = (d: Date) => d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Dubai' });

type InvoiceWithCredit = Invoice & { creditFor?: { number: string | null } | null };

/**
 * LegalForum's own tax invoices and credit notes.
 *
 *   createOpen()  → an unpaid invoice (no number yet), lines + VAT worked out
 *   markPaid()    → gives the next number (INV-2026-00001…), saves the payment, emails the PDF
 *   creditNote()  → a numbered credit note (CN-2026-…) that cancels a paid invoice
 *   void()        → an unpaid invoice that will never be paid
 */
@Injectable()
export class InvoicesService {
  private readonly logger = new Logger('Invoices');

  constructor(
    private prisma: PrismaService,
    private mail: MailService,
  ) {}

  buyerOf(adv: AdvertiserProfile): Party {
    return { name: adv.companyName, address: adv.billingAddress ?? '', trn: adv.vatNumber, email: adv.billingEmail, phone: adv.contactPhone };
  }

  /** An unpaid invoice. Amounts are before VAT; VAT is added on top. */
  async createOpen(
    adv: AdvertiserProfile,
    input: {
      reason: 'plan_start' | 'renewal' | 'upgrade' | 'manual';
      lines: { description: string; quantity?: number; unitAed: number }[];
      subscriptionId?: string | null;
      periodStart?: Date | null;
      periodEnd?: Date | null;
      meta?: Record<string, unknown>;
    },
  ) {
    const lines: InvoiceLine[] = input.lines.map((l) => {
      const quantity = l.quantity ?? 1;
      return { description: l.description, quantity, unitAed: round2(l.unitAed), amountAed: round2(l.unitAed * quantity) };
    });
    const subtotal = round2(lines.reduce((s, l) => s + l.amountAed, 0));
    const vatAmount = round2((subtotal * VAT_PERCENT) / 100);
    return this.prisma.invoice.create({
      data: {
        type: 'invoice',
        status: 'open',
        advertiserId: adv.id,
        subscriptionId: input.subscriptionId ?? null,
        reason: input.reason,
        periodStart: input.periodStart ?? null,
        periodEnd: input.periodEnd ?? null,
        seller: { ...seller() },
        buyer: { ...this.buyerOf(adv) },
        lines: lines as unknown as object[],
        meta: (input.meta ?? {}) as object,
        subtotal,
        vatRate: VAT_PERCENT,
        vatAmount,
        total: round2(subtotal + vatAmount),
      },
    });
  }

  /**
   * Payment succeeded: number the invoice and email it. Safe to call twice
   * (webhook + page): returns fresh=false the second time.
   */
  async markPaid(invoiceId: string, payment: { paymentIntentId: string; paidWith: string | null }) {
    const result = await this.prisma.$transaction(async (tx) => {
      // Only one caller can move it from "open" to "paid" (the page and the webhook may arrive together)
      const won = await tx.invoice.updateMany({
        where: { id: invoiceId, status: 'open' },
        data: { status: 'paid', issueDate: new Date(), paidAt: new Date(), paidWith: payment.paidWith, stripePaymentIntentId: payment.paymentIntentId, lastError: null },
      });
      if (won.count === 0) {
        const inv = await tx.invoice.findUnique({ where: { id: invoiceId } });
        if (!inv) throw new NotFoundException('Invoice not found');
        return { inv, fresh: false };
      }
      const number = await this.nextNumber(tx, INVOICE_PREFIX, new Date());
      return { inv: await tx.invoice.update({ where: { id: invoiceId }, data: { number } }), fresh: true };
    });
    if (result.fresh) {
      this.logger.log(`${result.inv.number} paid: AED ${Number(result.inv.total).toFixed(2)}`);
      this.email(result.inv.id).catch((e) => this.logger.error(`Email for ${result.inv.number} failed: ${(e as Error).message}`));
    }
    return result;
  }

  /** A charge attempt failed: keep the invoice open and remember why. */
  async markFailed(invoiceId: string, error: string) {
    await this.prisma.invoice.update({ where: { id: invoiceId }, data: { attempts: { increment: 1 }, lastError: error.slice(0, 300) } });
  }

  async void(invoiceId: string, why?: string) {
    const inv = await this.prisma.invoice.findUnique({ where: { id: invoiceId } });
    if (!inv) throw new NotFoundException('Invoice not found');
    if (inv.status !== 'open') throw new ConflictException('Only an unpaid invoice can be voided');
    return this.prisma.invoice.update({ where: { id: inv.id }, data: { status: 'void', voidedAt: new Date(), lastError: why ?? inv.lastError } });
  }

  /**
   * Full credit note for a paid invoice (UAE "Tax Credit Note").
   * The refund itself (if any) is done by the caller with Stripe; pass its id.
   */
  async creditNote(invoiceId: string, reason: string, refundId: string | null) {
    const created = await this.prisma.$transaction(async (tx) => {
      const inv = await tx.invoice.findUnique({ where: { id: invoiceId } });
      if (!inv || inv.type !== 'invoice') throw new NotFoundException('Invoice not found');
      const won = await tx.invoice.updateMany({ where: { id: inv.id, status: 'paid' }, data: { status: 'credited', stripeRefundId: refundId } });
      if (won.count === 0) throw new ConflictException('Only a paid invoice can be credited');
      const number = await this.nextNumber(tx, CREDIT_NOTE_PREFIX, new Date());
      const cn = await tx.invoice.create({
        data: {
          type: 'credit_note',
          status: 'issued',
          number,
          advertiserId: inv.advertiserId,
          subscriptionId: inv.subscriptionId,
          creditForId: inv.id,
          reason: 'credit',
          periodStart: inv.periodStart,
          periodEnd: inv.periodEnd,
          seller: inv.seller as object,
          buyer: inv.buyer as object,
          lines: inv.lines as object[],
          meta: { note: reason },
          subtotal: inv.subtotal,
          vatRate: inv.vatRate,
          vatAmount: inv.vatAmount,
          total: inv.total,
          stripeRefundId: refundId,
          paidAt: refundId ? new Date() : null,
        },
      });
      return cn;
    });
    this.email(created.id).catch((e) => this.logger.error(`Email for ${created.number} failed: ${(e as Error).message}`));
    return created;
  }

  // ---------- reading ----------

  async forAdvertiser(advertiserId: string) {
    const rows = await this.prisma.invoice.findMany({
      where: { advertiserId, OR: [{ status: { not: 'void' } }, { attempts: { gt: 0 } }] },
      include: { creditFor: { select: { number: true } } },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
    return rows.map((i) => this.view(i));
  }

  async adminList(filter: { status?: string; type?: string; q?: string }) {
    const rows = await this.prisma.invoice.findMany({
      where: {
        ...(filter.status ? { status: filter.status as Invoice['status'] } : {}),
        ...(filter.type ? { type: filter.type as Invoice['type'] } : {}),
        ...(filter.q
          ? { OR: [{ number: { contains: filter.q, mode: 'insensitive' } }, { advertiser: { companyName: { contains: filter.q, mode: 'insensitive' } } }] }
          : {}),
      },
      include: { creditFor: { select: { number: true } }, advertiser: { select: { companyName: true, userId: true } } },
      orderBy: { createdAt: 'desc' },
      take: 200,
    });
    return rows.map((i) => ({ ...this.view(i), company: i.advertiser.companyName, attempts: i.attempts, lastError: i.lastError, refunded: !!i.stripeRefundId }));
  }

  /** PDF bytes + a file name */
  async pdf(invoiceId: string, advertiserId?: string) {
    const inv = await this.prisma.invoice.findUnique({ where: { id: invoiceId }, include: { creditFor: { select: { number: true } } } });
    if (!inv || (advertiserId && inv.advertiserId !== advertiserId)) throw new NotFoundException('Invoice not found');
    const file = await renderInvoicePdf(this.pdfData(inv));
    return { file, name: `${inv.number ?? `draft-${inv.id.slice(0, 8)}`}.pdf` };
  }

  /** Email the PDF to the advertiser's billing email */
  async email(invoiceId: string) {
    const inv = await this.prisma.invoice.findUnique({ where: { id: invoiceId }, include: { creditFor: { select: { number: true } } } });
    if (!inv || !inv.number) return;
    const buyer = inv.buyer as unknown as Party;
    const sell = inv.seller as unknown as Party;
    const isCN = inv.type === 'credit_note';
    const total = `AED ${Number(inv.total).toLocaleString('en-US', { minimumFractionDigits: 2 })}`;
    const what = isCN ? `credit note ${inv.number} (for invoice ${inv.creditFor?.number ?? ''})` : `tax invoice ${inv.number}`;
    const { file, name } = await this.pdf(inv.id);
    await this.mail.send({
      to: buyer.email,
      subject: `${sell.name}: ${isCN ? 'credit note' : 'tax invoice'} ${inv.number}`,
      text:
        `Hello ${buyer.name},\n\nAttached is your ${what} for ${total}.` +
        `${isCN && inv.stripeRefundId ? '\nThe amount has been refunded to your card (5–10 working days).' : ''}` +
        `\n\nAll invoices: ${ADS}/billing\n\n${sell.name}${sell.trn ? ` · TRN ${sell.trn}` : ''}`,
      html: `
<div style="font-family:Arial,sans-serif;max-width:560px;margin:auto;padding:24px;color:#141b2d">
  <h2 style="color:#14213d;margin:0 0 8px">${isCN ? 'Credit note' : 'Tax invoice'} ${inv.number}</h2>
  <p>Hello ${escapeHtml(buyer.name)},</p>
  <p>Attached is your ${escapeHtml(what)} for <strong>${total}</strong>.</p>
  ${isCN && inv.stripeRefundId ? '<p>The amount has been refunded to your card. It can take 5–10 working days to appear.</p>' : ''}
  <p><a href="${ADS}/billing" style="color:#14213d">See all invoices</a></p>
  <p style="color:#5b6578;font-size:13px">${escapeHtml(sell.name)}${sell.trn ? ` · TRN ${escapeHtml(sell.trn)}` : ''}</p>
</div>`,
      attachments: [{ filename: name, content: file, contentType: 'application/pdf' }],
    });
    await this.prisma.invoice.update({ where: { id: inv.id }, data: { emailedAt: new Date() } });
  }

  // ---------- helpers ----------

  /** Next number in a yearly series, inside the caller's transaction: INV-2026-00001 */
  private async nextNumber(tx: Parameters<Parameters<PrismaService['$transaction']>[0]>[0], prefix: string, when: Date) {
    const year = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Dubai', year: 'numeric' }).format(when);
    const key = `${prefix}-${year}`;
    // the row lock on the counter makes two payments at the same moment get different numbers
    const counter = await tx.invoiceCounter.upsert({ where: { key }, create: { key, last: 1 }, update: { last: { increment: 1 } } });
    return `${key}-${String(counter.last).padStart(5, '0')}`;
  }

  private pdfData(inv: InvoiceWithCredit): PdfInvoice {
    return {
      type: inv.type,
      number: inv.number,
      status: inv.status,
      issueDate: inv.issueDate,
      periodStart: inv.periodStart,
      periodEnd: inv.periodEnd,
      seller: inv.seller as unknown as Party,
      buyer: inv.buyer as unknown as Party,
      lines: inv.lines as unknown as InvoiceLine[],
      subtotal: Number(inv.subtotal),
      vatRate: Number(inv.vatRate),
      vatAmount: Number(inv.vatAmount),
      total: Number(inv.total),
      paidAt: inv.paidAt,
      paidWith: inv.paidWith,
      creditForNumber: inv.creditFor?.number ?? null,
      note: (inv.meta as { note?: string } | null)?.note ?? null,
      refunded: !!inv.stripeRefundId,
    };
  }

  view(i: InvoiceWithCredit) {
    const lines = i.lines as unknown as InvoiceLine[];
    return {
      id: i.id,
      number: i.number,
      type: i.type,
      status: i.status,
      reason: i.reason,
      description: lines[0]?.description ?? '',
      issueDate: i.issueDate,
      periodStart: i.periodStart,
      periodEnd: i.periodEnd,
      subtotal: Number(i.subtotal),
      vatAmount: Number(i.vatAmount),
      total: Number(i.total),
      paidAt: i.paidAt,
      paidWith: i.paidWith,
      creditFor: i.creditFor?.number ?? null,
      failed: i.status === 'open' && i.attempts > 0,
      lastError: i.status === 'open' ? i.lastError : null,
    };
  }
}

const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
