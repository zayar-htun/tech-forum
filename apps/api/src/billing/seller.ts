// Your company details, printed on every invoice and credit note. Set them in .env.

export interface Party {
  name: string;
  address: string;
  trn: string | null;
  email: string;
  phone?: string | null;
}

export function seller(): Party {
  return {
    name: process.env.SELLER_NAME || 'LegalForum FZ-LLC',
    address: process.env.SELLER_ADDRESS || 'Office address, Dubai, United Arab Emirates',
    trn: process.env.SELLER_TRN || null,
    email: process.env.SELLER_EMAIL || 'billing@yourdomain.com',
    phone: process.env.SELLER_PHONE || null,
  };
}

/** INV-2026-00001 / CN-2026-00001 */
export const INVOICE_PREFIX = process.env.INVOICE_PREFIX || 'INV';
export const CREDIT_NOTE_PREFIX = process.env.CREDIT_NOTE_PREFIX || 'CN';
