import mongoose from 'mongoose';

// Campaigns v2 brands. Separate from the old BrandCategory (see CatalogProduct.js).
// Names are unique per product (case-insensitive), checked in catalogController.
const CatalogBrandSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    product: { type: mongoose.Schema.Types.ObjectId, ref: 'CatalogProduct', required: true, index: true },
    // The Brand Manager who reviews this brand's campaign offers (Masters → Brand & Model); null = none yet
    brandManager: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null, index: true },
  },
  { timestamps: true, collection: 'campaign_brands' }
);

export default mongoose.model('CatalogBrand', CatalogBrandSchema);
