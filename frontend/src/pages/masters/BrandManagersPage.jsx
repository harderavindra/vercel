import React, { useCallback, useEffect, useState } from "react";
import { useAuth } from "../../context/auth-context";
import { hasAccess } from "../../utils/permissions";
import { getCatalog, listBrandManagers, setBrandManager } from "../../api/mastersApi";
import MastersTabs from "../../components/masters/MastersTabs";
import BrandManagerTable from "../../components/masters/BrandManagerTable";

const ADMIN_ROLES = ["admin", "master_admin"];

// Masters → Brand Managers: which Brand Manager reviews each campaign brand (all product categories).
const BrandManagersPage = () => {
  const { user } = useAuth();
  const canEdit = hasAccess(user?.role, ADMIN_ROLES);
  const [brands, setBrands] = useState([]); // [{ _id, name, product, brandManager }]
  const [managers, setManagers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const reload = useCallback(async () => {
    const catalog = await getCatalog();
    setBrands(catalog.flatMap((p) => p.brands.map((b) => ({ ...b, product: p.name }))));
  }, []);

  useEffect(() => {
    if (!user) return;
    reload()
      .catch((err) => setError(err.response?.data?.message || "Failed to load brands"))
      .finally(() => setLoading(false));
    if (canEdit) listBrandManagers().then(setManagers).catch(() => setManagers([]));
  }, [user, canEdit, reload]);

  const handleChange = async (b, userId) => {
    setError("");
    setNotice("");
    setSaving(true);
    try {
      await setBrandManager(b._id, userId);
      await reload();
      const name = managers.find((m) => m._id === userId)?.name;
      setNotice(name ? `${b.name}: Brand Manager is ${name}.` : `${b.name}: Brand Manager removed.`);
    } catch (err) {
      setError(err.response?.data?.message || "Failed to save the Brand Manager");
    } finally {
      setSaving(false);
    }
  };

  const unmapped = brands.filter((b) => !b.brandManager).length;

  return (
    <div className="flex flex-col gap-8 p-4 sm:p-10">
      <MastersTabs />
      <div>
        <h1 className="font-semibold text-2xl">Brand Managers</h1>
        <p className="text-gray-500 text-sm mt-1">
          Each Brand Manager sees and approves only the campaign offers of their brands. A brand without a Brand Manager can&apos;t be submitted in a campaign.
          {canEdit ? " Pick a Brand Manager for each brand; it is saved straight away." : " View only. Only admins can change this."}
        </p>
      </div>
      {error && <p className="text-red-500">{error}</p>}
      {notice && <p className="text-green-700">{notice}</p>}
      {loading ? (
        <p>Loading brands...</p>
      ) : brands.length === 0 ? (
        <p className="text-gray-500">No brands yet. Add them in Brand &amp; Model.</p>
      ) : (
        <>
          {unmapped > 0 && <p className="text-amber-700 text-sm">{unmapped} of {brands.length} brands have no Brand Manager yet.</p>}
          <BrandManagerTable brands={brands} managers={managers} canEdit={canEdit} busy={saving} onChange={handleChange} />
        </>
      )}
    </div>
  );
};

export default BrandManagersPage;
