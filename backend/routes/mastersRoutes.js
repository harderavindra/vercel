import express from 'express';
import { authenticate } from '../controllers/userController.js';
import { requireRole, ADMIN_ROLES } from '../middleware/requireRole.js';
import { getSettings, updateSetting } from '../controllers/settingsController.js';
import { getLanguages, addLanguage, updateLanguage, loadDefaultLanguages } from '../controllers/languageController.js';
import {
  getZones, createZone, updateZone, deleteZone,
  addState, updateState, deleteState, loadDefaultZones,
} from '../controllers/zoneController.js';
import {
  getCatalog, importCatalog, createBrand, renameBrand, deleteBrand,
  createModel, renameModel, deleteModel, setModelHpSegments, setModelExactHp,
} from '../controllers/catalogController.js';
import { getFeatures, createFeature, updateFeatureText, deleteFeature } from '../controllers/featureController.js';
import { emailPaused, checkEmailLogin } from '../utils/emailService.js';
import { describeMailAlerts } from '../utils/notifyCampaignV2.js';

const router = express.Router();

// All /api/masters routes require a logged-in user
router.use(authenticate);

router.get('/health', (req, res) => {
  res.json({ ok: true });
});

// Admin: email status for the dashboard banner: paused (EMAIL_PAUSED env var), else whether Gmail accepts the login
router.get('/email-status', requireRole(...ADMIN_ROLES), async (req, res) => {
  if (emailPaused()) return res.json({ paused: true });
  res.json({ paused: false, login: await checkEmailLogin() });
});

// Admin: Campaigns v2 email alerts (To / CC) and who they reach (Masters → Email alerts, read-only)
router.get('/email-alerts', requireRole(...ADMIN_ROLES), async (req, res) => {
  try {
    res.json({ ...(await describeMailAlerts()), paused: emailPaused() });
  } catch (err) {
    console.error('email-alerts:', err.message);
    res.status(500).json({ message: 'Could not load the email alerts' });
  }
});

// Settings lists (hpSegments, offerTypes, agencyStatuses)
router.get('/settings', getSettings);
router.put('/settings/:key', requireRole(...ADMIN_ROLES), updateSetting);

// Languages
router.get('/languages', getLanguages);
router.post('/languages', requireRole(...ADMIN_ROLES), addLanguage);
router.post('/languages/defaults', requireRole(...ADMIN_ROLES), loadDefaultLanguages);
router.put('/languages/:id', requireRole(...ADMIN_ROLES), updateLanguage);

// Zones & States
router.get('/zones', getZones);
router.post('/zones', requireRole(...ADMIN_ROLES), createZone);
router.post('/zones/defaults', requireRole(...ADMIN_ROLES), loadDefaultZones);
router.put('/zones/:id', requireRole(...ADMIN_ROLES), updateZone);
router.delete('/zones/:id', requireRole(...ADMIN_ROLES), deleteZone);
router.post('/zones/:id/states', requireRole(...ADMIN_ROLES), addState);
router.put('/zones/:id/states/:stateName', requireRole(...ADMIN_ROLES), updateState);
router.delete('/zones/:id/states/:stateName', requireRole(...ADMIN_ROLES), deleteState);

// Brand & Model for Campaigns v2 (own collections; the old ProductCategory / BrandCategory / ModelCategory are only read by import)
router.get('/catalog', getCatalog);
router.post('/catalog/import', requireRole(...ADMIN_ROLES), importCatalog);
router.post('/brands', requireRole(...ADMIN_ROLES), createBrand);
router.put('/brands/:id', requireRole(...ADMIN_ROLES), renameBrand);
router.delete('/brands/:id', requireRole(...ADMIN_ROLES), deleteBrand);
router.post('/models', requireRole(...ADMIN_ROLES), createModel);
router.put('/models/:id', requireRole(...ADMIN_ROLES), renameModel);
router.delete('/models/:id', requireRole(...ADMIN_ROLES), deleteModel);
router.put('/models/:id/hp', requireRole(...ADMIN_ROLES), setModelHpSegments);
router.put('/models/:id/exact-hp', requireRole(...ADMIN_ROLES), setModelExactHp);

// Offer Features (per model; text per language code)
router.get('/features', getFeatures);
router.post('/features', requireRole(...ADMIN_ROLES), createFeature);
router.put('/features/:id', requireRole(...ADMIN_ROLES), updateFeatureText);
router.delete('/features/:id', requireRole(...ADMIN_ROLES), deleteFeature);

export default router;
