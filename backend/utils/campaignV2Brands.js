// Campaigns v2: which Brand Manager owns which offers.
// Each brand (Masters → Brand & Model) has at most one Brand Manager (CatalogBrand.brandManager).
// A Brand Manager sees and decides only the offers whose brand sections include one of their brands.
// An offer whose two brand sections belong to two Brand Managers needs both of them to approve it.
import CatalogBrand from '../models/CatalogBrand.js';
import { ROLE, campaignStates, statusAfter } from '../constants/campaignV2Workflow.js';

const idStr = (v) => String(v?._id ?? v);

/** brandId → Brand Manager userId (or null when the brand has none). */
export const brandManagerMap = async () =>
  new Map((await CatalogBrand.find({}, 'brandManager').lean()).map((b) => [String(b._id), b.brandManager ? String(b.brandManager) : null]));

/** The brand ids a Brand Manager is mapped to. */
export const brandsOfManager = async (userId) =>
  (await CatalogBrand.find({ brandManager: userId }, '_id').lean()).map((b) => String(b._id));

/** Brand Managers who must decide this offer (one per distinct mapped brand). */
export const offerOwners = (offer, map) =>
  [...new Set((offer.items || []).map((it) => map.get(idStr(it.brand))).filter(Boolean))];

/** Brand names in these offers that have no Brand Manager. */
export const unmappedBrandNames = (offers, map) =>
  [...new Set(offers.flatMap((o) => o.items.filter((it) => !map.get(idStr(it.brand))).map((it) => it.brandName || idStr(it.brand))))];

/** Is this offer (partly) for one of the Brand Manager's brands? user.brands is set by loadCurrentUser. */
export const ownsOffer = (offer, user) =>
  user?.role === ROLE.BM && (offer.items || []).some((it) => (user.brands || []).includes(idStr(it.brand)));

/** This user's decision on the offer in the current review round, if any. */
export const reviewOf = (offer, userId) => (offer.bmReviews || []).find((r) => idStr(r.by) === idStr(userId));

/**
 * Offer decision for one state, from the offers' reviews:
 *   any Brand Manager rejected → 'rejected'; every owner of every offer approved → 'approved'; else 'pending'.
 * An offer whose brand has no Brand Manager can never be approved (submit blocks that).
 */
export const stateOutcome = (stateOffers, map) => {
  if (stateOffers.some((o) => (o.bmReviews || []).some((r) => r.decision === 'rejected'))) return 'rejected';
  const approved = stateOffers.every((o) => {
    const owners = offerOwners(o, map);
    return owners.length > 0 && owners.every((id) => (o.bmReviews || []).some((r) => idStr(r.by) === id && r.decision === 'approved'));
  });
  return approved ? 'approved' : 'pending';
};

/** Brand Managers of the campaign's offers (only the given state's offers when state is set). */
export const campaignManagers = (campaign, map, state = '') =>
  [...new Set((campaign.offers || []).filter((o) => !state || o.state === state).flatMap((o) => offerOwners(o, map)))];

/**
 * Re-work out the offer decision of every state still waiting for Brand Managers, with the given
 * brand → Brand Manager map, and the campaign status from that (only while it is under review).
 * Needed when the waiting is over without anyone deciding: an offer removed, or a brand's Brand
 * Manager changed to someone who already approved it. Changes `campaign` in place (Mongoose Map or
 * plain object) and returns the states that got decided: [{ state, outcome }].
 */
export const recheckOfferApprovals = (campaign, map) => {
  if (campaign.status !== 'pending_offer_approval') return [];
  const isMap = campaign.approvals instanceof Map;
  const get = (s) => (isMap ? campaign.approvals.get(s) : campaign.approvals?.[s]);
  const decided = [];
  for (const state of campaignStates(campaign)) {
    const entry = get(state);
    if (entry?.status !== 'pending') continue;
    const outcome = stateOutcome(campaign.offers.filter((o) => o.state === state), map);
    if (outcome === 'pending') continue;
    const next = { ...(entry.toObject ? entry.toObject() : entry), status: outcome };
    if (isMap) campaign.approvals.set(state, next);
    else campaign.approvals[state] = next;
    decided.push({ state, outcome });
  }
  campaign.status = statusAfter('offers', campaign, campaign.approvals);
  return decided;
};
