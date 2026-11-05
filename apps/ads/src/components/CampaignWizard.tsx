'use client';

import { useMemo, useState } from 'react';
import { api, ApiError } from '@/lib/api';
import { domainOf, ymdLabel } from '@/lib/campaign-format';
import { aed } from '@/lib/format';
import { Advertiser, Campaign, CampaignInput, CampaignOptions, MyPlan, Objective, Placement } from '@/lib/types';
import { AdPreview } from './AdPreview';
import { ImageUpload } from './ImageUpload';
import { Alert, Button, Field, Input, Select, Textarea } from './ui';

/** Step names. With monthly plans there are no bids or budgets, so step 3 is just the dates. */
const stepsFor = (plans: boolean) => ['Goal', 'Audience', plans ? 'Schedule' : 'Budget', 'Ad', 'Review'];

/** Form state: numbers are kept as text while typing */
interface Form {
  name: string;
  objective: Objective;
  bid: string;
  dailyBudget: string;
  useTotal: boolean;
  totalBudget: string;
  startDate: string;
  useEnd: boolean;
  endDate: string;
  targetCategories: string[];
  targetEmirates: string[];
  targetLanguages: ('en' | 'ar')[];
  placements: Placement[];
  businessName: string;
  headline: string;
  text: string;
  linkUrl: string;
  cta: string;
  image: { key: string | null; url: string | null };
  logo: { key: string | null; url: string | null };
}

type Errors = Partial<Record<keyof Form, string>>;

function initialForm(o: CampaignOptions, adv: Advertiser, c?: Campaign | null): Form {
  if (c) {
    return {
      name: c.name,
      objective: c.objective,
      bid: String(c.bid),
      dailyBudget: String(c.dailyBudget),
      useTotal: c.totalBudget != null,
      totalBudget: c.totalBudget != null ? String(c.totalBudget) : '',
      startDate: c.startDate < o.today && c.status === 'draft' ? o.today : c.startDate,
      useEnd: !!c.endDate,
      endDate: c.endDate ?? '',
      targetCategories: c.targetCategories,
      targetEmirates: c.targetEmirates,
      targetLanguages: c.targetLanguages,
      placements: c.placements,
      businessName: c.ad?.businessName ?? adv.companyName,
      headline: c.ad?.headline ?? '',
      text: c.ad?.text ?? '',
      linkUrl: c.ad?.linkUrl ?? adv.website ?? 'https://',
      cta: c.ad?.cta ?? 'learn_more',
      image: { key: c.ad?.imageKey ?? null, url: c.ad?.imageUrl ?? null },
      logo: { key: c.ad?.logoKey ?? null, url: c.ad?.logoUrl ?? null },
    };
  }
  const traffic = o.objectives.find((x) => x.value === 'traffic')!;
  return {
    name: '',
    objective: 'traffic',
    bid: String(traffic.suggestedBid),
    dailyBudget: '100',
    useTotal: false,
    totalBudget: '',
    startDate: o.today,
    useEnd: false,
    endDate: '',
    targetCategories: [],
    targetEmirates: [],
    targetLanguages: [],
    placements: ['question_list_inline', 'question_page'],
    businessName: adv.companyName.slice(0, o.limits.businessName),
    headline: '',
    text: '',
    linkUrl: adv.website && /^https:\/\//.test(adv.website) ? adv.website : 'https://',
    cta: 'learn_more',
    image: { key: null, url: null },
    logo: { key: null, url: null },
  };
}

const num = (s: string) => (s.trim() === '' ? NaN : Number(s));
const isHttps = (s: string) => {
  try {
    const u = new URL(s.trim());
    return u.protocol === 'https:' && u.hostname.includes('.');
  } catch {
    return false;
  }
};

