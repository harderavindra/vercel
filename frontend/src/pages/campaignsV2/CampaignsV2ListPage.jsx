import React, { useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { FiPlus, FiSearch } from "react-icons/fi";
import { useAuth } from "../../context/auth-context";
import { listCampaigns } from "../../api/campaignsV2Api";
import { getZones } from "../../api/mastersApi";
import Button from "../../components/common/Button";
import Pagination from "../../components/common/Pagination";
import StatusPill from "../../components/campaignsV2/StatusPill";
import CampaignV2Modal from "../../components/campaignsV2/CampaignV2Modal";
import MonthYearSelect from "../../components/campaignsV2/MonthYearSelect";
import MobileLabel from "../../components/campaignsV2/MobileLabel";
import { STATUS, ROLE, fmtMonth, fmtDateTime, userName, waitingOn, canCreateCampaign } from "../../utils/campaignV2Flow";
import TrucadenceMark from "../../components/campaignsV2/TrucadenceMark";

const PAGE_SIZE = 10;
const selectStyle = "border rounded-md border-gray-400 px-3 py-2 focus:border-blue-300 focus:outline-0 bg-white";

const CampaignsV2ListPage = () => {
  const { user } = useAuth();
  const navigate = useNavigate();
  const isZmm = user?.role === ROLE.ZMM;
  const [filters, setFilters] = useState({ status: "", zone: "", month: "", q: "" });
  const [search, setSearch] = useState("");
  const [campaigns, setCampaigns] = useState([]);
  const [zones, setZones] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [page, setPage] = useState(1);
  const [creating, setCreating] = useState(false);

  useEffect(() => { getZones().then(setZones).catch(() => setZones([])); }, []);

  // Search is applied after typing pauses
  useEffect(() => {
    const t = setTimeout(() => setFilters((f) => (f.q === search.trim() ? f : { ...f, q: search.trim() })), 350);
    return () => clearTimeout(t);
  }, [search]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError("");
    listCampaigns(filters)
      .then((data) => { if (!cancelled) { setCampaigns(data); setPage(1); } })
      .catch((err) => !cancelled && setError(err.response?.data?.message || "Could not load campaigns"))
      .finally(() => !cancelled && setLoading(false));
    return () => { cancelled = true; };
  }, [filters]);

  const totalPages = Math.max(1, Math.ceil(campaigns.length / PAGE_SIZE));
  const rows = useMemo(() => campaigns.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE), [campaigns, page]);
  const setFilter = (key, value) => setFilters((f) => ({ ...f, [key]: value }));
  const filtered = Object.values(filters).some(Boolean);

  return (
    <div className="flex flex-col gap-6 p-3 sm:p-10">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold flex flex-wrap items-baseline gap-x-3"><TrucadenceMark /> <span>Campaigns</span></h1>
          {isZmm && <p className="text-gray-500 text-sm mt-1">{user.zone ? `Showing ${user.zone} campaigns.` : "Your user has no zone yet. Ask an admin to set it."}</p>}
        </div>
        {canCreateCampaign(user) && (
          <Button width="auto" onClick={() => setCreating(true)} className="flex items-center gap-2">
            <FiPlus /> New campaign
          </Button>
        )}
      </div>

      <div className="grid grid-cols-2 gap-3 md:flex md:flex-wrap md:items-center">
        <div className="relative col-span-2">
          <FiSearch className="absolute left-3 top-3 text-gray-400" />
          <input
            className={`${selectStyle} pl-9 w-full md:w-64`}
            placeholder="Search title or offer code"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            aria-label="Search campaigns"
          />
        </div>
        <select className={`${selectStyle} min-w-0`} value={filters.status} onChange={(e) => setFilter("status", e.target.value)} aria-label="Status">
          <option value="">All statuses</option>
          {Object.entries(STATUS).map(([k, s]) => <option key={k} value={k}>{s.label}</option>)}
        </select>
        <select
          className={`${selectStyle} min-w-0`}
          value={isZmm ? user.zone || "" : filters.zone}
          disabled={isZmm}
          onChange={(e) => setFilter("zone", e.target.value)}
          aria-label="Zone"
        >
          <option value="">All zones</option>
          {zones.map((z) => <option key={z._id} value={z.name}>{z.name}</option>)}
        </select>
        <div className="col-span-2"><MonthYearSelect filter className={`${selectStyle} min-w-0 flex-1 md:flex-none`} value={filters.month} onChange={(v) => setFilter("month", v)} /></div>
        {filtered && (
          <button type="button" className="col-span-2 justify-self-start text-sm text-blue-600 hover:text-red-500 cursor-pointer" onClick={() => { setSearch(""); setFilters({ status: "", zone: "", month: "", q: "" }); }}>
            Clear filters
          </button>
        )}
      </div>

      <div className="overflow-x-auto">
        {/* Phones: each campaign is a card (no header row); md and up: the table */}
        <table className="block md:table w-full text-left md:border md:border-gray-200 md:bg-white">
          <thead className="hidden md:table-header-group bg-blue-100 border-b border-blue-400 text-blue-500">
            <tr>
              <th className="p-3">Campaign</th>
              <th className="p-3">Zone · Month</th>
              <th className="p-3">Offers</th>
              <th className="p-3">Status</th>
              <th className="p-3">Waiting on</th>
              <th className="p-3">Updated</th>
            </tr>
          </thead>
          <tbody className="block md:table-row-group">
            {loading ? (
              <tr className="block md:table-row"><td colSpan="6" className="block md:table-cell p-4 text-center text-gray-500">Loading campaigns...</td></tr>
            ) : error ? (
              <tr className="block md:table-row"><td colSpan="6" className="block md:table-cell p-4 text-center text-red-500">{error}</td></tr>
            ) : rows.length === 0 ? (
              <tr className="block md:table-row">
                <td colSpan="6" className="block md:table-cell p-4 text-center text-gray-500">
                  {filtered ? "No campaigns match these filters." : canCreateCampaign(user) ? "No campaigns yet. Use New campaign to start one." : "No campaigns yet."}
                </td>
              </tr>
            ) : (
              rows.map((c) => (
                <tr
                  key={c._id}
                  className="grid grid-cols-2 gap-x-3 gap-y-3 p-3 mb-3 bg-white border border-gray-200 rounded-md md:table-row md:p-0 md:mb-0 md:border-0 md:border-b md:rounded-none hover:bg-gray-50 align-top cursor-pointer"
                  onClick={(e) => {
                    // Clicking anywhere on the row opens the campaign (the title link still works on its own,
                    // and selecting text in the row does not navigate)
                    if (e.target.closest("a") || window.getSelection()?.toString()) return;
                    navigate(`/campaigns-v2/${c._id}`);
                  }}
                >
                  <td className="col-span-2 flex justify-between items-start gap-3 md:table-cell md:p-3">
                    <div className="min-w-0">
                    <Link to={`/campaigns-v2/${c._id}`} className="font-semibold hover:text-red-500">{c.title}</Link>
                    {c.description && <p className="text-gray-500 text-sm line-clamp-1">{c.description}</p>}
                    {c.createdBy && <p className="text-gray-400 text-xs">by {userName(c.createdBy)}</p>}
                    </div>
                    <span className="md:hidden shrink-0"><StatusPill status={c.status} /></span>
                  </td>
                  <td className="block md:table-cell md:p-3 md:whitespace-nowrap"><MobileLabel>Zone · Month</MobileLabel>{c.zone} · {fmtMonth(c.month)}</td>
                  <td className="block md:table-cell md:p-3">
                    <MobileLabel>Offers</MobileLabel>
                    {c.offerCount}
                    {c.states?.length > 0 && <p className="text-gray-500 text-xs">{c.states.join(", ")}</p>}
                  </td>
                  <td className="hidden md:table-cell md:p-3"><StatusPill status={c.status} /></td>
                  <td className="block md:table-cell md:p-3 text-sm"><MobileLabel>Waiting on</MobileLabel>{waitingOn(c).join(", ") || "—"}</td>
                  <td className="block md:table-cell md:p-3 text-sm text-gray-500 md:whitespace-nowrap"><MobileLabel>Updated</MobileLabel>{fmtDateTime(c.updatedAt)}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
      <Pagination currentPage={page} totalPages={totalPages} onPageChange={setPage} />

      {creating && (
        <CampaignV2Modal user={user} onClose={() => setCreating(false)} onCreated={(c) => navigate(`/campaigns-v2/${c._id}`)} />
      )}
    </div>
  );
};

export default CampaignsV2ListPage;
