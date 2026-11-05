'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { CampaignWizard } from '@/components/CampaignWizard';
import { ButtonLink, EmptyState } from '@/components/ui';
import { api } from '@/lib/api';
import { CampaignOptions, MyPlan } from '@/lib/types';
import { useApprovedAdvertiser } from '@/lib/use-advertiser';

/** /campaigns/new — the Create ad form */
export default function NewCampaignPage() {
  const router = useRouter();
  const { gate, token } = useApprovedAdvertiser(async (t) => {
    const [options, plan] = await Promise.all([
      api<CampaignOptions>('/campaigns/options', { token: t }),
      api<MyPlan>('/advertisers/me/plan', { token: t }),
    ]);
    return { options, plan };
  });

  if (gate.kind === 'loading') return <p className="muted">Loading…</p>;
  if (gate.kind === 'blocked') {
    return (
      <EmptyState title={gate.title}>
        <p className="muted">{gate.text}</p>
        <ButtonLink href="/" variant="secondary">
          Back to Ads Manager
        </ButtonLink>
      </EmptyState>
    );
  }

  return (
    <>
      <div className="page-head">
        <Link href="/" className="back-link">
          ← Ads Manager
        </Link>
        <h1>Create ad</h1>
      </div>
      <CampaignWizard
        options={gate.data.options}
        plan={gate.data.plan}
        advertiser={gate.advertiser}
        token={token!}
        onSaved={(c, submitted) => router.push(`/campaigns/${c.id}?saved=${submitted ? 'submitted' : 'draft'}`)}
      />
    </>
  );
}