/** Checks one step. Returns field → message. */
function validate(step: number, f: Form, o: CampaignOptions, plan?: MyPlan | null): Errors {
  const e: Errors = {};
  const obj = o.objectives.find((x) => x.value === f.objective)!;
  const plans = o.billing !== 'wallet'; // monthly plans: no goal, bid or budget
  const sub = plan?.subscription?.status === 'active' ? plan.subscription : null;
  if (step === 0) {
    if (f.name.trim().length < 3) e.name = 'Give your campaign a name (at least 3 characters).';
  }
  if (step === 1) {
    if (f.placements.length === 0) e.placements = 'Choose at least one place to show your ad.';
    const max = sub && !sub.plan.exclusiveTopic ? sub.plan.maxTopics : null;
    if (max != null && (f.targetCategories.length === 0 || f.targetCategories.length > max)) {
      e.targetCategories = `Your ${sub!.plan.name} plan covers up to ${max} topic${max === 1 ? '' : 's'}: choose ${max === 1 ? 'one' : `1 to ${max}`}.`;
    }
  }
  if (step === 2 && !plans) {
    const daily = num(f.dailyBudget);
    const bid = num(f.bid);
    if (!(daily >= o.minDailyBudget)) e.dailyBudget = `The minimum daily budget is AED ${o.minDailyBudget}.`;
    else if (daily > o.maxDailyBudget) e.dailyBudget = `The maximum daily budget is AED ${o.maxDailyBudget.toLocaleString('en-US')}.`;
    if (!(bid >= obj.minBid)) e.bid = `The minimum is AED ${obj.minBid.toFixed(2)}.`;
    else if (bid > o.maxBid) e.bid = `The maximum is AED ${o.maxBid}.`;
    if (f.useTotal && !(num(f.totalBudget) >= daily)) e.totalBudget = 'The total budget must be at least the daily budget.';
  }
  if (step === 2) {
    if (!f.startDate) e.startDate = 'Choose a start date.';
    if (f.useEnd && (!f.endDate || f.endDate < f.startDate)) e.endDate = 'The end date must be on or after the start date.';
  }
  if (step === 3) {
    if (f.businessName.trim().length < 2) e.businessName = 'Enter your business name.';
    if (f.headline.trim().length < 5) e.headline = 'Write a headline (at least 5 characters).';
    if (!isHttps(f.linkUrl)) e.linkUrl = 'Enter the full website link, starting with https://';
  }
  return e;
}

/**
 * Create / edit an ad in 5 steps, with a live preview beside the form
 * (like Quora's Ads Manager): Goal → Audience → Budget → Ad → Review.
 */
