// lib/health/checks.ts — is the live site set up properly? Each check says whether something is set, never what the value is.
// Pure (the environment is passed in), so it can be tested.

export type HealthStatus = "ok" | "warn" | "fail" | "off";
export interface HealthCheck { id: string; group: string; label: string; status: HealthStatus; detail: string; fix?: string }

type Env = Record<string, string | undefined>;
const has = (env: Env, k: string) => String(env[k] ?? "").trim().length > 0;
const longKey = (env: Env, k: string) => String(env[k] ?? "").trim().length >= 32;

export function configChecks(env: Env): HealthCheck[] {
  const live = has(env, "VERCEL");
  const out: HealthCheck[] = [];
  const add = (c: HealthCheck) => out.push(c);

  add(has(env, "JWT_SECRET") || has(env, "SESSION_SECRET")
    ? { id: "session", group: "Security", label: "Sign-in secret", status: "ok", detail: "Set." }
    : { id: "session", group: "Security", label: "Sign-in secret", status: "fail", detail: "Not set. People cannot stay signed in safely.", fix: "Set JWT_SECRET (or SESSION_SECRET) to a long random value." });

  add(longKey(env, "FIELD_ENCRYPTION_KEY")
    ? { id: "field-key", group: "Security", label: "Sensitive details are sealed", status: "ok", detail: "Key set (32+ characters)." }
    : { id: "field-key", group: "Security", label: "Sensitive details are sealed", status: has(env, "FIELD_ENCRYPTION_KEY") ? "fail" : "warn", detail: has(env, "FIELD_ENCRYPTION_KEY") ? "The key is shorter than 32 characters, so it is ignored." : "Not set. Details such as working-with-children numbers are not sealed.", fix: "Set FIELD_ENCRYPTION_KEY to a random string of 32 or more characters, and keep a copy somewhere safe." });

  add(longKey(env, "CHAT_ENCRYPTION_KEY")
    ? { id: "chat-key", group: "Security", label: "Chat messages are sealed", status: "ok", detail: "Key set (32+ characters)." }
    : { id: "chat-key", group: "Security", label: "Chat messages are sealed", status: has(env, "CHAT_ENCRYPTION_KEY") ? "fail" : "warn", detail: has(env, "CHAT_ENCRYPTION_KEY") ? "The key is shorter than 32 characters, so it is ignored." : "Not set. Chat refuses to send messages.", fix: "Set CHAT_ENCRYPTION_KEY to a random string of 32 or more characters." });

  add(has(env, "CRON_SECRET")
    ? { id: "cron", group: "Daily jobs", label: "Job secret", status: "ok", detail: "Set. Reminders, renewals and clean-ups can run." }
    : { id: "cron", group: "Daily jobs", label: "Job secret", status: live ? "fail" : "warn", detail: "Not set. Daily jobs (reminders, renewals, retention) refuse to run.", fix: "Set CRON_SECRET in the host's environment settings." });

  add(has(env, "NEXT_PUBLIC_APP_URL") || has(env, "NEXTAUTH_URL")
    ? { id: "app-url", group: "Site", label: "Site address", status: "ok", detail: "Set." }
    : { id: "app-url", group: "Site", label: "Site address", status: "warn", detail: "Not set. Links in emails may point to the wrong place.", fix: "Set NEXT_PUBLIC_APP_URL to the site's public address." });

  add(has(env, "RESEND_API_KEY")
    ? { id: "email", group: "Messages", label: "Email", status: "ok", detail: "Email provider key set." }
    : { id: "email", group: "Messages", label: "Email", status: "warn", detail: "Not set. Email notices and reminders are not sent (in-app notices still work).", fix: "Set RESEND_API_KEY." });

  const twilio = ["TWILIO_ACCOUNT_SID", "TWILIO_AUTH_TOKEN", "TWILIO_FROM"].filter((k) => has(env, k)).length;
  add(twilio === 3
    ? { id: "sms", group: "Messages", label: "Text messages", status: "ok", detail: "Set." }
    : twilio === 0
      ? { id: "sms", group: "Messages", label: "Text messages", status: "off", detail: "Not set up. Text messages are not sent." }
      : { id: "sms", group: "Messages", label: "Text messages", status: "warn", detail: "Partly set up, so text messages will not send.", fix: "Set all of TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN and TWILIO_FROM." });

  const wa = ["WHATSAPP_ACCESS_TOKEN", "WHATSAPP_PHONE_NUMBER_ID"].filter((k) => has(env, k)).length;
  add(wa === 2
    ? { id: "whatsapp", group: "Messages", label: "WhatsApp", status: "ok", detail: "Set." }
    : wa === 0
      ? { id: "whatsapp", group: "Messages", label: "WhatsApp", status: "off", detail: "Not set up. WhatsApp messages are not sent." }
      : { id: "whatsapp", group: "Messages", label: "WhatsApp", status: "warn", detail: "Partly set up, so WhatsApp messages will not send.", fix: "Set both WHATSAPP_ACCESS_TOKEN and WHATSAPP_PHONE_NUMBER_ID." });

  const vapid = ["NEXT_PUBLIC_VAPID_PUBLIC_KEY", "VAPID_PRIVATE_KEY"].filter((k) => has(env, k)).length;
  add(vapid === 2
    ? { id: "push", group: "Messages", label: "Phone push notifications", status: "ok", detail: "Set." }
    : vapid === 0
      ? { id: "push", group: "Messages", label: "Phone push notifications", status: "off", detail: "Not set up. Push notifications are not sent." }
      : { id: "push", group: "Messages", label: "Phone push notifications", status: "warn", detail: "Partly set up, so push will not work.", fix: "Set both NEXT_PUBLIC_VAPID_PUBLIC_KEY and VAPID_PRIVATE_KEY." });

  add(has(env, "BLOB_READ_WRITE_TOKEN")
    ? { id: "files", group: "Files", label: "File storage", status: "ok", detail: "Cloud storage set. Photos and documents are kept safely." }
    : { id: "files", group: "Files", label: "File storage", status: live ? "fail" : "warn", detail: live ? "Not set. On the live site, uploaded photos and documents are lost." : "Not set. Uploads are kept on this computer only.", fix: "Create a Blob store and set BLOB_READ_WRITE_TOKEN." });

  add(has(env, "MATCH_INGEST_TOKEN")
    ? { id: "ingest", group: "Competition", label: "Match-feed token", status: "ok", detail: "Set. Outside scoring systems can send results." }
    : { id: "ingest", group: "Competition", label: "Match-feed token", status: "off", detail: "Not set. Outside scoring systems cannot send results." });

  const stripe = has(env, "STRIPE_SECRET_KEY"), hook = has(env, "STRIPE_WEBHOOK_SECRET"), paypal = has(env, "PAYPAL_CLIENT_ID") && has(env, "PAYPAL_CLIENT_SECRET");
  add(stripe && hook || paypal
    ? { id: "payments", group: "Payments", label: "Online payments", status: "ok", detail: `${stripe && hook ? "Card payments" : ""}${stripe && hook && paypal ? " and " : ""}${paypal ? "PayPal" : ""} set.` }
    : stripe && !hook
      ? { id: "payments", group: "Payments", label: "Online payments", status: "fail", detail: "Card payments can be taken but confirmations are not received (no webhook secret).", fix: "Set STRIPE_WEBHOOK_SECRET." }
      : { id: "payments", group: "Payments", label: "Online payments", status: "off", detail: "Not set up. Fees are paid by other means." });
  return out;
}

export function worstStatus(items: { status: HealthStatus }[]): "ok" | "warn" | "fail" {
  if (items.some((i) => i.status === "fail")) return "fail";
  if (items.some((i) => i.status === "warn")) return "warn";
  return "ok";
}
