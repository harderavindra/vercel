// Campaigns v2 workflow actions (ported from mh-camp ActionPanel.tsx + store.tsx perform()).
//   POST /api/campaigns-v2/:id/actions/:action
// WORKFLOW (constants/campaignV2Workflow.js) is the source of truth for who may act and from which statuses.
// Every action is checked on the server (role, zone / agency ownership, status) and written with ONE
// findOneAndUpdate guarded by { status ∈ from, __v } so two people acting at once cannot both succeed.
import mongoose from 'mongoose';
import CampaignV2 from '../models/CampaignV2.js';
import Setting from '../models/Setting.js';
import User from '../models/User.js';
import {
  WORKFLOW, STATUS, API_ACTIONS, API_ACTION_KEYS, ZONE_SCOPED_ACTIONS, roleAllowed, statusAfter, campaignStates,
  MAX_COMMENT_LENGTH,
} from '../constants/campaignV2Workflow.js';
import {
  HttpError, sendError, loadCampaign, assertZmmOfZone, loadAgencyUsers, isUrl, isId, visibleOffers,
} from '../utils/campaignV2Access.js';
import { brandManagerMap, ownsOffer, reviewOf, stateOutcome, unmappedBrandNames } from '../utils/campaignV2Brands.js';
import { permissionsFor } from './campaignV2Controller.js';
import { notifyCampaignV2 } from '../utils/notifyCampaignV2.js';
import DeclarationV2 from '../models/DeclarationV2.js';
import { DECLARATIONS, DECLARATION_TEXT_VERSION, acceptsAll, declarationSnapshot } from '../constants/declarationsV2.js';

const clean = (v) => (typeof v === 'string' ? v.trim() : '');
const mapToObject = (m) => Object.fromEntries([...(m?.entries?.() || [])].map(([k, v]) => [k, v?.toObject ? v.toObject() : { ...v }]));
const userLabel = (u) => [u?.firstName, u?.lastName].filter(Boolean).join(' ') || u?.email || String(u?._id || '');

// Approved states stay approved; every other campaign state becomes pending. Decisions for states
// that no longer have offers are dropped. Returns { approvals, sent }.
const resubmitStates = (campaign, current) => {
  const approvals = {};
  const sent = [];
  for (const state of campaignStates(campaign)) {
    if (current[state]?.status === 'approved') approvals[state] = current[state];
    else {
      approvals[state] = { status: 'pending' };
      sent.push(state);
    }
  }
  return { approvals, sent };
};

// One state's decision; returns { approvals, state, remark, decision }
// remarkToReject: a rejection needs the state remark (artwork). Offers have a comment per offer instead.
const decideState = (campaign, user, current, body, { remarkToReject = true } = {}) => {
  const decision = clean(body?.decision);
  if (!['approved', 'rejected'].includes(decision)) throw new HttpError(400, 'decision must be "approved" or "rejected"');
  const state = clean(body?.state);
  const remark = clean(body?.remark);
  if (!campaignStates(campaign).includes(state)) throw new HttpError(400, `"${state}" has no offers in this campaign`);
  if (current[state]?.status !== 'pending') throw new HttpError(409, `${state} is not awaiting a decision`);
  if (remarkToReject && decision === 'rejected' && !remark) throw new HttpError(400, `A remark is required to reject ${state}`);
  return { approvals: { ...current, [state]: { status: decision, remark, by: user.userId, at: new Date() } }, state, remark, decision };
};

