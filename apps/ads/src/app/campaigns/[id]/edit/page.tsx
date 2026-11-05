'use client';

import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { CampaignWizard } from '@/components/CampaignWizard';
import { ButtonLink, EmptyState } from '@/components/ui';
import { api } from '@/lib/api';
import { Campaign, CampaignOptions, MyPlan } from '@/lib/types';
import { useApprovedAdvertiser } from '@/lib/use-advertiser';

/** /campaigns/:id/edit — same form, filled in; opens on the Review step */
export default function EditCampaignPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { gate, token } = useApprovedAdvertiser(
    async (t) => {
      const [options, campaign, plan] = await Promise.all([
        api<CampaignOptions>('/campaigns/options', { token: t }),
        api<Campaign>(`/campaigns/${id}`, { token: t }),
        api<MyPlan>('/advertisers/me/plan', { token: t }),
      ]);
      return { options, campaign, plan };
    },
    [id],
  );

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

  const { options, campaign, plan } = gate.data;
  return (
    <>
      <div className="page-head">
        <Link href={`/campaigns/${campaign.id}`} className="back-link">
          ← {campaign.name}
        </Link>
        <h1>Edit ad</h1>
      </div>
      <CampaignWizard
        options={options}
        advertiser={gate.advertiser}
        campaign={campaign}
        plan={plan}
        token={token!}
        onSaved={(c, submitted) => router.push(`/campaigns/${c.id}?saved=${submitted ? 'submitted' : 'draft'}`)}
      />
    </>
  );
}
