/**
 * lib/email/templates/passwordChanged.ts
 * Notices sent after a password is reset or changed, and the "what is my username" reminder.
 */

import { APP_URL } from "@/lib/email/client";

const wrap = (title: string, body: string) => `
<!DOCTYPE html>
<html lang="en"><head><meta charset="UTF-8" /><title>${title}</title></head>
<body style="margin:0;padding:0;background:#f1f5f9;font-family:Arial,sans-serif;">
  <table width="100%" cellpadding="0" cellspacing="0" style="background:#f1f5f9;padding:40px 20px;"><tr><td align="center">
    <table width="600" cellpadding="0" cellspacing="0" style="background:#ffffff;border-radius:16px;overflow:hidden;">
      <tr><td style="background:#06054e;padding:28px 40px;text-align:center;"><h1 style="color:#FFD700;margin:0;font-size:22px;">🏑 HOCKEY APP</h1></td></tr>
      <tr><td style="padding:36px 40px;color:#475569;font-size:15px;line-height:1.6;">${body}</td></tr>
      <tr><td style="background:#f8fafc;padding:16px 40px;text-align:center;color:#94a3b8;font-size:11px;">This is an automated message, please do not reply.</td></tr>
    </table></td></tr></table>
</body></html>`.trim();

export function buildPasswordChangedEmail(opts: { firstName: string; username?: string; when?: Date }) {
  const when = (opts.when ?? new Date()).toLocaleString("en-AU", { dateStyle: "medium", timeStyle: "short" });
  const subject = "Your password was changed";
  const user = opts.username ? ` for <strong>${opts.username}</strong>` : "";
  const html = wrap(subject, `
    <h2 style="color:#06054e;margin:0 0 12px;">Hi ${opts.firstName},</h2>
    <p>The password${user} was changed on ${when}. You were signed out on your other devices.</p>
    <p><strong>If this was you, there is nothing to do.</strong> If it wasn't, <a href="${APP_URL}/login/forgot-password">reset your password now</a> and tell your club or association administrator.</p>`);
  const text = `Hi ${opts.firstName},\n\nThe password${opts.username ? ` for ${opts.username}` : ""} was changed on ${when}. You were signed out on your other devices.\n\nIf this was you, there is nothing to do. If it wasn't, reset your password now: ${APP_URL}/login/forgot-password and tell your administrator.`;
  return { subject, html, text };
}

export function buildUsernameReminderEmail(opts: { usernames: string[] }) {
  const subject = "Your Hockey App username";
  const list = opts.usernames.map((u) => `<li><strong>${u}</strong></li>`).join("");
  const html = wrap(subject, `
    <p>You asked which username goes with this email address:</p><ul>${list}</ul>
    <p><a href="${APP_URL}/login">Sign in</a>. If you've forgotten your password too, use "Forgot password" on the sign-in page. If you didn't ask for this, you can ignore this email.</p>`);
  const text = `You asked which username goes with this email address:\n${opts.usernames.map((u) => `- ${u}`).join("\n")}\n\nSign in: ${APP_URL}/login\nIf you didn't ask for this, ignore this email.`;
  return { subject, html, text };
}

export function buildNewSignInEmail(opts: { firstName: string; device: string; place: string; newCountry: boolean; when: Date }) {
  const when = opts.when.toLocaleString("en-AU", { dateStyle: "medium", timeStyle: "short" });
  const where = opts.place ? ` near ${opts.place}` : "";
  const subject = opts.newCountry ? "Sign-in from a new country" : "Sign-in from a new device";
  const html = wrap(subject, `
    <h2 style="color:#06054e;margin:0 0 12px;">Hi ${opts.firstName},</h2>
    <p>Your login was just used from a device or place we haven't seen before: <strong>${opts.device}</strong>${where}, ${when}.</p>
    <p><strong>If that was you, there is nothing to do.</strong> If it wasn't, <a href="${APP_URL}/login/forgot-password">reset your password now</a>. That signs everyone else out.</p>`);
  const text = `Hi ${opts.firstName},\n\nYour login was just used from a device or place we haven't seen before: ${opts.device}${where}, ${when}.\n\nIf that was you, there is nothing to do. If it wasn't, reset your password now (${APP_URL}/login/forgot-password). That signs everyone else out.`;
  return { subject, html, text };
}

export function buildTwoStepCodeEmail(opts: { firstName: string; code: string; minutes: number }) {
  const subject = `Your sign-in code: ${opts.code}`;
  const html = wrap(subject, `
    <h2 style="color:#06054e;margin:0 0 12px;">Hi ${opts.firstName},</h2>
    <p>Your sign-in code is:</p>
    <p style="font-size:28px;font-weight:800;letter-spacing:6px;color:#06054e;margin:8px 0;">${opts.code}</p>
    <p>It works for ${opts.minutes} minutes. If you didn't just try to sign in, ignore this email and <a href="${APP_URL}/login/forgot-password">reset your password</a>.</p>`);
  const text = `Hi ${opts.firstName},\n\nYour sign-in code is ${opts.code}. It works for ${opts.minutes} minutes.\nIf you didn't just try to sign in, ignore this email and reset your password: ${APP_URL}/login/forgot-password`;
  return { subject, html, text };
}
