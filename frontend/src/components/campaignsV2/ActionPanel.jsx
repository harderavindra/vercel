import React, { useEffect, useState } from "react";
import Button from "../common/Button";
import StatusPill from "./StatusPill";
import DeclarationModal from "./DeclarationModal";
import { performAction, listAgencyUsers, getDeclarationTexts, MAX_ARTWORK_MB } from "../../api/campaignsV2Api";
import { getSettings } from "../../api/mastersApi";
import { useAuth } from "../../context/auth-context";
import { STATUS, NEXT_STEP, ROLE_LABELS, fmtMonthLong, userName, waitingOn } from "../../utils/campaignV2Flow";

// Workflow actions, ported from mh-camp components/ActionPanel.tsx.
// Shows only what the current user can do now (campaign.permissions.actions, worked out by the server);
// the server checks every action again.
const inputStyle = "border rounded-md border-gray-400 px-3 py-2 focus:border-blue-300 focus:outline-0 bg-white w-full";

const campaignStates = (c) => [...new Set(c.offers.map((o) => o.state))];

// Per-state approval list. decidable: Approve / Reject for states awaiting a decision.
//   offers (Brand Manager): a required comment on every offer of the state; the buttons turn on once all are filled.
//   artwork (Zonal Manager): a remark, required to reject.
const offerLabel = (o) => `${o.code} · ${o.items.map((it) => it.modelName).filter(Boolean).join(" + ")}`;

