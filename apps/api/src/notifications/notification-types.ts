import { NotificationType } from '../models';

/**
 * Every notification type with its default settings.
 * Users can change in-app / email per type (NotificationSetting).
 */
export const NOTIFICATION_TYPES: Record<
  NotificationType,
  { label: string; inApp: boolean; email: boolean; audience: 'everyone' | 'lawyer-applicant' | 'advertiser' | 'advertiser-applicant' }
> = {
  new_answer: { label: 'Someone answers your question', inApp: true, email: true, audience: 'everyone' },
  new_reply: { label: 'Someone replies to your answer or reply', inApp: true, email: true, audience: 'everyone' },
  best_answer: { label: 'Your answer is marked as the best answer', inApp: true, email: true, audience: 'everyone' },
  like: { label: 'Someone likes your question or answer', inApp: true, email: false, audience: 'everyone' },
  lawyer_approved: { label: 'Your lawyer badge is approved', inApp: true, email: true, audience: 'lawyer-applicant' },
  lawyer_rejected: { label: 'Your lawyer application is not approved', inApp: true, email: true, audience: 'lawyer-applicant' },
  campaign_approved: { label: 'Your ad campaign goes live', inApp: true, email: true, audience: 'advertiser' },
  campaign_rejected: { label: 'Your ad campaign is not approved', inApp: true, email: true, audience: 'advertiser' },
  low_balance: { label: 'Your ad balance is low', inApp: true, email: true, audience: 'advertiser' },
  payment_received: { label: 'A payment is received', inApp: true, email: true, audience: 'advertiser' },
  advertiser_approved: { label: 'Your advertiser account is approved', inApp: true, email: true, audience: 'advertiser-applicant' },
  advertiser_rejected: { label: 'Your advertiser application is not approved', inApp: true, email: true, audience: 'advertiser-applicant' },
  plan_started: { label: 'Your monthly ad plan starts', inApp: true, email: true, audience: 'advertiser' },
  plan_payment_failed: { label: 'A monthly plan payment fails', inApp: true, email: true, audience: 'advertiser' },
  plan_ended: { label: 'Your monthly ad plan ends', inApp: true, email: true, audience: 'advertiser' },
};

/** Account notices that can't be turned off (people must know about these). */
export const ALWAYS_ON: NotificationType[] = [
  'lawyer_approved',
  'lawyer_rejected',
  'advertiser_approved',
  'advertiser_rejected',
  'campaign_rejected',
  'payment_received',
  'plan_started',
  'plan_payment_failed',
  'plan_ended',
];

/** Don't email more than one reply notice per question within this time. */
export const REPLY_EMAIL_GAP_MINUTES = 30;