// { offerId: url } → $set paths with arrayFilters; '' clears a link
const linkUpdates = (campaign, map, field) => {
  if (!map || typeof map !== 'object' || Array.isArray(map) || !Object.keys(map).length) {
    throw new HttpError(400, `Send ${field === 'creativeLink' ? 'links' : 'pages'} as { offerId: url }`);
  }
  const set = {};
  const arrayFilters = [];
  const bad = [];
  Object.entries(map).forEach(([offerId, raw], i) => {
    const offer = isId(offerId) ? campaign.offers.id(offerId) : null;
    if (!offer) throw new HttpError(400, `Offer ${offerId} is not in this campaign`);
    // "www.site.com" → "https://www.site.com" (a link typed without http(s)://)
    let url = clean(raw);
    if (url && !/^[a-z][a-z0-9+.-]*:\/\//i.test(url) && /^[^\s/]+\.[^\s]+$/.test(url)) url = `https://${url}`;
    if (url && !isUrl(url)) bad.push(offer.code);
    set[`offers.$[o${i}].${field}`] = url;
    arrayFilters.push({ [`o${i}._id`]: new mongoose.Types.ObjectId(offerId) });
  });
  if (bad.length) throw new HttpError(400, `Enter a valid http(s) URL for: ${bad.join(', ')}`);
  return { set, arrayFilters };
};

// State-level declarations: needed to submit (ZMM) and to approve (BM offers, ZMM artwork); never to reject.
// accepted: { state: [item ids] }. Throws 400 naming the states whose declaration is missing or incomplete.
const requireDeclarations = (kind, states, accepted) => {
  const missing = states.filter((s) => !acceptsAll(kind, accepted?.[s]));
  if (missing.length) {
    throw new HttpError(400, `Confirm every point of the "${DECLARATIONS[kind].title}" for: ${missing.join(', ')}`, { missingDeclarations: missing });
  }
};

// Brand Manager: body.comments = { offerId: text }, required for each of their offers in the state being decided.
// → $set paths (offers.$[cN].bmComment and .bmReviews with this user's decision) + arrayFilters for the guarded update.
const offerCommentUpdates = (offers, user, state, decision, comments) => {
  const text = (o) => clean(comments?.[String(o._id)]);
  const missing = offers.filter((o) => !text(o));
  if (missing.length) {
    throw new HttpError(400, `Add a comment for every offer in ${state} (missing: ${missing.map((o) => o.code).join(', ')})`, { missingComments: missing.map((o) => String(o._id)) });
  }
  const long = offers.filter((o) => text(o).length > MAX_COMMENT_LENGTH);
  if (long.length) throw new HttpError(400, `Comments can be up to ${MAX_COMMENT_LENGTH} characters (too long: ${long.map((o) => o.code).join(', ')})`);
  const set = {};
  const arrayFilters = [];
  const at = new Date();
  const reviews = new Map();
  offers.forEach((o, i) => {
    const r = [...(o.bmReviews || []).filter((x) => String(x.by) !== String(user.userId)), { by: user.userId, decision, at }];
    reviews.set(String(o._id), r);
    set[`offers.$[c${i}].bmComment`] = { text: text(o), decision, by: user.userId, at };
    set[`offers.$[c${i}].bmReviews`] = r;
    arrayFilters.push({ [`c${i}._id`]: o._id });
  });
  return { set, arrayFilters, reviews };
};

const requireAllLinks = (campaign, field, label) => {
  const missing = campaign.offers.filter((o) => !isUrl(o[field] || ''));
  if (missing.length) throw new HttpError(400, `Enter a valid ${label} for every offer first (missing: ${missing.map((o) => o.code).join(', ')})`);
};

// Declaration for one state's decision: only an approval needs one (a declaration sent with a rejection is ignored).
const approvalDeclaration = (kind, r, body) => {
  if (r.decision !== 'approved') return undefined;
  const accepted = { [r.state]: body?.declaration?.accepted };
  requireDeclarations(kind, [r.state], accepted);
  return { kind, decision: 'approved', accepted };
};

// Builds one DeclarationV2 per state (version = earlier ones of this kind for the campaign + state, + 1).
const buildDeclarations = async (campaign, user, declare, req) => {
  const ip = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() || req.ip || '';
  const at = new Date();
  return Promise.all(Object.entries(declare.accepted).map(async ([state, accepted]) => ({
    campaign: campaign._id,
    kind: declare.kind,
    state,
    user: user.userId,
    userName: (user.name || '').replace(/\bundefined\b/g, '').replace(/\s+/g, ' ').trim() || user.email || '',
    userEmail: user.email || '',
    role: user.role,
    period: campaign.month,
    version: (await DeclarationV2.countDocuments({ campaign: campaign._id, state, kind: declare.kind })) + 1,
    decision: declare.decision,
    acceptedItems: accepted.map(String),
    textVersion: DECLARATION_TEXT_VERSION,
    textSnapshot: declarationSnapshot(declare.kind),
    ip,
    userAgent: String(req.headers['user-agent'] || '').slice(0, 500),
    at,
  })));
};

const declarationNote = (records) => {
  if (!records.length) return '';
  if (records.length === 1) return `(declaration v${records[0].version} recorded)`;
  return `(declarations recorded: ${records.map((d) => `${d.state} v${d.version}`).join(', ')})`;
};

// Each handler returns { set, arrayFilters?, workflowKey?, to?, note?, remark? }
const HANDLERS = {
  // ZMM of the zone: send every not-yet-approved state to the Brand Manager
  // body.declarations = { [state]: { accepted: [item ids] } } for every state being sent
  async submit(campaign, user, body) {
    if (!campaign.offers.length) throw new HttpError(400, 'Add at least one offer first');
    const { approvals, sent } = resubmitStates(campaign, mapToObject(campaign.approvals));
    // Every brand being sent needs a Brand Manager to review it
    const unmapped = unmappedBrandNames(campaign.offers.filter((o) => sent.includes(o.state)), await brandManagerMap());
    if (unmapped.length) {
      throw new HttpError(400, `No Brand Manager is set for ${unmapped.join(', ')}. Ask an admin to choose one in Masters → Brand & Model.`);
    }
    const accepted = Object.fromEntries(sent.map((s) => [s, body?.declarations?.[s]?.accepted]));
    requireDeclarations('zmm_submit', sent, accepted);
    return {
      // a re-sent state starts a new review round: earlier Brand Manager decisions are cleared
      set: { approvals, ...(sent.length ? { 'offers.$[sent].bmReviews': [] } : {}) },
      arrayFilters: sent.length ? [{ 'sent.state': { $in: sent } }] : undefined,
      to: statusAfter('offers', campaign, approvals), note: sent.join(', '),
      declare: { kind: 'zmm_submit', decision: 'submitted', accepted },
    };
  },

  // Brand Manager: approve or reject one state's offers, with a comment on each of its offers
  // (body.comments = { offerId: text }). Approving also needs body.declaration = { accepted: [item ids] };
  // the state remark is optional.
  // Each Brand Manager decides only their brands' offers; the state is approved once every Brand Manager
  // of its offers has approved, and rejected as soon as one rejects (stateOutcome).
  async decideOffers(campaign, user, body) {
    const r = decideState(campaign, user, mapToObject(campaign.approvals), body, { remarkToReject: false });
    const owned = campaign.offers.filter((o) => o.state === r.state && ownsOffer(o, user));
    if (!owned.length) throw new HttpError(403, `None of the ${r.state} offers are for your brands`);
    // only offers this Brand Manager hasn't decided in this round (an edited offer comes back undecided)
    const mine = owned.filter((o) => !reviewOf(o, user.userId));
    if (!mine.length) throw new HttpError(409, `You have already decided your ${r.state} offers`);
    const comments = offerCommentUpdates(mine, user, r.state, r.decision, body?.comments);
    const declare = approvalDeclaration('bm_review', r, body);
    const stateOffers = campaign.offers.filter((o) => o.state === r.state)
      .map((o) => ({ items: o.items, bmReviews: comments.reviews.get(String(o._id)) || o.bmReviews }));
    r.approvals[r.state].status = stateOutcome(stateOffers, await brandManagerMap());
    return {
      declare,
      set: { approvals: r.approvals, ...comments.set },
      arrayFilters: comments.arrayFilters,
      workflowKey: r.decision === 'approved' ? 'approveOffers' : 'rejectOffers',
      to: statusAfter('offers', campaign, r.approvals),
      note: r.state,
      remark: r.remark,
    };
  },

  // MM / Admin: assign an active agency user
  async assign(campaign, user, body) {
    const [agencyId] = await loadAgencyUsers([body?.agencyUserId].filter(Boolean));
    const agency = await User.findById(agencyId, 'firstName lastName email').lean();
    return { set: { agency: agencyId }, note: userLabel(agency) };
  },

  // Assigned agency: set its working status (from Settings → agencyStatuses)
  async changeStatus(campaign, user, body) {
    const agencyStatus = clean(body?.agencyStatus);
    if (!agencyStatus) throw new HttpError(400, 'Choose a status');
    const allowed = (await Setting.findOne({ key: 'agencyStatuses' }).lean())?.values || [];
    if (!allowed.includes(agencyStatus)) {
      throw new HttpError(400, allowed.length ? `"${agencyStatus}" is not in Settings → Agency Statuses` : 'No agency statuses are set up in Settings yet');
    }
    return { set: { agencyStatus }, note: agencyStatus };
  },

  // Assigned agency: send artwork of every not-yet-approved state to the ZMM
  submitArtwork(campaign) {
    const current = mapToObject(campaign.contentApprovals);
    const missing = campaign.offers.filter((o) => current[o.state]?.status !== 'approved' && !o.artwork?.fileName);
    if (missing.length) throw new HttpError(400, `Upload the artwork for every offer first (missing: ${missing.map((o) => o.code).join(', ')})`);
    const { approvals, sent } = resubmitStates(campaign, current);
    return { set: { contentApprovals: approvals }, to: statusAfter('content', campaign, approvals), note: sent.join(', ') };
  },

  // ZMM of the zone: approve or reject one state's artwork
  // Approving needs body.declaration = { accepted: [item ids] }; rejecting needs only the remark.
  decideContent(campaign, user, body) {
    const r = decideState(campaign, user, mapToObject(campaign.contentApprovals), body);
    const declare = approvalDeclaration('zmm_creative', r, body);
    return {
      declare,
      set: { contentApprovals: r.approvals },
      workflowKey: r.decision === 'approved' ? 'approveContent' : 'rejectContent',
      to: statusAfter('content', campaign, r.approvals),
      note: r.state,
      remark: r.remark,
    };
  },

  // Assigned agency: save creative links { offerId: url } (no status change)
  setCreativeLinks(campaign, user, body) {
    const { set, arrayFilters } = linkUpdates(campaign, body?.links, 'creativeLink');
    return { set, arrayFilters, note: `${arrayFilters.length} offer(s)` };
  },

  // Assigned agency: share the creative links (every offer needs one)
  submitLinks(campaign) {
    requireAllLinks(campaign, 'creativeLink', 'Creative Link');
    return { set: {} };
  },

  // MM / Admin: save landing pages { offerId: url } (no status change)
  setLandingPages(campaign, user, body) {
    const { set, arrayFilters } = linkUpdates(campaign, body?.pages, 'landingPage');
    return { set, arrayFilters, note: `${arrayFilters.length} offer(s)` };
  },

  // MM / Admin: hand the campaign to one or more agency users (every offer needs a landing page)
  async handOver(campaign, user, body) {
    requireAllLinks(campaign, 'landingPage', 'Landing Page');
    const ids = await loadAgencyUsers(body?.agencyUserIds || []);
    const users = await User.find({ _id: { $in: ids } }, 'firstName lastName email').lean();
    return { set: { handedTo: ids }, note: users.map(userLabel).join(', ') };
  },
};

const respond = (res, campaign, user, message) => {
  const json = campaign.toJSON({ flattenMaps: true });
  json.offers = visibleOffers(json, user); // a Brand Manager: only their brands' offers
  res.status(200).json({
    message,
    status: campaign.status,
    campaign: { ...json, statusLabel: STATUS[json.status]?.label, permissions: permissionsFor(campaign, user) },
  });
};

// POST /api/campaigns-v2/:id/actions/:action
export const performAction = async (req, res) => {
  try {
    const { action } = req.params;
    const { user } = req;
    if (!API_ACTION_KEYS.includes(action)) throw new HttpError(400, `Unknown action: ${action}`);
    const spec = API_ACTIONS[action];
    const gate = WORKFLOW[spec.gate];
    const campaign = await loadCampaign(req.params.id, user);

    // 1. role / ownership, 2. zone, 3. status
    if (!roleAllowed(spec.gate, campaign, user)) throw new HttpError(403, 'You are not allowed to do this');
    if (ZONE_SCOPED_ACTIONS.includes(action)) assertZmmOfZone(campaign, user);
    if (!gate.from.includes(campaign.status)) {
      throw new HttpError(409, `This cannot be done while the campaign is "${STATUS[campaign.status]?.label || campaign.status}"`);
    }

    const result = (await HANDLERS[action](campaign, user, req.body || {})) || {};
    const row = WORKFLOW[result.workflowKey || spec.gate];
    const changesStatus = spec.transition !== false;
    const nextStatus = changesStatus ? result.to || row.to : campaign.status;

    // Declarations are saved first so an approval is never recorded without one; if the guarded
    // campaign update below does not go through, they are removed again.
    const records = result.declare ? await buildDeclarations(campaign, user, result.declare, req) : [];
    const savedIds = records.length ? (await DeclarationV2.insertMany(records)).map((d) => d._id) : [];
    const historyNote = [result.note, declarationNote(records)].filter(Boolean).join(' ');

    const update = {
      $set: { ...result.set, ...(changesStatus ? { status: nextStatus } : {}) },
      $push: {
        history: {
          at: new Date(), by: user.userId, role: user.role,
          event: spec.event || row.event, note: historyNote, remark: result.remark || '',
        },
      },
      $inc: { __v: 1 },
    };

    // Atomic: only if the status is still allowed AND nobody else saved the campaign since we read it
    let updated;
    try {
      updated = await CampaignV2.findOneAndUpdate(
        { _id: campaign._id, status: { $in: gate.from }, __v: campaign.__v },
        update,
        { new: true, arrayFilters: result.arrayFilters }
      );
    } finally {
      if (!updated && savedIds.length) await DeclarationV2.deleteMany({ _id: { $in: savedIds } });
    }

    if (!updated) {
      const now = await CampaignV2.findById(campaign._id, 'status').lean();
      if (now && now.status !== campaign.status) {
        throw new HttpError(409, `The campaign status changed to "${STATUS[now.status]?.label || now.status}" meanwhile. Reload and try again.`);
      }
      throw new HttpError(409, 'This campaign was changed by someone else. Reload it and try again.');
    }

    // Tell the people WORKFLOW names for this step (off unless NOTIFY_V2_ENABLED=true; never fails the action).
    // Saving links without a status change has no WORKFLOW row, so nobody is notified for it.
    if (changesStatus) await notifyCampaignV2(updated, result.workflowKey || spec.gate, user, result.note || '', result.remark || '');

    respond(res, updated, user, spec.event || row.event);
  } catch (error) {
    sendError(res, error, 'Failed to perform action');
  }
};
