import React, { useState } from "react";
import DeclarationModal from "./DeclarationModal";
import { performAction, getDeclarationTexts } from "../../api/campaignsV2Api";
import { useAuth } from "../../context/auth-context";
import { ROLE_LABELS, fmtMonthLong, userName } from "../../utils/campaignV2Flow";

// Brand Manager decision for one state, shown in the offers table below that state's offers.
// A Brand Manager decides only their brands' offers; the state is approved once every Brand Manager
// of its offers has approved. comments: { offerId: text } typed in the offer rows. Approve / Reject turn on
// once each of their offers has a comment; approving asks for the Brand Manager declaration first.
// The server checks all of this again.
const OfferStateDecision = ({ campaign, state, comments, onChanged }) => {
  const { user } = useAuth();
  const [remark, setRemark] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [decl, setDecl] = useState(null); // declaration text while the modal is open

  // this Brand Manager's offers of the state still to decide (the server only sends their brands' offers)
  const offers = campaign.offers.filter((o) => o.state === state && !o.bmReviews?.some((r) => (r.by?._id || r.by) === user?._id));
  const done = offers.filter((o) => (comments[o._id] || "").trim()).length;
  const ready = done === offers.length;

  const run = async (decision, declaration) => {
    setBusy(true);
    setError("");
    try {
      const forState = Object.fromEntries(offers.map((o) => [o._id, comments[o._id].trim()]));
      const r = await performAction(campaign._id, "decideOffers", { state, decision, remark: remark.trim(), comments: forState, declaration });
      setDecl(null);
      await onChanged(r.message);
    } catch (err) {
      setError(err.response?.data?.message || "Could not do this. Reload the page and try again.");
    } finally {
      setBusy(false);
    }
  };

  const approve = async () => {
    setError("");
    try {
      const texts = (await getDeclarationTexts()).declarations;
      setDecl(texts?.bm_review || null);
      if (!texts?.bm_review) setError("Could not load the declaration. Reload the page and try again.");
    } catch {
      setError("Could not load the declaration. Reload the page and try again.");
    }
  };

  return (
    <div className="flex flex-col gap-2 bg-yellow-50 border border-yellow-200 rounded-md p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-semibold">Your decision · {state}</span>
        <span className={`text-sm ${ready ? "text-green-700" : "text-gray-600"}`}>
          {done} of {offers.length} offer{offers.length === 1 ? "" : "s"} commented
        </span>
      </div>
      <div className="flex flex-col sm:flex-row gap-2">
        <input
          className="border rounded-md border-gray-400 px-3 py-2 focus:border-blue-300 focus:outline-0 bg-white flex-1"
          placeholder="Remark (optional)"
          value={remark}
          onChange={(e) => setRemark(e.target.value)}
        />
        <button type="button" disabled={busy || !ready} onClick={approve} className="sm:w-32 bg-green-600 hover:bg-green-700 text-white rounded-md py-2 cursor-pointer disabled:opacity-50">Approve</button>
        <button type="button" disabled={busy || !ready} onClick={() => run("rejected")} className="sm:w-32 bg-red-500 hover:bg-red-600 text-white rounded-md py-2 cursor-pointer disabled:opacity-50">Reject</button>
      </div>
      {!ready && <p className="text-sm text-gray-500">Comment on every {state} offer above to approve or reject.</p>}
      {error && <p className="text-red-500 text-sm">{error}</p>}
      {decl && (
        <DeclarationModal
          decl={decl}
          state={state}
          period={fmtMonthLong(campaign.month)}
          userLabel={[userName(user), ROLE_LABELS[user?.role]].filter(Boolean).join(" · ")}
          confirmLabel="Confirm & approve"
          busy={busy}
          onConfirm={(accepted) => run("approved", { accepted })}
          onClose={() => setDecl(null)}
        />
      )}
    </div>
  );
};

export default OfferStateDecision;
