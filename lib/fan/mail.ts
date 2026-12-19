// lib/fan/mail.ts — the emails a fan receives (verification, and a note when someone tries to sign up with their address).
import { sendEmail, APP_URL } from "@/lib/email/client";

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c] as string);

export async function sendVerifyEmail(to: string, token: string): Promise<boolean> {
  const url = `${APP_URL}/league/verify?token=${encodeURIComponent(token)}`;
  const r = await sendEmail({
    to, subject: "Confirm your email to join the fantasy league",
    html: `<p>Welcome to the fantasy league.</p><p><a href="${esc(url)}">Confirm your email</a> to finish joining. The link works for 48 hours.</p><p style="color:#666;font-size:12px">If you didn't sign up, ignore this email and nothing will happen.</p>`,
    text: `Welcome to the fantasy league. Confirm your email to finish joining (the link works for 48 hours): ${url}\n\nIf you didn't sign up, ignore this email.`,
  });
  return r.success;
}

export async function sendAlreadyJoinedEmail(to: string): Promise<boolean> {
  const url = `${APP_URL}/league/login`;
  const r = await sendEmail({
    to, subject: "You already have a fantasy league account",
    html: `<p>Someone, hopefully you, tried to sign up to the fantasy league with this email address, but it already has an account.</p><p><a href="${esc(url)}">Sign in here</a>. If you forgot your password, use the reset link on that page.</p>`,
    text: `Someone tried to sign up to the fantasy league with this email, but it already has an account. Sign in: ${url}`,
  });
  return r.success;
}
