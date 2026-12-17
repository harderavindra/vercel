import React, { useEffect, useState } from "react";
import { FiCheckCircle, FiXCircle, FiAlertTriangle } from "react-icons/fi";
import { useAuth } from "../../context/auth-context";
import { hasAccess } from "../../utils/permissions";
import { getEmailAlerts, getEmailStatus, getZones } from "../../api/mastersApi";
import MastersTabs from "../../components/masters/MastersTabs";

const ADMIN_ROLES = ["admin", "master_admin"];

// Who each name in To / CC means (same as backend MAIL_ALERTS)
const REF = {
  BM: { label: "Brand Manager", note: "every active Brand Manager", cls: "bg-purple-50 text-purple-700 border-purple-200" },
  ZMM: { label: "Zonal Marketing Manager", note: "active zonal managers of the campaign's zone", cls: "bg-blue-50 text-blue-700 border-blue-200" },
  MSM: { label: "Marketing Manager", note: "every active Marketing Manager", cls: "bg-teal-50 text-teal-700 border-teal-200" },
  AGENCY: { label: "Assigned agency", note: "the agency user the campaign is assigned to", cls: "bg-orange-50 text-orange-700 border-orange-200" },
  HANDED_TO: { label: "Hand-over agencies", note: "the agency users picked at hand over", cls: "bg-orange-50 text-orange-700 border-orange-200" },
};

const Switch = ({ ok, children }) => (
  <div className={`flex items-center gap-2 ${ok ? "text-green-700" : "text-red-600"}`}>
    {ok ? <FiCheckCircle className="shrink-0" /> : <FiXCircle className="shrink-0" />} <span>{children}</span>
  </div>
);

