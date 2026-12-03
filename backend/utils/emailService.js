// services/emailService.js
import nodemailer from 'nodemailer';
import dotenv from 'dotenv';
dotenv.config();
const transporter = nodemailer.createTransport({
  service: 'gmail',
  auth: {
    user: process.env.EMAIL_USER,      // Your Gmail address
    pass: process.env.EMAIL_PASS,      // App Password (not your Gmail password)
  },
});

// EMAIL_PAUSED=true → no email is sent (every caller keeps working); remove it or set false to send again.
export const emailPaused = () => process.env.EMAIL_PAUSED === 'true';

export const sendEmail = async ({ to, cc, subject, html }) => {
  if (emailPaused()) {
    const size = (v) => (Array.isArray(v) ? v.length : String(v || '').split(',').filter(Boolean).length);
    const count = size(to) + size(cc);
    console.log(`[email paused] not sent: "${subject}" to ${count} recipient(s)`);
    return { paused: true, accepted: [], rejected: [] };
  }
  const mailOptions = {
    from: process.env.EMAIL_USER,
    to,                         // array or comma-separated string of emails
    cc,                         // optional, same format as to
    subject,
    html,
  };

  // A mail problem (e.g. Gmail refusing the login) is logged, never thrown: callers save their data
  // and answer the user whether or not the email goes out.
  try {
    return await transporter.sendMail(mailOptions);
  } catch (error) {
    console.error(`[email failed] "${subject}": ${error.message}`);
    return { failed: true, error: error.message, accepted: [], rejected: [] };
  }
};