export function CampaignWizard({
  options: o,
  advertiser,
  campaign,
  plan,
  token,
  onSaved,
}: {
  options: CampaignOptions;
  advertiser: Advertiser;
  campaign?: Campaign | null;
  /** the advertiser's monthly plan (plans mode) */
  plan?: MyPlan | null;
  token: string;
  onSaved: (c: Campaign, submitted: boolean) => void;
}) {
  const plans = o.billing !== 'wallet'; // monthly plans: no goal, bid or budget
  const sub = plan?.subscription?.status === 'active' ? plan.subscription : null;
  const sponsorTopic = sub?.plan.exclusiveTopic ? sub.sponsorTopic : null;
  const maxTopics = sub && !sub.plan.exclusiveTopic ? sub.plan.maxTopics : null;
  const STEPS = stepsFor(plans);
  const [f, setF] = useState<Form>(() => {
    const start = initialForm(o, advertiser, campaign);
    // a Topic Sponsor's ads always target their own topic
    return sponsorTopic ? { ...start, targetCategories: [sponsorTopic] } : start;
  });
  const [step, setStep] = useState(campaign ? 4 : 0);
  const [errors, setErrors] = useState<Errors>({});
  const [busy, setBusy] = useState<'draft' | 'submit' | null>(null);
  const [serverError, setServerError] = useState('');

  const set = <K extends keyof Form>(k: K, v: Form[K]) => {
    setF((x) => ({ ...x, [k]: v }));
    setErrors((e) => ({ ...e, [k]: undefined }));
  };
  const obj = o.objectives.find((x) => x.value === f.objective)!;
  const ctaLabel = o.ctas.find((c) => c.value === f.cta)?.label ?? 'Learn more';
  const canDraft = !campaign || campaign.status === 'draft' || campaign.status === 'rejected';
  // this campaign already counts if it's in review or running
  const countsAlready = !!campaign && (campaign.status === 'pending_review' || campaign.status === 'active');
  const atLimit = !!sub && sub.plan.maxActiveAds != null && plan!.liveAds - (countsAlready ? 1 : 0) >= sub.plan.maxActiveAds;

  const preview = useMemo(
    () => ({ businessName: f.businessName, headline: f.headline, text: f.text, linkUrl: f.linkUrl, ctaLabel, imageUrl: f.image.url, logoUrl: f.logo.url }),
    [f.businessName, f.headline, f.text, f.linkUrl, ctaLabel, f.image.url, f.logo.url],
  );

  function go(to: number) {
    // moving forward checks every step in between
    for (let s = step; s < to; s++) {
      const e = validate(s, f, o, plan);
      if (Object.keys(e).length) {
        setErrors(e);
        setStep(s);
        return;
      }
    }
    setErrors({});
    setStep(to);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function chooseObjective(v: Objective) {
    const next = o.objectives.find((x) => x.value === v)!;
    setF((x) => ({ ...x, objective: v, bid: x.objective === v ? x.bid : String(next.suggestedBid) }));
  }

  const toggle = <T extends string>(list: T[], v: T) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);

  async function save(submit: boolean) {
    for (let s = 0; s < 4; s++) {
      const e = validate(s, f, o, plan);
      if (Object.keys(e).length) {
        setErrors(e);
        setStep(s);
        return;
      }
    }
    setBusy(submit ? 'submit' : 'draft');
    setServerError('');
    const body: CampaignInput = {
      name: f.name.trim(),
      // goal, bid and budget only exist with pay-per-click; monthly plans pay for everything
      ...(plans
        ? {}
        : { objective: f.objective, bid: num(f.bid), dailyBudget: num(f.dailyBudget), totalBudget: f.useTotal ? num(f.totalBudget) : null }),
      startDate: f.startDate,
      endDate: f.useEnd ? f.endDate : null,
      targetCategories: f.targetCategories,
      targetEmirates: f.targetEmirates,
      targetLanguages: f.targetLanguages,
      placements: f.placements,
      ad: {
        businessName: f.businessName.trim(),
        headline: f.headline.trim(),
        text: f.text.trim(),
        linkUrl: f.linkUrl.trim(),
        cta: f.cta,
        imageKey: f.image.key,
        logoKey: f.logo.key,
      },
      submit,
    };
    try {
      const saved = await api<Campaign>(campaign ? `/campaigns/${campaign.id}` : '/campaigns', {
        method: campaign ? 'PUT' : 'POST',
        token,
        body,
      });
      onSaved(saved, submit || !canDraft);
    } catch (e) {
      setServerError(e instanceof ApiError ? e.message : 'Could not save. Please try again.');
      setBusy(null);
    }
  }

  // ---- estimates for the budget step ----
  const daily = num(f.dailyBudget);
  const bid = num(f.bid);
  const perDay = daily > 0 && bid > 0 ? (f.objective === 'traffic' ? Math.floor(daily / bid) : Math.floor((daily / bid) * 1000)) : 0;

  const catNames = (slugs: string[]) => (slugs.length ? slugs.map((s) => o.categories.find((c) => c.slug === s)?.name ?? s).join(', ') : 'All topics');
  const emirateNames = (v: string[]) => (v.length ? v.map((s) => o.emirates.find((e) => e.value === s)?.label ?? s).join(', ') : 'All of the UAE');
  const langNames = (v: string[]) => (v.length ? v.map((s) => o.languages.find((l) => l.value === s)?.label ?? s).join(', ') : 'Any language');
  const placeNames = (v: string[]) => v.map((s) => o.placements.find((p) => p.value === s)?.label ?? s).join(', ');

  return (
    <div className="wizard">
      <ol className="stepper" aria-label="Steps">
        {STEPS.map((s, i) => (
          <li key={s} className={i === step ? 'is-current' : i < step ? 'is-done' : ''}>
            <button type="button" onClick={() => (i < step ? (setErrors({}), setStep(i)) : go(i))} aria-current={i === step ? 'step' : undefined}>
              <span className="step-num">{i < step ? '✓' : i + 1}</span>
              <span className="step-name">{s}</span>
            </button>
          </li>
        ))}
      </ol>

      <div className="wizard-body">
        <div className="panel wizard-form">
          {/* ---------------- 1. Goal ---------------- */}
          {step === 0 && (
            <>
              <h2>{plans ? 'Name your campaign' : <>What&apos;s your goal?</>}</h2>
              {!plans && (
              <div className="choice-cards" role="radiogroup" aria-label="Goal">
                {o.objectives.map((x) => (
                  <button
                    type="button"
                    role="radio"
                    aria-checked={f.objective === x.value}
                    key={x.value}
                    className={`choice-card ${f.objective === x.value ? 'is-on' : ''}`}
                    onClick={() => chooseObjective(x.value)}
                  >
                    <span className="choice-icon" aria-hidden>
                      {x.value === 'traffic' ? (
                        <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                          <path d="M4 4l7 17 2.5-7.5L21 11z" />
                        </svg>
                      ) : (
                        <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                          <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z" />
                          <circle cx="12" cy="12" r="3" />
                        </svg>
                      )}
                    </span>
                    <strong>{x.label}</strong>
                    <span>{x.description}</span>
                  </button>
                ))}
              </div>
              )}
              <Field label="Campaign name" htmlFor="c-name" hint="Only you see this, e.g. “Property ads, December”." count={`${f.name.length}/${o.limits.name}`}>
                <Input id="c-name" value={f.name} maxLength={o.limits.name} onChange={(e) => set('name', e.target.value)} />
              </Field>
              {errors.name && <p className="field-error">{errors.name}</p>}
            </>
          )}

          {/* ---------------- 2. Audience ---------------- */}
          {step === 1 && (
            <>
              <h2>Who should see your ad?</h2>
              <p className="muted step-lead">Ads are matched to the page people are reading, never to what they wrote.</p>

              <ChipGroup
                label="Topics"
                hint={
                  sponsorTopic
                    ? 'As the Topic Sponsor, your ads run in your topic (and on the home feed).'
                    : maxTopics != null
                      ? `Your ${sub!.plan.name} plan: up to ${maxTopics} topic${maxTopics === 1 ? '' : 's'}.`
                      : 'Show your ad on questions in these topics.'
                }
                allLabel={sponsorTopic || maxTopics != null ? null : 'All topics'}
                items={o.categories
                  .filter((c) => !sponsorTopic || c.slug === sponsorTopic)
                  .map((c) => ({ value: c.slug, label: c.name }))}
                selected={f.targetCategories}
                max={maxTopics ?? undefined}
                locked={!!sponsorTopic}
                onChange={(v) => set('targetCategories', v)}
              />
              {errors.targetCategories && <p className="field-error">{errors.targetCategories}</p>}
              <ChipGroup
                label="Emirates"
                hint="Based on where the question is about."
                allLabel="All of the UAE"
                items={o.emirates}
                selected={f.targetEmirates}
                onChange={(v) => set('targetEmirates', v)}
              />
              <ChipGroup
                label="Language"
                allLabel="Any language"
                items={o.languages}
                selected={f.targetLanguages}
                onChange={(v) => set('targetLanguages', v as ('en' | 'ar')[])}
              />

              <fieldset className="field">
                <legend className="field-label">Where to show it</legend>
                <div className="check-cards">
                  {o.placements.map((p) => (
                    <label key={p.value} className={`check-card ${f.placements.includes(p.value) ? 'is-on' : ''}`}>
                      <input type="checkbox" checked={f.placements.includes(p.value)} onChange={() => set('placements', toggle(f.placements, p.value))} />
                      <span>
                        <strong>{p.label}</strong>
                        <span>{p.description}</span>
                      </span>
                    </label>
                  ))}
                </div>
                {errors.placements && <span className="field-hint field-error">{errors.placements}</span>}
              </fieldset>
            </>
          )}

          {/* ---------------- 3. Budget ---------------- */}
          {step === 2 && (
            <>
              <h2>{plans ? 'When should it run?' : 'Budget and schedule'}</h2>
              {plans && <p className="muted step-lead">Your monthly plan covers all views and clicks. No bids or budgets needed.</p>}
              {!plans && (<>
              <div className="form-grid">
                <Field label="Daily budget" htmlFor="c-daily" hint={`The most you'll spend in a day. Minimum AED ${o.minDailyBudget}.`}>
                  <Money id="c-daily" value={f.dailyBudget} onChange={(v) => set('dailyBudget', v)} />
                </Field>
                <Field label={obj.bidLabel} htmlFor="c-bid" hint={`Suggested AED ${obj.suggestedBid.toFixed(2)}. Higher bids win more spots.`}>
                  <Money id="c-bid" value={f.bid} onChange={(v) => set('bid', v)} decimals />
                </Field>
              </div>
              {(errors.dailyBudget || errors.bid) && <p className="field-error">{errors.dailyBudget ?? errors.bid}</p>}

              {perDay > 0 && (
                <div className="estimate">
                  <p>
                    <strong>Up to about {perDay.toLocaleString('en-US')}</strong> {f.objective === 'traffic' ? 'clicks' : 'views'} a day at
                    your maximum bid.
                  </p>
                  <span>You often pay less than your bid. You&apos;re only charged for real {f.objective === 'traffic' ? 'clicks' : 'views'}.</span>
                </div>
              )}

              <label className="switch-row">
                <input type="checkbox" checked={f.useTotal} onChange={(e) => set('useTotal', e.target.checked)} />
                <span>Set a total budget for the whole campaign</span>
              </label>
              {f.useTotal && (
                <Field label="Total budget" htmlFor="c-total" hint="The campaign stops when this is spent.">
                  <Money id="c-total" value={f.totalBudget} onChange={(v) => set('totalBudget', v)} />
                </Field>
              )}
              {errors.totalBudget && <p className="field-error">{errors.totalBudget}</p>}
              </>)}

              <div className="form-grid">
                <Field label="Start date" htmlFor="c-start">
                  <Input id="c-start" type="date" min={o.today} value={f.startDate} onChange={(e) => set('startDate', e.target.value)} />
                </Field>
                <Field label="End date" htmlFor="c-end">
                  {f.useEnd ? (
                    <Input id="c-end" type="date" min={f.startDate || o.today} value={f.endDate} onChange={(e) => set('endDate', e.target.value)} />
                  ) : (
                    <div className="input input-static">Runs until you pause it</div>
                  )}
                </Field>
              </div>
              <label className="switch-row">
                <input type="checkbox" checked={f.useEnd} onChange={(e) => set('useEnd', e.target.checked)} />
                <span>Set an end date</span>
              </label>
              {(errors.startDate || errors.endDate) && <p className="field-error">{errors.startDate ?? errors.endDate}</p>}
            </>
          )}

          {/* ---------------- 4. Ad ---------------- */}
          {step === 3 && (
            <>
              <h2>Create your ad</h2>
              <div className="form-grid form-grid-logo">
                <ImageUpload id="c-logo" label="Logo" hint="Square, at least 200×200." shape="square" value={f.logo} onChange={(v) => set('logo', v)} token={token} />
                <Field label="Business name" htmlFor="c-biz" count={`${f.businessName.length}/${o.limits.businessName}`}>
                  <Input id="c-biz" value={f.businessName} maxLength={o.limits.businessName} onChange={(e) => set('businessName', e.target.value)} />
                </Field>
              </div>
              {errors.businessName && <p className="field-error">{errors.businessName}</p>}

              <Field label="Headline" htmlFor="c-head" hint="Speak to the reader's problem, e.g. “Renting in Dubai? Know your rights.”" count={`${f.headline.length}/${o.limits.headline}`}>
                <Input id="c-head" value={f.headline} maxLength={o.limits.headline} onChange={(e) => set('headline', e.target.value)} />
              </Field>
              {errors.headline && <p className="field-error">{errors.headline}</p>}

              <Field label="Text (optional)" htmlFor="c-text" count={`${f.text.length}/${o.limits.text}`}>
                <Textarea id="c-text" rows={3} value={f.text} maxLength={o.limits.text} onChange={(e) => set('text', e.target.value)} />
              </Field>

              <ImageUpload id="c-image" label="Image" hint="Wide image, 1200×628 works best. JPG, PNG or WebP up to 5 MB." shape="wide" value={f.image} onChange={(v) => set('image', v)} token={token} />

              <div className="form-grid">
                <Field label="Button" htmlFor="c-cta">
                  <Select id="c-cta" value={f.cta} onChange={(e) => set('cta', e.target.value)}>
                    {o.ctas.map((c) => (
                      <option key={c.value} value={c.value}>
                        {c.label}
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field label="Website link" htmlFor="c-link" hint="Where people go when they click.">
                  <Input id="c-link" type="url" value={f.linkUrl} onChange={(e) => set('linkUrl', e.target.value)} placeholder="https://www.example.ae" />
                </Field>
              </div>
              {errors.linkUrl && <p className="field-error">{errors.linkUrl}</p>}
            </>
          )}

          {/* ---------------- 5. Review ---------------- */}
          {step === 4 && (
            <>
              <h2>Review and submit</h2>
              {campaign?.status === 'rejected' && campaign.rejectionReason && (
                <Alert>Our team&apos;s note: {campaign.rejectionReason}</Alert>
              )}
              {campaign && !canDraft && (
                <div className="notice">Saving changes sends this campaign back for review. It pauses until it&apos;s approved again.</div>
              )}

              <ReviewSection title="Goal" onEdit={() => setStep(0)} rows={[['Campaign', f.name], ['Goal', obj.label]]} />
              <ReviewSection
                title="Audience"
                onEdit={() => setStep(1)}
                rows={[
                  ['Topics', catNames(f.targetCategories)],
                  ['Emirates', emirateNames(f.targetEmirates)],
                  ['Language', langNames(f.targetLanguages)],
                  ['Placements', placeNames(f.placements)],
                ]}
              />
              <ReviewSection
                title={plans ? 'Schedule' : 'Budget'}
                onEdit={() => setStep(2)}
                rows={[
                  ...(plans
                    ? [['Plan', sub ? `${sub.plan.name} (monthly)` : 'No plan yet'] as [string, string]]
                    : ([
                        ['Daily budget', aed(num(f.dailyBudget) || 0)],
                        [obj.bidLabel, aed(num(f.bid) || 0)],
                        ['Total budget', f.useTotal ? aed(num(f.totalBudget) || 0) : 'No limit'],
                      ] as [string, string][])),
                  ['Schedule', `${ymdLabel(f.startDate)} → ${f.useEnd && f.endDate ? ymdLabel(f.endDate) : 'until paused'}`],
                ]}
              />
              <ReviewSection
                title="Ad"
                onEdit={() => setStep(3)}
                rows={[
                  ['Headline', f.headline],
                  ['Button', ctaLabel],
                  ['Link', domainOf(f.linkUrl) || f.linkUrl],
                ]}
              />

              {plans && !sub && (
                <div className="notice">
                  {plan?.subscription?.status === 'past_due'
                    ? 'Your last plan payment failed. Update your card in Billing, then submit. You can save a draft now.'
                    : <>Choose a <a href="/plans">monthly plan</a> to submit ads for review. You can save this as a draft now.</>}
                </div>
              )}
              {atLimit && (
                <div className="notice">
                  Your {sub!.plan.name} plan allows {sub!.plan.maxActiveAds} live ads, and you have {plan!.liveAds}. Pause or delete one, or{' '}
                  <a href="/plans">upgrade your plan</a>, to submit this ad.
                </div>
              )}
              {!plans && advertiser.balance <= 0 && (
                <div className="notice">
                  Your balance is AED 0.00. You can submit now, but your ad only runs after you <a href="/billing">add funds</a>.
                </div>
              )}
              <p className="field-hint">
                Our team reviews every ad, usually within 1 working day. Ads must be accurate and must not promise legal outcomes.
              </p>
              {serverError && <Alert>{serverError}</Alert>}
            </>
          )}

          <div className="wizard-nav">
            {step > 0 ? (
              <Button variant="ghost" onClick={() => (setErrors({}), setStep(step - 1))} disabled={!!busy}>
                ← Back
              </Button>
            ) : (
              <span />
            )}
            {step < 4 ? (
              <Button onClick={() => go(step + 1)}>Continue</Button>
            ) : (
              <div className="wizard-actions">
                {canDraft && (
                  <Button variant="secondary" onClick={() => save(false)} disabled={!!busy}>
                    {busy === 'draft' ? 'Saving…' : 'Save draft'}
                  </Button>
                )}
                <Button onClick={() => save(true)} disabled={!!busy || (plans && (!sub || atLimit))}>
                  {busy === 'submit' ? 'Submitting…' : campaign && !canDraft ? 'Save and submit for review' : 'Submit for review'}
                </Button>
              </div>
            )}
          </div>
        </div>

        <aside className="wizard-side">
          <div className="panel">
            <AdPreview ad={preview} placements={f.placements} />
          </div>
        </aside>
      </div>
    </div>
  );
}

/** "All" chip + one chip per option. Empty selection = all. */
function ChipGroup({
  label,
  hint,
  allLabel,
  items,
  selected,
  max,
  locked,
  onChange,
}: {
  label: string;
  hint?: string;
  /** null = no "all" chip (the plan needs specific choices) */
  allLabel: string | null;
  items: { value: string; label: string }[];
  selected: string[];
  /** most chips that can be picked */
  max?: number;
  /** fixed by the plan, can't be changed */
  locked?: boolean;
  onChange: (v: string[]) => void;
}) {
  return (
    <fieldset className="field">
      <legend className="field-label">{label}</legend>
      <div className="pick-chips">
        {allLabel && (
          <button type="button" className={`pick ${selected.length === 0 ? 'is-on' : ''}`} aria-pressed={selected.length === 0} onClick={() => onChange([])}>
            {allLabel}
          </button>
        )}
        {items.map((i) => {
          const on = selected.includes(i.value);
          return (
            <button
              type="button"
              key={i.value}
              className={`pick ${on ? 'is-on' : ''}`}
              aria-pressed={on}
              disabled={locked || (!on && max != null && selected.length >= max)}
              onClick={() => onChange(on ? selected.filter((x) => x !== i.value) : [...selected, i.value])}
            >
              {on && '✓ '}
              {i.label}
            </button>
          );
        })}
      </div>
      {hint && <span className="field-hint">{hint}</span>}
    </fieldset>
  );
}

function Money({ id, value, onChange, decimals }: { id: string; value: string; onChange: (v: string) => void; decimals?: boolean }) {
  return (
    <span className="money-input">
      <span>AED</span>
      <input
        id={id}
        className="input"
        inputMode="decimal"
        value={value}
        onChange={(e) => {
          const v = e.target.value.replace(decimals ? /[^0-9.]/g : /[^0-9]/g, '');
          if (/^\d{0,7}(\.\d{0,2})?$/.test(v)) onChange(v);
        }}
      />
    </span>
  );
}

function ReviewSection({ title, rows, onEdit }: { title: string; rows: [string, string][]; onEdit: () => void }) {
  return (
    <section className="review-sec">
      <header>
        <h3>{title}</h3>
        <button type="button" className="link-btn" onClick={onEdit}>
          Edit
        </button>
      </header>
      <dl>
        {rows.map(([k, v]) => (
          <div key={k}>
            <dt>{k}</dt>
            <dd>{v}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