// Read-only (admins): the Campaigns v2 email alerts, who is To and who is CC, and the users behind each role.
const EmailAlertsPage = () => {
  const { user } = useAuth();
  const isAdmin = hasAccess(user?.role, ADMIN_ROLES);
  const [data, setData] = useState(null);
  const [login, setLogin] = useState(null);
  const [zones, setZones] = useState([]);
  const [zone, setZone] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    if (!isAdmin) return;
    getEmailAlerts().then(setData).catch((err) => setError(err.response?.data?.message || "Could not load the email alerts"));
    getEmailStatus().then((s) => setLogin(s.login || null)).catch(() => setLogin(null));
    getZones().then((z) => setZones(z.map((x) => x.name))).catch(() => setZones([]));
  }, [isAdmin]);

  const people = (ref) => {
    if (!data) return null;
    if (ref === "ZMM") return data.recipients.ZMM.filter((u) => !zone || u.zone === zone);
    return data.recipients[ref] || null; // null: decided per campaign (agency)
  };

  const Chip = ({ r }) => {
    const list = people(r);
    return (
      <span
        className={`inline-flex items-center gap-1 border rounded-full px-2 py-0.5 text-xs font-semibold whitespace-nowrap ${REF[r].cls}`}
        title={list ? list.map((u) => `${u.name} <${u.email}>`).join("\n") || "Nobody" : REF[r].note}
      >
        {REF[r].label}{list && <span className="font-normal">· {list.length}</span>}
      </span>
    );
  };

  return (
    <div className="flex flex-col gap-8 p-4 sm:p-10">
      <MastersTabs />
      <div>
        <h1 className="font-semibold text-2xl">Email Alerts</h1>
        <p className="text-gray-500 text-sm mt-1">
          Emails sent for Trucadence Campaigns: who gets each one directly (To) and who is copied (CC). View only.
        </p>
      </div>

      {!isAdmin ? (
        <p className="text-gray-500">Only admins can see this page.</p>
      ) : error ? (
        <p className="text-red-500">{error}</p>
      ) : !data ? (
        <p>Loading email alerts...</p>
      ) : (
        <>
          <div className="flex flex-col gap-2 border border-gray-200 rounded-lg p-4 bg-white">
            <h2 className="font-semibold">Are campaign emails being sent?</h2>
            {data.paused && (
              <div className="flex items-center gap-2 text-amber-700"><FiAlertTriangle /> All app emails are paused (EMAIL_PAUSED=true).</div>
            )}
            <Switch ok={data.switches.notify}>In-app notifications {data.switches.notify ? "on" : "off"} (NOTIFY_V2_ENABLED)</Switch>
            <Switch ok={data.switches.mail}>Campaign emails {data.switches.mail ? "on" : "off"} (MAIL_V2_ENABLED, needs NOTIFY_V2_ENABLED too)</Switch>
            {login && <Switch ok={login.ok}>Gmail login {login.ok ? "OK" : `rejected: ${login.error}`}</Switch>}
            {!(data.switches.mail && !data.paused && login?.ok) && (
              <p className="text-sm text-gray-500">
                Emails go out only when all of these are green. Set the missing ones in the backend&apos;s Vercel environment variables, then redeploy.
              </p>
            )}
          </div>

          <div className="flex flex-col gap-3">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <h2 className="font-semibold text-lg">Alerts</h2>
              <label className="flex items-center gap-2 text-sm">
                Zonal managers for zone
                <select className="border rounded-md border-gray-400 px-3 py-2 bg-white" value={zone} onChange={(e) => setZone(e.target.value)}>
                  <option value="">All zones</option>
                  {zones.map((z) => <option key={z} value={z}>{z}</option>)}
                </select>
              </label>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border border-gray-200 text-sm">
                <thead className="bg-blue-100 border-b border-blue-400 text-blue-500">
                  <tr>
                    <th className="p-3">#</th>
                    <th className="p-3">Email (subject)</th>
                    <th className="p-3">Status in email</th>
                    <th className="p-3">To</th>
                    <th className="p-3">CC</th>
                  </tr>
                </thead>
                <tbody>
                  {data.alerts.map((a, i) => (
                    <tr key={a.key} className="border-b border-gray-200 align-top">
                      <td className="p-3">{i + 1}</td>
                      <td className="p-3">
                        <div className="font-semibold">{a.title} – <span className="font-normal text-gray-500">campaign title</span></div>
                        {a.perState && <div className="text-xs text-gray-500">Sent for each state decision</div>}
                      </td>
                      <td className="p-3">{a.status}</td>
                      <td className="p-3"><div className="flex flex-wrap gap-1">{a.to.map((r) => <Chip key={r} r={r} />)}</div></td>
                      <td className="p-3"><div className="flex flex-wrap gap-1">{a.cc.map((r) => <Chip key={r} r={r} />)}</div></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="text-xs text-gray-500">
              Numbers are active users today; hover a role to see them. Someone in both To and CC gets it once, in To.
              If nobody is in To, the CC people get it directly. Admins get none of these emails.
            </p>
          </div>

          <div className="flex flex-col gap-3">
            <h2 className="font-semibold text-lg">Who receives them</h2>
            <div className="grid gap-4 lg:grid-cols-3">
              {["BM", "ZMM", "MSM"].map((r) => (
                <div key={r} className="border border-gray-200 rounded-lg bg-white overflow-hidden">
                  <div className="px-4 py-2 bg-gray-50 border-b border-gray-200">
                    <div className="font-semibold">{REF[r].label} <span className="text-gray-500 font-normal">({people(r).length})</span></div>
                    <div className="text-xs text-gray-500">{REF[r].note}{r === "ZMM" && zone ? ` · ${zone}` : ""}</div>
                  </div>
                  <ul className="divide-y divide-gray-100 text-sm">
                    {people(r).map((u) => (
                      <li key={u.email || u.name} className="px-4 py-2 min-w-0">
                        <div className="font-medium capitalize">{u.name || "—"}{r === "ZMM" && <span className="text-gray-500 font-normal normal-case"> · {u.zone || "no zone"}</span>}</div>
                        <div className="text-gray-500 break-all">{u.email || "no email"}</div>
                      </li>
                    ))}
                    {!people(r).length && <li className="px-4 py-2 text-gray-500">Nobody</li>}
                  </ul>
                </div>
              ))}
            </div>
            <p className="text-xs text-gray-500">The assigned agency and hand-over agencies are picked on each campaign.</p>
          </div>
        </>
      )}
    </div>
  );
};

export default EmailAlertsPage;
