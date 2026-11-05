import { BillingAdmin } from '../components/BillingAdmin';
import { usePanel } from '../components/Layout';
import { PlansAdmin } from '../components/PlansAdmin';
import { PageHead } from '../components/ui';

export function PlansPage() {
  const { token } = usePanel();
  return (
    <>
      <PageHead title="Ad plans" lead="Prices and limits of the monthly ad packages." />
      <PlansAdmin token={token} />
    </>
  );
}

export function BillingPage() {
  const { token } = usePanel();
  return (
    <>
      <PageHead title="Billing" lead="Subscriptions, invoices and credit notes. Invoices are made here (not by Stripe); Stripe only charges the saved card." />
      <BillingAdmin token={token} />
    </>
  );
}
