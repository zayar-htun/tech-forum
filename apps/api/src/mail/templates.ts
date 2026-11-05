import { MailMessage } from './mail.service';

const SITE = process.env.SITE_NAME ?? 'LegalForum';

/** The email with the 6-digit sign-in code. */
export function otpEmail(to: string, code: string, minutes: number): MailMessage {
  return {
    to,
    subject: `${code} is your ${SITE} code`,
    text:
      `Your ${SITE} verification code is: ${code}\n\n` +
      `It expires in ${minutes} minutes. If you didn't ask for this code, you can ignore this email.\n` +
      `Never share this code with anyone — ${SITE} staff will never ask for it.`,
    html: `
<div style="font-family:Arial,sans-serif;max-width:480px;margin:auto;padding:24px;color:#1c1f26">
  <h2 style="color:#14213d;margin:0 0 16px">${SITE}</h2>
  <p>Your verification code is:</p>
  <p style="font-size:32px;font-weight:bold;letter-spacing:8px;background:#f6f5f1;padding:16px;text-align:center;border-radius:8px;margin:16px 0">${code}</p>
  <p>It expires in <strong>${minutes} minutes</strong>.</p>
  <p style="color:#6b6f78;font-size:13px">If you didn't ask for this code, you can ignore this email.
  Never share this code with anyone — ${SITE} staff will never ask for it.</p>
</div>`,
  };
}

