// Campaigns v2 notifications.
//   In-app: everyone WORKFLOW[step].mail names (ported from mh-camp store.tsx perform()).
//   Email:  one message per step with To / CC, from MAIL_ALERTS below (the client's alert list).
//
// Switched OFF by default. Environment flags:
//   NOTIFY_V2_ENABLED=true   store in-app notifications (NotificationV2)
//   MAIL_V2_ENABLED=true     also send emails (only when NOTIFY_V2_ENABLED is on too)
// Keep both unset on preview/staging; turn them on once Campaigns v2 is tested and live.
//
// Never throws: a notification or email problem is logged and must not fail the workflow action.
import User from '../models/User.js';
import NotificationV2 from '../models/NotificationV2.js';
import { sendEmail } from './emailService.js';
import { WORKFLOW, AGENCY, HANDED_TO, ROLE, fmtMonth, campaignStates } from '../constants/campaignV2Workflow.js';

export const notificationsEnabled = () => process.env.NOTIFY_V2_ENABLED === 'true';
export const mailEnabled = () => notificationsEnabled() && process.env.MAIL_V2_ENABLED === 'true';

const ROLE_LABEL = {
  [ROLE.ZMM]: 'Zonal Marketing Manager',
  [ROLE.BM]: 'Brand Manager',
  [ROLE.MM]: 'Marketing Manager',
  [ROLE.ADMIN]: 'Admin',
  [ROLE.MASTER_ADMIN]: 'Master Admin',
  [ROLE.AGENCY_ROLE]: 'Agency',
};
const ACTIVE = { status: { $ne: 'inactive' } };
const idOf = (v) => String(v?._id ?? v);
const escapeHtml = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export const campaignLabel = (c) => `${c.title} (${c.zone} · ${fmtMonth(c.month)})`;

/**
 * Role refs → active users:
 *   zonal_marketing_manager: that role AND zone == campaign.zone
 *   other live roles (brand_manager, marketing_manager, admin, master_admin): every active user with the role
 *   AGENCY: campaign.agency   HANDED_TO: campaign.handedTo
 */
const usersFor = async (campaign, refs) => {
  if (!refs.length) return [];
  const or = [];
  const roles = refs.filter((r) => r !== AGENCY && r !== HANDED_TO && r !== ROLE.ZMM);
  if (roles.length) or.push({ role: { $in: roles } });
  if (refs.includes(ROLE.ZMM)) or.push({ role: ROLE.ZMM, zone: campaign.zone });
  const ids = [];
  if (refs.includes(AGENCY) && campaign.agency) ids.push(idOf(campaign.agency));
  if (refs.includes(HANDED_TO)) ids.push(...(campaign.handedTo || []).map(idOf));
  if (ids.length) or.push({ _id: { $in: ids } });
  if (!or.length) return [];
  return User.find({ $or: or, ...ACTIVE }, 'email firstName lastName role').lean();
};

/** Who gets the in-app notification for a step. */
export const resolveRecipients = (campaign, workflowKey) => usersFor(campaign, WORKFLOW[workflowKey]?.mail || []);

/** Text of the in-app notification (like the prototype's mail body). */
export const buildBody = (campaign, event, actor, note, remark) => {
  const who = [actor?.name, actor?.role && `(${ROLE_LABEL[actor.role] || actor.role})`].filter(Boolean).join(' ');
  return `${who} — ${event.toLowerCase()}${note ? ` (${note})` : ''} for campaign ${campaignLabel(campaign)}, ${campaign.offers?.length || 0} offer(s).`
    + (remark ? ` Remark: "${remark}"` : '');
};

// ---------- Email alerts ----------
// Who a name in To / CC means:
//   BM, MSM (Marketing Services Manager = marketing_manager): every active user with the role
//   ZMM: the active zonal managers of the campaign's zone
//   AGENCY: campaign.agency   HANDED_TO: campaign.handedTo
const BM = ROLE.BM;
const ZMM = ROLE.ZMM;
const MSM = ROLE.MM;

// Keyed by WORKFLOW step. Steps without a row (agency status change) send no email.
// perState: the step is decided one state at a time, so the email names only that state (and any remark).
export const MAIL_ALERTS = {
  submit:         { title: 'Campaign Submitted', line: 'A Campaign has been Submitted.', status: 'Created', to: [BM], cc: [ZMM, MSM] },
  rejectOffers:   { title: 'Offers Rejected', line: 'Offers have been Rejected.', status: 'Rejected', to: [ZMM, MSM], cc: [BM], perState: true },
  approveOffers:  { title: 'Offers Approved', line: 'Offers have been Approved.', status: 'Approved', to: [ZMM, MSM], cc: [BM], perState: true },
  assign:         { title: 'Offers Assigned', line: 'Offers have been Assigned.', status: 'Assigned', to: [AGENCY], cc: [BM, ZMM, MSM] },
  uploadContent:  { title: 'Artwork Uploaded', line: 'Artwork has been Uploaded.', status: 'Artwork uploaded', to: [ZMM, MSM], cc: [BM, AGENCY] },
  rejectContent:  { title: 'Artwork Rejected', line: 'Artwork has been Rejected.', status: 'Artwork rejected', to: [AGENCY], cc: [BM, ZMM, MSM], perState: true },
  approveContent: { title: 'Artwork Approved', line: 'Artwork has been Approved.', status: 'Artwork Approved', to: [AGENCY, MSM], cc: [BM, ZMM], perState: true },
  submitLinks:    { title: 'Artwork Links Updated', line: 'Artwork links have been updated.', status: 'Artwork links updated', to: [MSM], cc: [AGENCY, BM, ZMM] },
  assignSecond:   { title: 'Landing Page Shared and Campaign Completed', line: 'The Landing Page link has been shared and the Campaign is completed.', status: 'Landing Page shared', to: [HANDED_TO], cc: [MSM, BM] },
};