const StateList = ({ campaign, kind, decidable, busy, onDecide }) => {
  const approvals = (kind === "offers" ? campaign.approvals : campaign.contentApprovals) || {};
  const perOffer = kind === "offers";
  const [remarks, setRemarks] = useState({});
  const [comments, setComments] = useState({}); // { offerId: text }
  const [bad, setBad] = useState("");
  const offersIn = (state) => campaign.offers.filter((o) => o.state === state);
  const allCommented = (state) => offersIn(state).every((o) => (comments[o._id] || "").trim());
  const decide = (state, decision) => {
    const remark = (remarks[state] || "").trim();
    if (!perOffer && decision === "rejected" && !remark) { setBad(state); return; }
    if (perOffer && !allCommented(state)) { setBad(state); return; }
    const forState = perOffer ? Object.fromEntries(offersIn(state).map((o) => [o._id, comments[o._id].trim()])) : undefined;
    onDecide(state, decision, remark, forState);
  };
  return (
    <div className="flex flex-col divide-y divide-gray-200 border border-gray-200 rounded-md bg-white">
      {campaignStates(campaign).map((s) => {
        const a = approvals[s];
        const count = campaign.offers.filter((o) => o.state === s).length;
        return (
          <div key={s} className="p-3 flex flex-col gap-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span><strong>{s}</strong> <span className="text-gray-500 text-sm">· {count} offer{count === 1 ? "" : "s"}</span></span>
              {a ? <StatusPill decision={a.status} /> : <span className="text-xs text-gray-500 bg-gray-100 border border-gray-300 rounded-full px-2 py-0.5">Not submitted</span>}
            </div>
            {(a?.by || a?.remark) && (
              <div className="text-sm text-gray-600">
                {a.by && <span>by {userName(a.by)} </span>}
                {a.remark && <span className="italic">“{a.remark}”</span>}
              </div>
            )}
            {decidable && a?.status === "pending" && (
              <div className="flex flex-col gap-2">
                {perOffer ? (
                  <>
                    {offersIn(s).map((o) => {
                      const missing = bad === s && !(comments[o._id] || "").trim();
                      return (
                        <label key={o._id} className="flex flex-col gap-1">
                          <span className="text-sm"><span className="font-medium">{offerLabel(o)}</span> <span className="text-red-500">*</span></span>
                          <textarea
                            rows={2}
                            maxLength={1000}
                            className={`${inputStyle} ${missing ? "border-red-500" : ""}`}
                            placeholder={o.bmComment?.text ? `Previous comment: ${o.bmComment.text}` : "Comment on this offer (required)"}
                            value={comments[o._id] || ""}
                            onChange={(e) => { setComments({ ...comments, [o._id]: e.target.value }); setBad(""); }}
                          />
                        </label>
                      );
                    })}
                    <input
                      className={inputStyle}
                      placeholder="Overall remark for the state (optional)"
                      value={remarks[s] || ""}
                      onChange={(e) => setRemarks({ ...remarks, [s]: e.target.value })}
                    />
                    {!allCommented(s) && (
                      <p className={`text-sm ${bad === s ? "text-red-500" : "text-gray-500"}`}>
                        Comment on every offer in {s} to approve or reject ({offersIn(s).filter((o) => (comments[o._id] || "").trim()).length} of {offersIn(s).length} done).
                      </p>
                    )}
                  </>
                ) : (
                  <>
                    <input
                      className={`${inputStyle} ${bad === s ? "border-red-500" : ""}`}
                      placeholder="Remark (required to reject)"
                      value={remarks[s] || ""}
                      onChange={(e) => { setRemarks({ ...remarks, [s]: e.target.value }); setBad(""); }}
                    />
                    {bad === s && <p className="text-red-500 text-sm">A remark is required to reject {s}.</p>}
                  </>
                )}
                <div className="flex gap-2">
                  <button type="button" disabled={busy || (perOffer && !allCommented(s))} onClick={() => decide(s, "approved")} className="flex-1 bg-green-600 hover:bg-green-700 text-white rounded-md py-2 cursor-pointer disabled:opacity-50">Approve</button>
                  <button type="button" disabled={busy || (perOffer && !allCommented(s))} onClick={() => decide(s, "rejected")} className="flex-1 bg-red-500 hover:bg-red-600 text-white rounded-md py-2 cursor-pointer disabled:opacity-50">Reject</button>
                </div>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
};

// "1 of 2 offers have a saved creative link" with a small bar
const LinkProgress = ({ campaign, field, label }) => {
  const total = campaign.offers.length;
  const done = campaign.offers.filter((o) => o[field]).length;
  return (
    <div className="flex flex-col gap-1">
      <p className="text-sm">
        <strong>{done} of {total}</strong> offers have a saved {label}
        {done < total && <span className="text-gray-500"> · save each row in the table</span>}
      </p>
      <div className="h-1.5 bg-gray-200 rounded-full overflow-hidden">
        <div className={`h-full ${done === total ? "bg-green-500" : "bg-yellow-500"}`} style={{ width: `${total ? (done / total) * 100 : 0}%` }} />
      </div>
    </div>
  );
};

/**
 * campaign: full campaign from GET /:id. onChanged(message): reload after an action.
 * saveLinks(): saves link edits typed in the offers table first (returns false if that failed).
 */
const ActionPanel = ({ campaign: c, onChanged, saveLinks }) => {
  const can = (a) => c.permissions?.actions?.includes(a);
  const { user } = useAuth();
  const [busy, setBusy] = useState(false);
  const [texts, setTexts] = useState(null); // declaration wording, loaded when first needed
  // Open declaration: { kind, states, index, collected: { state: [itemIds] }, finish(collected) }
  const [decl, setDecl] = useState(null);
  const [error, setError] = useState("");
  const [agencies, setAgencies] = useState([]);
  const [agencyId, setAgencyId] = useState("");
  const [agencyStatuses, setAgencyStatuses] = useState([]);
  const [agStatus, setAgStatus] = useState(c.agencyStatus || "");
  const [handTo, setHandTo] = useState([]);
  const states = campaignStates(c);
  const st = STATUS[c.status] || {};

  const needAgencies = can("assign") || can("handOver");
  useEffect(() => {
    if (!needAgencies) return;
    listAgencyUsers().then((list) => {
      setAgencies(list);
      // Hand over: nothing is ticked to start with (the user picks the agencies), unless it was handed over before
      setHandTo(c.handedTo?.length ? c.handedTo.map((u) => u._id || u) : []);
    }).catch(() => setAgencies([]));
  }, [needAgencies, c.agency, c.handedTo]);

  useEffect(() => {
    if (!can("changeStatus")) return;
    getSettings().then((s) => {
      const list = s.agencyStatuses || [];
      setAgencyStatuses(list);
      setAgStatus((cur) => cur || list[0] || "");
    }).catch(() => setAgencyStatuses([]));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [c.status]);

  const run = async (action, body, confirmText) => {
    if (confirmText && !window.confirm(confirmText)) return;
    setBusy(true);
    setError("");
    try {
      const r = await performAction(c._id, action, body);
      await onChanged(r.message);
    } catch (err) {
      setError(err.response?.data?.message || "Could not do this. Reload the page and try again.");
    } finally {
      setBusy(false);
    }
  };
  // State-level declarations: submit (ZMM, one per state being sent) and approvals (BM offers, ZMM artwork).
  // Rejections never need one. finish(collected) runs the action once every state is declared.
  const openDeclaration = async (kind, declStates, finish) => {
    setError("");
    try {
      const t = texts || (await getDeclarationTexts()).declarations;
      setTexts(t);
      setDecl({ kind, states: declStates, index: 0, collected: {}, finish });
    } catch {
      setError("Could not load the declaration. Reload the page and try again.");
    }
  };
  const confirmDeclaration = async (accepted) => {
    const state = decl.states[decl.index];
    const collected = { ...decl.collected, [state]: accepted };
    if (decl.index + 1 < decl.states.length) {
      setDecl({ ...decl, index: decl.index + 1, collected });
      return;
    }
    await decl.finish(collected);
    setDecl(null);
  };
  // comments: { offerId: text } for offer decisions (Brand Manager); undefined for artwork
  const decideWithDeclaration = (action, kind) => (state, decision, remark, comments) => {
    if (decision !== "approved") return run(action, { state, decision, remark, comments });
    openDeclaration(kind, [state], (col) => run(action, { state, decision, remark, comments, declaration: { accepted: col[state] } }));
  };

  const approvedCount = (kind) => states.filter((s) => ((kind === "offers" ? c.approvals : c.contentApprovals) || {})[s]?.status === "approved").length;

  let body;
  if (can("submit")) {
    const draft = c.status === "draft";
    body = <>
      <p>{draft
        ? "Add the offers for this campaign, then submit them to the Brand Manager. Offers are approved state by state."
        : "Some states were rejected. Edit their offers, then resubmit; approved states stay approved."}</p>
      {!draft && <StateList campaign={c} kind="offers" />}
      <Button
        type="button"
        disabled={busy || !c.offers.length}
        onClick={() => {
          const sending = states.filter((s) => (c.approvals || {})[s]?.status !== "approved");
          if (!sending.length) return run("submit");
          openDeclaration("zmm_submit", sending, (col) => run("submit", { declarations: Object.fromEntries(Object.entries(col).map(([s, accepted]) => [s, { accepted }])) }));
        }}
      >
        {busy ? "Submitting..." : draft ? "Submit for approval" : "Resubmit rejected states"}
      </Button>
      {!c.offers.length && <p className="text-gray-500 text-sm">Add at least one offer first.</p>}
      {c.offers.length > 0 && <p className="text-gray-500 text-sm">You will confirm a declaration for each state before it is sent.</p>}
    </>;
  } else if (can("decideOffers")) {
    body = <>
      <p>Approve or reject each state&apos;s offers (see the offers table below). {approvedCount("offers")} of {states.length} states approved; the campaign moves on once every state is approved.</p>
      <StateList campaign={c} kind="offers" decidable busy={busy} onDecide={decideWithDeclaration("decideOffers", "bm_review")} />
      <p className="text-gray-500 text-sm">Comment on every offer of a state first. Approving then asks you to confirm the Brand Manager declaration.</p>
    </>;
  } else if (can("assign")) {
    body = <>
      <p>Offers are approved in every state. Assign this campaign to an agency.</p>
      <select className={inputStyle} value={agencyId} onChange={(e) => setAgencyId(e.target.value)} aria-label="Agency">
        <option value="">Select agency</option>
        {agencies.map((u) => <option key={u._id} value={u._id}>{userName(u)}</option>)}
      </select>
      {!agencies.length && <p className="text-gray-500 text-sm">No active users with the Agency role.</p>}
      <Button type="button" disabled={busy || !agencyId} onClick={() => run("assign", { agencyUserId: agencyId })}>{busy ? "Assigning..." : "Assign"}</Button>
    </>;
  } else if (can("changeStatus") || can("submitArtwork")) {
    const redo = c.status === "content_rejected";
    // Offers whose artwork is being sent now (states not approved yet) and those of them still without an image
    const toSend = c.offers.filter((o) => (c.contentApprovals || {})[o.state]?.status !== "approved");
    const missing = toSend.filter((o) => !o.artwork?.fileName);
    const submitArtwork = () => {
      if (missing.length) {
        setError(`Upload the artwork for every offer first. Missing: ${missing.map((o) => `${o.code} (${o.state})`).join(", ")}`);
        return;
      }
      run("submitArtwork");
    };
    body = <>
      {redo && <>
        <p>The Zonal Marketing Manager rejected the artwork for some states. Replace the artwork of those states&apos; offers (see the comments on each artwork), then resubmit; approved states are locked.</p>
        <StateList campaign={c} kind="content" />
      </>}
      {!redo && <>
        <div className="flex gap-2">
          <select className={inputStyle} value={agStatus} onChange={(e) => setAgStatus(e.target.value)} aria-label="Agency status">
            {!agencyStatuses.length && <option value="">No statuses in Settings</option>}
            {agencyStatuses.map((s) => <option key={s}>{s}</option>)}
          </select>
          <Button type="button" width="auto" variant="outline" disabled={busy || !agStatus || !can("changeStatus")} onClick={() => run("changeStatus", { agencyStatus: agStatus })}>Change status</Button>
        </div>
        {c.agencyStatus && <p className="text-gray-500 text-sm">Current: {c.agencyStatus}</p>}
      </>}
      {can("submitArtwork") ? <>
        {!redo && <p>Upload the artwork (PNG or JPG, up to {MAX_ARTWORK_MB} MB) for each offer in the table below, then submit it. The Zonal Marketing Manager approves it state by state; the Creative Link comes after that.</p>}
        <p className={`text-sm ${missing.length ? "text-red-600" : "text-green-700"}`}>
          Artwork uploaded for {toSend.length - missing.length} of {toSend.length} offer{toSend.length === 1 ? "" : "s"}
          {missing.length > 0 && ` · still needed: ${missing.map((o) => o.code).join(", ")}`}
        </p>
        <Button type="button" disabled={busy} onClick={submitArtwork}>{redo ? "Resubmit rejected states" : "Submit artwork"}</Button>
      </> : <p className="text-gray-500 text-sm">Change the status first; you can then upload the artwork.</p>}
    </>;
  } else if (can("decideContent")) {
    body = <>
      <p>Check the artwork of each state&apos;s offers in the table below (use Comments on an artwork to note changes), then approve or reject that state. {approvedCount("content")} of {states.length} states approved.</p>
      <StateList campaign={c} kind="content" decidable busy={busy} onDecide={decideWithDeclaration("decideContent", "zmm_creative")} />
      <p className="text-gray-500 text-sm">Approving a state&apos;s artwork asks you to confirm the creative declaration; rejecting needs only a remark.</p>
    </>;
  } else if (can("submitLinks")) {
    body = <>
      <p>The artwork is approved in every state. Enter the Creative Link for each offer in the table below, then share them.</p>
      <LinkProgress campaign={c} field="creativeLink" label="creative link" />
      <Button type="button" disabled={busy} onClick={async () => { if (await saveLinks()) run("submitLinks"); else setError("Some creative links could not be saved. Check the rows marked in red in the table below."); }}>Share creative links</Button>
    </>;
  } else if (can("handOver")) {
    const agencyIdOf = c.agency?._id || c.agency;
    body = <>
      <p>The agency has shared the creative links. Add the Landing Page link for each offer in the table below, tick the agencies to hand over to, then hand over.</p>
      <LinkProgress campaign={c} field="landingPage" label="landing page" />
      <div className="flex flex-col gap-1 border border-gray-200 rounded-md bg-white p-3" role="group" aria-label="Hand over to agencies">
        {agencies.map((u) => (
          <label key={u._id} className="flex items-center gap-2 cursor-pointer">
            <input type="checkbox" checked={handTo.includes(u._id)} onChange={(e) => setHandTo((prev) => e.target.checked ? [...prev, u._id] : prev.filter((x) => x !== u._id))} />
            {userName(u)}{u._id === agencyIdOf && <span className="text-gray-500 text-sm">(made the artwork)</span>}
          </label>
        ))}
        {!agencies.length && <span className="text-gray-500 text-sm">No active users with the Agency role.</span>}
      </div>
      <Button type="button" disabled={busy || !handTo.length} onClick={async () => { if (await saveLinks()) run("handOver", { agencyUserIds: handTo }); else setError("Some landing pages could not be saved. Check the rows marked in red in the table below."); }}>
        {handTo.length ? `Hand over to ${handTo.length} ${handTo.length === 1 ? "agency" : "agencies"}` : "Select the agencies to hand over to"}
      </Button>
    </>;
  } else if (c.status === "completed") {
    body = <p><strong>Campaign completed.</strong> Artwork approved, creative links shared, landing pages added{c.handedTo?.length ? ` and handed to ${c.handedTo.map(userName).join(", ")}` : ""}.</p>;
  } else {
    const wait = waitingOn(c);
    body = <>
      {["pending_offer_approval", "offers_rejected"].includes(c.status) && <StateList campaign={c} kind="offers" />}
      {["content_uploaded", "content_rejected"].includes(c.status) && <StateList campaign={c} kind="content" />}
      <p>Nothing for you to do at this step. Waiting on <strong>{wait.join(", ")}</strong>{NEXT_STEP[c.status] ? ` to ${NEXT_STEP[c.status]}` : ""}.</p>
      {c.status === "pending_offer_approval" && c.permissions?.editOffers && (
        <p className="text-sm text-gray-600">Until a state is approved you can still edit or remove its offers in the table below. Changes are recorded in the history.</p>
      )}
    </>;
  }

  const tone = c.status === "completed" ? "bg-green-50 border-green-200" : st.tone === "bad" ? "bg-red-50 border-red-200" : "bg-yellow-50 border-yellow-200";
  return (
    <div className={`border rounded-md p-4 flex flex-col gap-3 ${tone}`}>
      <div><StatusPill status={c.status} /></div>
      {body}
      {error && <p className="text-red-500 text-sm">{error}</p>}
      {decl && texts?.[decl.kind] && (
        <DeclarationModal
          key={`${decl.kind}-${decl.index}`}
          decl={texts[decl.kind]}
          state={decl.states[decl.index]}
          period={fmtMonthLong(c.month)}
          userLabel={[userName(user), ROLE_LABELS[user?.role]].filter(Boolean).join(" · ")}
          progress={decl.states.length > 1 ? `State ${decl.index + 1} of ${decl.states.length}` : ""}
          confirmLabel={
            decl.index + 1 < decl.states.length ? "Confirm & next state"
              : decl.kind === "zmm_submit" ? `Confirm & submit${decl.states.length > 1 ? ` ${decl.states.length} states` : ""}`
                : "Confirm & approve"
          }
          busy={busy}
          onConfirm={confirmDeclaration}
          onClose={() => setDecl(null)}
        />
      )}
    </div>
  );
};

export default ActionPanel;
