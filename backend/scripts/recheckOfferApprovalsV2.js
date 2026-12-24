// One-off repair: campaigns stuck at "Awaiting offer approval" although every offer of a state is
// approved by its current Brand Manager (the brand's Brand Manager was changed after the decisions,
// before setBrandManager re-checked campaigns). Dry run by default.
//   cd backend && node scripts/recheckOfferApprovalsV2.js           # list what would change
//   cd backend && node scripts/recheckOfferApprovalsV2.js --apply   # save it (history entry added)
// Sends no notifications.
import 'dotenv/config';
import mongoose from 'mongoose';
import CampaignV2 from '../models/CampaignV2.js';
import { brandManagerMap, recheckOfferApprovals } from '../utils/campaignV2Brands.js';

const apply = process.argv.includes('--apply');
await mongoose.connect(process.env.MONGODB_URL);
try {
  const map = await brandManagerMap();
  const campaigns = await CampaignV2.find({ status: 'pending_offer_approval' });
  let fixed = 0;
  for (const campaign of campaigns) {
    const decided = recheckOfferApprovals(campaign, map);
    if (!decided.length) continue;
    fixed++;
    console.log(`${campaign.title} (${campaign.zone} · ${campaign.month}) [${campaign._id}]: ${decided.map((d) => `${d.state} → ${d.outcome}`).join(', ')}; status → ${campaign.status}`);
    if (!apply) continue;
    const last = campaign.history[campaign.history.length - 1];
    for (const { state, outcome } of decided) {
      campaign.history.push({
        at: new Date(), by: last?.by, role: last?.role,
        event: outcome === 'approved' ? 'Offers approved' : 'Offers rejected',
        note: `${state} (re-checked after a Brand Manager change)`,
      });
    }
    await campaign.save();
  }
  console.log(`\n${campaigns.length} campaign(s) under review, ${fixed} ${apply ? 'updated' : 'would change (run with --apply to save)'}`);
} finally {
  await mongoose.disconnect();
}
