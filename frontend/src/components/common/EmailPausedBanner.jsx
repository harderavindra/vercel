import React, { useEffect, useState } from "react";
import { FiAlertTriangle, FiCheckCircle, FiXCircle } from "react-icons/fi";
import { useAuth } from "../../context/auth-context";
import { getEmailStatus } from "../../api/mastersApi";

const ADMIN_ROLES = ["admin", "master_admin"];
const BOX = "w-full max-w-3xl flex gap-3 items-start rounded-xl px-5 py-4 shadow-sm border";

// Admins only: whether app emails go out.
//   paused (EMAIL_PAUSED=true) → amber; Gmail rejects EMAIL_USER / EMAIL_PASS → red; working → small green line.
// Renders nothing for other roles or if the status can't be loaded.
const EmailPausedBanner = () => {
  const { user } = useAuth();
  const isAdmin = ADMIN_ROLES.includes(user?.role);
  const [status, setStatus] = useState(null);

  useEffect(() => {
    if (!isAdmin) return;
    getEmailStatus().then(setStatus).catch(() => setStatus(null));
  }, [isAdmin]);

  if (!isAdmin || !status) return null;

  if (status.paused) {
    return (
      <div role="status" className={`${BOX} bg-amber-50 border-amber-300 text-amber-900`}>
        <FiAlertTriangle size={22} className="shrink-0 mt-0.5" />
        <p>
          <strong>Emails are paused.</strong> No emails are being sent from the app, including password reset links.
          To resume, remove <code className="bg-amber-100 px-1 rounded">EMAIL_PAUSED</code> from the backend&apos;s Vercel environment variables and redeploy.
        </p>
      </div>
    );
  }

  if (status.login && !status.login.ok) {
    return (
      <div role="alert" className={`${BOX} bg-red-50 border-red-300 text-red-900`}>
        <FiXCircle size={22} className="shrink-0 mt-0.5" />
        <div className="min-w-0">
          <p>
            <strong>Emails are not being sent.</strong> Gmail rejected the login. Put a Gmail App Password in{" "}
            <code className="bg-red-100 px-1 rounded">EMAIL_PASS</code> (and check{" "}
            <code className="bg-red-100 px-1 rounded">EMAIL_USER</code>) in the backend&apos;s Vercel environment variables, then redeploy.
          </p>
          <p className="text-sm text-red-700 mt-1 break-words">{status.login.error}</p>
        </div>
      </div>
    );
  }

  if (status.login?.ok) {
    return (
      <div role="status" className="w-full max-w-3xl flex gap-2 items-center text-sm text-green-700">
        <FiCheckCircle className="shrink-0" /> Emails are working (Gmail login OK).
      </div>
    );
  }
  return null;
};

export default EmailPausedBanner;
