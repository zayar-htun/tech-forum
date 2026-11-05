'use client';

import { FormEvent, useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { Advertiser } from '@/lib/types';
import { Alert, Button, Field, Input, Select, Textarea } from './ui';

const AUTHORITIES = [
  'Dubai Department of Economy and Tourism (DET)',
  'Abu Dhabi Department of Economic Development (ADDED)',
  'Sharjah Economic Development Department (SEDD)',
  'Ajman Department of Economic Development',
  'Ras Al Khaimah Economic Zone (RAKEZ)',
  'Dubai Multi Commodities Centre (DMCC)',
  'Dubai International Financial Centre (DIFC)',
  'Abu Dhabi Global Market (ADGM)',
];

interface Options {
  businessTypes: Record<string, string>;
  monthlyBudgets: Record<string, string>;
}

/** The advertiser application: company, contact person, billing, plans. */
export function ApplyForm({
  token,
  previous,
  onDone,
  onCancel,
}: {
  token: string;
  previous: Advertiser | null;
  onDone: (a: Advertiser) => void;
  onCancel: () => void;
}) {
  const [options, setOptions] = useState<Options | null>(null);
  const [form, setForm] = useState({
    companyName: previous?.companyName ?? '',
    businessType: previous?.businessType ?? '',
    website: previous?.website ?? '',
    tradeLicenseNumber: previous?.tradeLicenseNumber ?? '',
    tradeLicenseAuthority: previous?.tradeLicenseAuthority ?? '',
    contactName: previous?.contactName ?? '',
    contactTitle: previous?.contactTitle ?? '',
    contactPhone: previous?.contactPhone ?? '',
    billingEmail: previous?.billingEmail ?? '',
    billingAddress: previous?.billingAddress ?? '',
    vatNumber: previous?.vatNumber ?? '',
    monthlyBudget: previous?.monthlyBudget ?? '',
    message: previous?.message ?? '',
  });
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    api<Options>('/advertisers/options').then(setOptions).catch(() => {});
  }, []);

  const set = (k: keyof typeof form) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [k]: e.target.value }));

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const body = Object.fromEntries(Object.entries(form).filter(([, v]) => v.trim() !== ''));
      onDone(await api<Advertiser>('/advertisers/me/application', { method: 'POST', body, token }));
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  return (
    <form className="form-panel form adv-form" onSubmit={submit}>
      <fieldset>
        <legend>Your company</legend>
        <Field label="Company name" htmlFor="c-name" hint="As written on your trade licence.">
          <Input id="c-name" value={form.companyName} onChange={set('companyName')} required minLength={2} maxLength={120} autoComplete="organization" />
        </Field>
        <div className="grid-2">
          <Field label="Business type" htmlFor="c-type">
            <Select id="c-type" value={form.businessType} onChange={set('businessType')} required>
              <option value="">Choose…</option>
              {options &&
                Object.entries(options.businessTypes).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
            </Select>
          </Field>
          <Field label="Website (optional)" htmlFor="c-web">
            <Input id="c-web" value={form.website} onChange={set('website')} placeholder="www.example.ae" maxLength={200} autoComplete="url" />
          </Field>
        </div>
        <div className="grid-2">
          <Field label="Trade licence number" htmlFor="c-lic">
            <Input id="c-lic" value={form.tradeLicenseNumber} onChange={set('tradeLicenseNumber')} required minLength={2} maxLength={60} />
          </Field>
          <Field label="Issued by" htmlFor="c-auth">
            <Input id="c-auth" list="licence-authorities" value={form.tradeLicenseAuthority} onChange={set('tradeLicenseAuthority')} placeholder="Dubai DET" required minLength={2} maxLength={120} />
            <datalist id="licence-authorities">
              {AUTHORITIES.map((a) => (
                <option key={a} value={a} />
              ))}
            </datalist>
          </Field>
        </div>
      </fieldset>

      <fieldset>
        <legend>Contact person</legend>
        <p className="field-hint">We call this person to verify your business. Their details are never shown publicly.</p>
        <div className="grid-2">
          <Field label="Full name" htmlFor="p-name">
            <Input id="p-name" value={form.contactName} onChange={set('contactName')} required minLength={2} maxLength={80} autoComplete="name" />
          </Field>
          <Field label="Job title (optional)" htmlFor="p-title">
            <Input id="p-title" value={form.contactTitle} onChange={set('contactTitle')} maxLength={80} autoComplete="organization-title" />
          </Field>
        </div>
        <Field label="Phone number" htmlFor="p-phone">
          <Input id="p-phone" type="tel" value={form.contactPhone} onChange={set('contactPhone')} placeholder="+971 50 123 4567" required autoComplete="tel" />
        </Field>
      </fieldset>

      <fieldset>
        <legend>Billing</legend>
        <div className="grid-2">
          <Field label="Billing email" htmlFor="b-email" hint="Invoices and receipts go here.">
            <Input id="b-email" type="email" value={form.billingEmail} onChange={set('billingEmail')} required autoComplete="email" />
          </Field>
          <Field label="VAT TRN (optional)" htmlFor="b-trn" hint="15 digits, if your company is VAT registered.">
            <Input id="b-trn" value={form.vatNumber} onChange={set('vatNumber')} inputMode="numeric" maxLength={20} />
          </Field>
        </div>
        <Field label="Billing address (optional)" htmlFor="b-addr">
          <Input id="b-addr" value={form.billingAddress} onChange={set('billingAddress')} maxLength={300} autoComplete="street-address" />
        </Field>
      </fieldset>

      <fieldset>
        <legend>Your plans</legend>
        <Field label="Expected monthly spend (optional)" htmlFor="m-budget">
          <Select id="m-budget" value={form.monthlyBudget} onChange={set('monthlyBudget')}>
            <option value="">Not sure yet</option>
            {options &&
              Object.entries(options.monthlyBudgets).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
          </Select>
        </Field>
        <Field label="What would you like to advertise? (optional)" htmlFor="m-msg">
          <Textarea id="m-msg" rows={3} value={form.message} onChange={set('message')} maxLength={1000} placeholder="e.g. rental listings in Dubai Marina, company setup packages…" />
        </Field>
      </fieldset>

      <label className="checkbox">
        <input type="checkbox" className="check" checked={confirm} onChange={(e) => setConfirm(e.target.checked)} required />
        I confirm I&apos;m allowed to act for this company and the details are correct.
      </label>

      {error && <Alert>{error}</Alert>}

      <div className="form-actions">
        <Button type="submit" disabled={busy || !confirm}>
          {busy ? 'Sending…' : 'Send application'}
        </Button>
        <Button type="button" variant="ghost" onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </form>
  );
}
