import React from "react";

// Brand → Brand Manager for one product category (Masters → Brand & Model).
// A Brand Manager sees and approves only the campaign offers of their brands; a brand without one
// can't be submitted in a campaign. Admins change it with the select (saved straight away).
// brands: [{ _id, name, brandManager: { _id, name } | null }], managers: [{ _id, name }]
const BrandManagerTable = ({ brands, managers, canEdit, busy, onChange }) => (
  <div className="flex flex-col gap-2">
    <span className="font-semibold">Brand Managers</span>
    <p className="text-sm text-gray-500">
      Each Brand Manager sees and approves only the campaign offers of their brands. A brand without a Brand Manager can&apos;t be submitted in a campaign.
    </p>
    <div className="overflow-x-auto">
      <table className="w-full max-w-2xl text-left border border-gray-200 text-sm">
        <thead className="bg-blue-100 border-b border-blue-400 text-blue-500">
          <tr>
            <th className="p-3">Brand</th>
            <th className="p-3">Brand Manager</th>
          </tr>
        </thead>
        <tbody>
          {brands.map((b) => {
            const current = b.brandManager?._id || "";
            // a Brand Manager who is now inactive stays visible so the admin can see who it was
            const listed = !current || managers.some((m) => m._id === current);
            return (
              <tr key={b._id} className="border-b border-gray-200">
                <td className="p-3 font-medium">{b.name}</td>
                <td className="p-3">
                  {canEdit ? (
                    <select
                      className={`border rounded-md px-3 py-2 bg-white w-full min-w-48 focus:border-blue-300 focus:outline-0 ${current ? "border-gray-400" : "border-amber-400"}`}
                      value={current}
                      disabled={busy}
                      onChange={(e) => onChange(b, e.target.value || null)}
                      aria-label={`Brand Manager of ${b.name}`}
                    >
                      <option value="">Not set</option>
                      {!listed && <option value={current}>{b.brandManager.name} (inactive)</option>}
                      {managers.map((m) => <option key={m._id} value={m._id}>{m.name}</option>)}
                    </select>
                  ) : (
                    b.brandManager?.name || <span className="text-amber-700">Not set</span>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  </div>
);

export default BrandManagerTable;
