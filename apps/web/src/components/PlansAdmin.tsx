'use client';

import { useEffect, useState } from 'react';
import { api, ApiError } from '@/lib/api';
import { Alert, Button } from './ui';

interface AdminPlan {
  id: string;
  slug: string;
  name: string;
  description: string;
  priceAed: number;
  maxActiveAds: number | null;
  maxTopics: number | null;
  weight: number;
  exclusiveTopic: boolean;
  isActive: boolean;
  subscribers: number;
}

/** Text in the form; empty = unlimited */
type Row = Omit<AdminPlan, 'priceAed' | 'maxActiveAds' | 'maxTopics' | 'weight'> & {
  priceAed: string;
  maxActiveAds: string;
  maxTopics: string;
  weight: string;
};

const toRow = (p: AdminPlan): Row => ({
  ...p,
  priceAed: String(p.priceAed),
  maxActiveAds: p.maxActiveAds == null ? '' : String(p.maxActiveAds),
  maxTopics: p.maxTopics == null ? '' : String(p.maxTopics),
  weight: String(p.weight),
});

/**
 * /admin → Plans: change prices and limits of the monthly ad packages.
 * New prices apply to new plans and switches; current subscribers keep their price until they change plan.
 */
export function PlansAdmin({ token }: { token: string }) {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [saved, setSaved] = useState<Record<string, string>>({});
  const [error, setError] = useState('');
  const [busy, setBusy] = useState<string | null>(null);

  useEffect(() => {
    api<AdminPlan[]>('/ad-plans/admin', { token })
      .then((p) => setRows(p.map(toRow)))
      .catch((e) => setError((e as Error).message));
  }, [token]);

  const set = (id: string, k: keyof Row, v: string | boolean) => {
    setRows((r) => r?.map((x) => (x.id === id ? { ...x, [k]: v } : x)) ?? null);
    setSaved((s) => ({ ...s, [id]: '' }));
  };

  async function save(r: Row) {
    setBusy(r.id);
    setError('');
    try {
      const updated = await api<AdminPlan>(`/ad-plans/${r.id}`, {
        method: 'PATCH',
        token,
        body: {
          name: r.name,
          description: r.description,
          priceAed: Number(r.priceAed),
          maxActiveAds: r.maxActiveAds.trim() === '' ? null : Number(r.maxActiveAds),
          maxTopics: r.maxTopics.trim() === '' ? null : Number(r.maxTopics),
          weight: Number(r.weight),
          isActive: r.isActive,
        },
      });
      setRows((list) => list?.map((x) => (x.id === r.id ? toRow({ ...updated, subscribers: r.subscribers }) : x)) ?? null);
      setSaved((s) => ({ ...s, [r.id]: 'Saved' }));
    } catch (e) {
      setError(`${r.name}: ${e instanceof ApiError ? e.message : 'Could not save'}`);
    }
    setBusy(null);
  }

  if (error && !rows) return <Alert>{error}</Alert>;
  if (!rows) return <p className="muted">Loading…</p>;

  return (
    <div className="plans-admin">
      <p className="muted plans-admin-note">
        Prices are in AED per month, before VAT. A new price applies to new subscribers and plan switches; current subscribers
        keep their price. Leave <strong>Live ads</strong> or <strong>Topics</strong> empty for unlimited.
      </p>
      {error && <Alert>{error}</Alert>}
      <div className="table-wrap">
        <table className="plans-table">
          <thead>
            <tr>
              <th>Plan</th>
              <th>Price (AED)</th>
              <th>Live ads</th>
              <th>Topics</th>
              <th>Share of views</th>
              <th>On sale</th>
              <th>Subscribers</th>
              <th aria-label="Save" />
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id}>
                <td>
                  <input className="input" aria-label="Plan name" value={r.name} onChange={(e) => set(r.id, 'name', e.target.value)} />
                  <input className="input input-sm" aria-label="Description" value={r.description} onChange={(e) => set(r.id, 'description', e.target.value)} />
                  {r.exclusiveTopic && <span className="field-hint">Topic Sponsor: owns 1 topic</span>}
                </td>
                <td>
                  <input className="input num" inputMode="decimal" aria-label="Price" value={r.priceAed} onChange={(e) => set(r.id, 'priceAed', e.target.value.replace(/[^0-9.]/g, ''))} />
                </td>
                <td>
                  <input className="input num" inputMode="numeric" aria-label="Live ads" placeholder="∞" value={r.maxActiveAds} onChange={(e) => set(r.id, 'maxActiveAds', e.target.value.replace(/\D/g, ''))} />
                </td>
                <td>
                  <input
                    className="input num"
                    inputMode="numeric"
                    aria-label="Topics"
                    placeholder="All"
                    value={r.maxTopics}
                    disabled={r.exclusiveTopic}
                    onChange={(e) => set(r.id, 'maxTopics', e.target.value.replace(/\D/g, ''))}
                  />
                </td>
                <td>
                  <span className="weight-input">
                    <input className="input num" inputMode="numeric" aria-label="Share of views" value={r.weight} onChange={(e) => set(r.id, 'weight', e.target.value.replace(/\D/g, ''))} />×
                  </span>
                </td>
                <td>
                  <input type="checkbox" aria-label="On sale" checked={r.isActive} onChange={(e) => set(r.id, 'isActive', e.target.checked)} />
                </td>
                <td className="num">{r.subscribers}</td>
                <td>
                  <Button size="sm" onClick={() => save(r)} disabled={busy === r.id}>
                    {busy === r.id ? 'Saving…' : 'Save'}
                  </Button>
                  {saved[r.id] && <span className="saved-note">✓ {saved[r.id]}</span>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
