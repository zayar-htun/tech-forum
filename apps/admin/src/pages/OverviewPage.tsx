import { useEffect } from 'react';
import { Link } from 'react-router';
import { usePanel } from '../components/Layout';
import { Loading, PageHead } from '../components/ui';
import { aed } from '../lib/format';

/** Home: what needs doing, plus a few numbers. */
export function OverviewPage() {
  const { counts, adsOff, refresh } = usePanel();

  useEffect(() => {
    refresh();
  }, [refresh]);

  if (!counts) return <Loading />;
  const { todo, forum, ads, revenue } = counts;
  const month = new Date(`${revenue.month}-01T00:00:00Z`).toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' });

  const tasks = [
    !adsOff && { to: '/ads', n: todo.pendingAds, one: 'ad to review', many: 'ads to review' },
    !adsOff && { to: '/advertisers', n: todo.pendingAdvertisers, one: 'advertiser application', many: 'advertiser applications' },
    { to: '/lawyers', n: todo.pendingLawyers, one: 'lawyer application', many: 'lawyer applications' },
    !adsOff && { to: '/billing', n: todo.pastDuePlans, one: 'plan with a failed payment', many: 'plans with a failed payment' },
  ].filter((x): x is { to: string; n: number; one: string; many: string } => !!x && x.n > 0);

  return (
    <>
      <PageHead title="Overview" lead="What needs your attention, and how the site is doing." />

      <section className="ap-section">
        <h2 className="ap-h2">To do</h2>
        {tasks.length === 0 ? (
          <p className="ap-done">✓ Nothing waiting. You're all caught up.</p>
        ) : (
          <div className="ap-todo">
            {tasks.map((t) => (
              <Link key={t.to} to={t.to} className="ap-todo-item">
                <strong>{t.n}</strong>
                <span>{t.n === 1 ? t.one : t.many}</span>
                <span aria-hidden>→</span>
              </Link>
            ))}
          </div>
        )}
      </section>

      <section className="ap-section">
        <h2 className="ap-h2">Forum</h2>
        <div className="ap-stats">
          <Stat label="Members" value={forum.users} note={`${forum.newUsersThisMonth} joined this month`} />
          <Stat label="Questions" value={forum.questions} />
          <Stat label="Answers" value={forum.answers} />
          <Stat label="Admins" value={counts.admins} />
        </div>
      </section>

      {!adsOff && (
        <section className="ap-section">
          <h2 className="ap-h2">Advertising · {month}</h2>
          <div className="ap-stats">
            <Stat label="Paid this month" value={aed(revenue.gross)} note="Incl. VAT" />
            <Stat label="Credit notes" value={aed(revenue.credits)} />
            <Stat label="Net" value={aed(revenue.net)} />
            <Stat label="Active plans" value={ads.activePlans} note={`${ads.liveCampaigns} live campaigns`} />
          </div>
        </section>
      )}
    </>
  );
}

function Stat({ label, value, note }: { label: string; value: string | number; note?: string }) {
  return (
    <div className="ap-stat">
      <span className="ap-stat-label">{label}</span>
      <strong className="ap-stat-value">{typeof value === 'number' ? value.toLocaleString('en-US') : value}</strong>
      {note && <span className="ap-stat-note">{note}</span>}
    </div>
  );
}