/** Make user-typed text safe to put inside an HTML email. */
function esc(text: string | number | undefined | null) {
  return String(text ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export interface LawyerApplication {
  name: string;
  email: string;
  phone: string;
  licenseNumber: string;
  licenseAuthority: string;
  firmName?: string;
  yearsExperience?: number;
  practiceAreas: string[];
  message?: string;
  userId: string;
}

/** Sent to the sales team when someone applies for the Verified Lawyer badge. */
export function lawyerApplicationEmail(to: string, a: LawyerApplication): MailMessage {
  const rows: [string, string | number | undefined][] = [
    ['Name', a.name],
    ['Email', a.email],
    ['Phone', a.phone],
    ['Licence number', a.licenseNumber],
    ['Licensing authority', a.licenseAuthority],
    ['Firm', a.firmName || '—'],
    ['Years of experience', a.yearsExperience ?? '—'],
    ['Practice areas', a.practiceAreas.join(', ')],
    ['Message', a.message || '—'],
    ['User ID', a.userId],
  ];
  return {
    to,
    subject: `New lawyer verification request: ${a.name}`,
    text:
      `A user applied for the Verified Lawyer badge on ${SITE}. Please call them to verify.\n\n` +
      rows.map(([k, v]) => `${k}: ${v}`).join('\n') +
      `\n\nAfter the call, approve it as admin: PATCH /api/users/${a.userId}/verify`,
    html: `
<div style="font-family:Arial,sans-serif;max-width:560px;margin:auto;padding:24px;color:#141b2d">
  <h2 style="color:#14213d;margin:0 0 8px">New lawyer verification request</h2>
  <p style="margin:0 0 16px">Please call <strong>${esc(a.name)}</strong> on <a href="tel:${esc(a.phone.replace(/[ -]/g, ''))}">${esc(a.phone)}</a> to verify their licence.</p>
  <table style="border-collapse:collapse;width:100%;font-size:14px">
    ${rows.map(([k, v]) => `<tr><td style="padding:8px;border-bottom:1px solid #dfe3ea;color:#4a5468;width:40%">${esc(k)}</td><td style="padding:8px;border-bottom:1px solid #dfe3ea">${esc(v)}</td></tr>`).join('')}
  </table>
  <p style="color:#4a5468;font-size:13px;margin-top:16px">After the call, an admin approves it (PATCH /api/users/${esc(a.userId)}/verify) and the badge appears on their answers.</p>
</div>`,
  };
}

/** Confirmation sent to the applicant. */
export function lawyerApplicationReceivedEmail(to: string, name: string, phone: string): MailMessage {
  return {
    to,
    subject: `We received your lawyer verification request`,
    text:
      `Hi ${name},\n\nThanks for applying for the Verified Lawyer badge on ${SITE}.\n` +
      `Our team will call you on ${phone} to confirm your licence. Once verified, the badge appears next to your name on every answer.\n\n` +
      `${SITE}`,
    html: `
<div style="font-family:Arial,sans-serif;max-width:480px;margin:auto;padding:24px;color:#141b2d">
  <h2 style="color:#14213d;margin:0 0 16px">${SITE}</h2>
  <p>Hi ${esc(name)},</p>
  <p>Thanks for applying for the <strong>Verified Lawyer</strong> badge.</p>
  <p>Our team will call you on <strong>${esc(phone)}</strong> to confirm your licence. Once verified, the badge appears next to your name on every answer.</p>
</div>`,
  };
}

/** Generic email for a notification (new answer, reply, best answer, badge approved…). */
export function notificationEmail(to: string, text: string, link: string, settingsLink: string): MailMessage {
  return {
    to,
    subject: text.length > 90 ? text.slice(0, 87) + '…' : text,
    text: `${text}\n\nOpen it: ${link}\n\nChange which emails you get: ${settingsLink}\n\n${SITE}`,
    html: `
<div style="font-family:Arial,sans-serif;max-width:520px;margin:auto;padding:24px;color:#141b2d">
  <h2 style="color:#14213d;margin:0 0 16px">${SITE}</h2>
  <p style="font-size:16px;line-height:1.5">${esc(text)}</p>
  <p style="margin:24px 0"><a href="${esc(link)}" style="background:#14213d;color:#fff;padding:12px 20px;border-radius:8px;text-decoration:none;font-weight:bold">Open on ${SITE}</a></p>
  <p style="color:#737d90;font-size:12px">You get this email because of your notification settings. <a href="${esc(settingsLink)}" style="color:#737d90">Change which emails you get</a>.</p>
</div>`,
  };
}

/** Table of label/value rows used in application emails. */
function rowsHtml(rows: [string, string][]) {
  return `<table style="border-collapse:collapse;width:100%;font-size:14px">${rows
    .map(([k, v]) => `<tr><td style="padding:8px;border-bottom:1px solid #dfe3ea;color:#4a5468;width:38%;vertical-align:top">${esc(k)}</td><td style="padding:8px;border-bottom:1px solid #dfe3ea">${esc(v)}</td></tr>`)
    .join('')}</table>`;
}

/** Sent to the sales team when a business applies to advertise. */
export function advertiserApplicationEmail(to: string, rows: [string, string][], userId: string): MailMessage {
  const company = rows.find(([k]) => k === 'Company')?.[1] ?? 'A company';
  const phone = rows.find(([k]) => k === 'Phone')?.[1] ?? '';
  return {
    to,
    subject: `New advertiser application: ${company}`,
    text:
      `A business applied to advertise on ${SITE}. Please call them and check the trade licence.\n\n` +
      rows.map(([k, v]) => `${k}: ${v}`).join('\n') +
      `\n\nAfter the call, approve or reject it on the Admin page (${(process.env.WEB_ORIGIN ?? 'http://localhost:3000').replace(/\/$/, '')}/admin).\nUser ID: ${userId}`,
    html: `
<div style="font-family:Arial,sans-serif;max-width:600px;margin:auto;padding:24px;color:#141b2d">
  <h2 style="color:#14213d;margin:0 0 8px">New advertiser application</h2>
  <p style="margin:0 0 16px">Please call <strong>${esc(company)}</strong> on <a href="tel:${esc(phone.replace(/[ -]/g, ''))}">${esc(phone)}</a> and check their trade licence.</p>
  ${rowsHtml(rows)}
  <p style="color:#4a5468;font-size:13px;margin-top:16px">After the call, approve or reject it on the Admin page. User ID: ${esc(userId)}</p>
</div>`,
  };
}

/** Confirmation to the business that applied. */
export function advertiserApplicationReceivedEmail(to: string, contactName: string, company: string, phone: string): MailMessage {
  return {
    to,
    subject: `We received your advertiser application`,
    text:
      `Hi ${contactName},\n\nThanks for applying to advertise on ${SITE} for ${company}.\n` +
      `Our team will call you on ${phone} to verify your business. Once approved, you can create ads in the Ads Manager.\n\n${SITE}`,
    html: `
<div style="font-family:Arial,sans-serif;max-width:480px;margin:auto;padding:24px;color:#141b2d">
  <h2 style="color:#14213d;margin:0 0 16px">${SITE}</h2>
  <p>Hi ${esc(contactName)},</p>
  <p>Thanks for applying to advertise on ${SITE} for <strong>${esc(company)}</strong>.</p>
  <p>Our team will call you on <strong>${esc(phone)}</strong> to verify your business. Once approved, you can create ads in the Ads Manager.</p>
</div>`,
  };
}

/** To the sales/admin inbox when an advertiser submits an ad campaign for review. */
export function adReviewEmail(to: string, company: string, campaign: string, rows: [string, string][], adminLink: string): MailMessage {
  return {
    to,
    subject: `Ad to review: ${campaign} (${company})`,
    text:
      `${company} submitted an ad campaign for review on ${SITE}.\n\n` +
      rows.map(([k, v]) => `${k}: ${v}`).join('\n') +
      `\n\nReview it here: ${adminLink}`,
    html: `
<div style="font-family:Arial,sans-serif;max-width:560px;margin:auto;padding:24px;color:#141b2d">
  <h2 style="color:#14213d;margin:0 0 8px">New ad to review</h2>
  <p style="margin:0 0 16px"><strong>${esc(company)}</strong> submitted the campaign <strong>${esc(campaign)}</strong>.</p>
  ${rowsHtml(rows)}
  <p style="margin:20px 0 0"><a href="${esc(adminLink)}" style="background:#14213d;color:#fff;padding:10px 18px;border-radius:8px;text-decoration:none;font-weight:bold">Review the ad</a></p>
</div>`,
  };
}