/**
 * For the admin page Masters → Email alerts (read-only): each alert's To / CC and the active users
 * behind each role. Zonal managers come with their zone (only the campaign's zone gets the email).
 */
export const describeMailAlerts = async () => {
  const users = await User.find({ role: { $in: [BM, ZMM, MSM] }, ...ACTIVE }, 'firstName lastName email role zone').sort({ firstName: 1 }).lean();
  const pick = (role) => users.filter((u) => u.role === role)
    .map((u) => ({ name: [u.firstName, u.lastName].filter(Boolean).join(' '), email: u.email || '', zone: u.zone || '' }));
  return {
    switches: { notify: notificationsEnabled(), mail: mailEnabled() },
    recipients: { BM: pick(BM), ZMM: pick(ZMM), MSM: pick(MSM) },
    alerts: Object.entries(MAIL_ALERTS).map(([key, a]) => {
      const ref = (r) => ({ [BM]: 'BM', [ZMM]: 'ZMM', [MSM]: 'MSM', [AGENCY]: 'AGENCY', [HANDED_TO]: 'HANDED_TO' }[r]);
      return { key, title: a.title, status: a.status, perState: !!a.perState, to: a.to.map(ref), cc: a.cc.map(ref) };
    }),
  };
};

const emailHtml = ({ title, line }, rows, link) => `
  <div style="font-family: Arial, sans-serif; padding: 20px; background: #f9f9f9;">
    <div style="max-width: 600px; margin: auto; background: #ffffff; border-radius: 8px; padding: 24px;">
      <h2 style="color: #333333; margin-top: 0;">${escapeHtml(title)}</h2>
      <p style="color: #555555;">${escapeHtml(line)} Here are the details:</p>
      <table style="color: #333333; border-collapse: collapse;">
        ${rows.map(([k, v]) => `<tr><td style="padding: 4px 16px 4px 0; color: #777777; vertical-align: top;">${escapeHtml(k)}:</td><td style="padding: 4px 0; font-weight: bold;">${escapeHtml(v)}</td></tr>`).join('')}
      </table>
      <p style="color: #555555;">Please login to adbee - Trucadence and view the details and take necessary action.</p>
      <div style="text-align: center; margin-top: 24px;">
        <a href="${escapeHtml(link)}" style="background: #ef4444; color: #ffffff; padding: 10px 20px; border-radius: 6px; text-decoration: none;">Open campaign</a>
      </div>
      <p style="color: #999999; font-size: 12px; word-break: break-all;">${escapeHtml(link)}</p>
    </div>
  </div>`;

/**
 * The email for one step, or null when the step has none or nobody can receive it.
 * note is the state name for per-state decisions. Only builds the message; sends nothing.
 */
export const buildAlert = async (campaign, workflowKey, note = '', remark = '') => {
  const alert = MAIL_ALERTS[workflowKey];
  if (!alert) return null;
  const emails = async (refs) => (await usersFor(campaign, refs)).map((u) => u.email).filter(Boolean);
  let to = await emails(alert.to);
  // someone named in both stays in To; with nobody in To, the CC people get it directly
  let cc = (await emails(alert.cc)).filter((e) => !to.includes(e));
  if (!to.length) [to, cc] = [cc, []];
  if (!to.length) return null;

  const rows = [
    ['Campaign title', campaign.title],
    ['Zone', campaign.zone],
    // a per-state decision names that state; other steps list every state with offers
    ['State', (alert.perState && note) || campaignStates(campaign).join(', ')],
    ['Month', fmtMonth(campaign.month)],
    ['Status', alert.status],
  ];
  if (alert.perState && remark) rows.push(['Remark', remark]);

  const base = (process.env.FRONTEND_URL || 'https://www.adbee.in').replace(/\/$/, '');
  return {
    to,
    cc,
    subject: `${alert.title} – ${campaign.title}`,
    html: emailHtml(alert, rows, `${base}/campaigns-v2/${campaign._id}`),
  };
};

const storeInApp = async (campaign, workflowKey, actor, note, remark) => {
  const event = WORKFLOW[workflowKey]?.event;
  if (!event) return 0;
  const recipients = (await resolveRecipients(campaign, workflowKey)).filter((u) => idOf(u) !== idOf(actor?.userId));
  if (!recipients.length) return 0;
  const body = buildBody(campaign, event, actor, note, remark);
  await NotificationV2.insertMany(recipients.map((u) => ({ user: u._id, campaign: campaign._id, event, body })));
  return recipients.length;
};

/**
 * Tell people about a step: in-app notifications (except to the actor), then the alert email.
 * campaign: the UPDATED campaign. actor: req.user ({ userId, role, name }).
 * Returns { notified, emailed } for logging/tests; emailed counts the addresses in To and CC.
 */
export const notifyCampaignV2 = async (campaign, workflowKey, actor, note = '', remark = '') => {
  if (!notificationsEnabled()) return { notified: 0, emailed: 0, skipped: 'NOTIFY_V2_ENABLED is not true' };
  let notified = 0;
  try {
    notified = await storeInApp(campaign, workflowKey, actor, note, remark);
    if (!mailEnabled()) return { notified, emailed: 0 };
    const message = await buildAlert(campaign, workflowKey, note, remark);
    if (!message) return { notified, emailed: 0 };
    const result = await sendEmail(message);
    return { notified, emailed: result?.paused || result?.failed ? 0 : message.to.length + message.cc.length };
  } catch (error) {
    console.error('Campaign v2 notification failed:', error);
    return { notified, emailed: 0, error: error.message };
  }
};

export default notifyCampaignV2;
