import { ReactNode, useId, useState } from 'react';
import { Badge, Button, Textarea } from './ui';

/** One application / ad waiting for a decision: details, a call button, Approve or Reject with a reason. */
export function ReviewCard({
  title,
  subtitle,
  phone,
  rows,
  body,
  approveLabel = 'Approve',
  rejectLabel = 'Reject application',
  reasonHint = "e.g. The trade licence number doesn't match the company name.",
  onApprove,
  onReject,
}: {
  title: string;
  subtitle: string;
  phone: string;
  rows: [string, ReactNode][];
  body?: ReactNode;
  approveLabel?: string;
  rejectLabel?: string;
  reasonHint?: string;
  onApprove: () => Promise<void>;
  onReject: (reason: string) => Promise<void>;
}) {
  const id = useId();
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    try {
      await fn();
    } finally {
      setBusy(false);
    }
  };

  return (
    <article className="review-card">
      <header className="review-head">
        <div>
          <h2>{title}</h2>
          <p className="muted">{subtitle}</p>
        </div>
        <Badge tone="pending">Waiting for review</Badge>
      </header>

      {phone && (
        <a className="review-call" href={`tel:${phone.replace(/[ -]/g, '')}`}>
          <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2" />
          </svg>
          Call {phone}
        </a>
      )}

      {body}
      {rows.length > 0 && (
        <dl className="review-rows">
          {rows.map(([k, v]) => (
            <div key={k}>
              <dt>{k}</dt>
              <dd>{v}</dd>
            </div>
          ))}
        </dl>
      )}

      {rejecting ? (
        <div className="review-reject">
          <label className="field-label" htmlFor={id}>
            Reason (they will see this)
          </label>
          <Textarea id={id} rows={2} value={reason} onChange={(e) => setReason(e.target.value)} placeholder={reasonHint} maxLength={300} />
          <div className="form-actions">
            <Button variant="secondary" disabled={busy || reason.trim().length < 3} onClick={() => run(() => onReject(reason.trim()))}>
              {busy ? 'Saving…' : rejectLabel}
            </Button>
            <Button variant="ghost" onClick={() => setRejecting(false)}>
              Cancel
            </Button>
          </div>
        </div>
      ) : (
        <div className="form-actions">
          <Button disabled={busy} onClick={() => run(onApprove)}>
            {busy ? 'Saving…' : approveLabel}
          </Button>
          <Button variant="ghost" onClick={() => setRejecting(true)}>
            Reject…
          </Button>
        </div>
      )}
    </article>
  );
}
