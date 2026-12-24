// Gymingle — send-push (Supabase Edge Function, Deno)
// Sends Web Push messages with VAPID keys (same web-push library as Node.js).
// Two ways in:
//  1) Database Webhook on notifications INSERT (messages, likes, comments, follows...). Needs header x-webhook-secret.
//  2) The app, for incoming calls: body { kind: "call", to, media, callId }, signed in as the caller.
// Env (set with supabase secrets set): VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT, WEBHOOK_SECRET
// Automatic: SUPABASE_URL, SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY

import webpush from "npm:web-push@3.6.7";
import { createClient } from "npm:@supabase/supabase-js@2";

const VAPID_PUBLIC = Deno.env.get("VAPID_PUBLIC_KEY")!;
const VAPID_PRIVATE = Deno.env.get("VAPID_PRIVATE_KEY")!;
const VAPID_SUBJECT = Deno.env.get("VAPID_SUBJECT") ?? "mailto:admin@gymingle.com";
const WEBHOOK_SECRET = Deno.env.get("WEBHOOK_SECRET") ?? "";
const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY")!;

webpush.setVapidDetails(VAPID_SUBJECT, VAPID_PUBLIC, VAPID_PRIVATE);
const admin = createClient(SUPABASE_URL, SERVICE_KEY);

const json = (b: unknown, status = 200) =>
  new Response(JSON.stringify(b), { status, headers: { "content-type": "application/json" } });

function textFor(type: string, name: string, body: string): [string, string] {
  switch (type) {
    case "like": return ["New like", `${name} liked your post`];
    case "comment": return ["New comment", `${name} commented on your post`];
    case "follow": return ["New follower", `${name} started following you`];
    case "follow_request": return ["Follow request", `${name} requested to follow you`];
    case "message": return [name, body || "Sent you a message"];
    case "match": return ["New match", `You matched with ${name}`];
    case "mingle_like": return ["Mingle", `${name} liked your profile`];
    default: return ["Gymingle", "You have a new notification"];
  }
}

function urlFor(type: string, actorId: string | null): string {
  const id = encodeURIComponent(actorId ?? "");
  if (type === "message" || type === "match") return `messages.html?user=${id}`;
  if (type === "follow" || type === "follow_request") return `profile.html?id=${id}`;
  if (type === "mingle_like") return "mingle.html";
  return "notifications.html";
}

// Sends to every device of one user. Skips events that were already pushed (ref is unique).
async function sendTo(userId: string, payload: Record<string, unknown>, ref: string) {
  const dup = await admin.from("push_log").insert({ ref });
  if (dup.error) return { skipped: "already sent" };

  const subs = await admin.from("push_subscriptions")
    .select("id, endpoint, p256dh, auth").eq("user_id", userId);
  let sent = 0, removed = 0;
  for (const s of subs.data ?? []) {
    try {
      await webpush.sendNotification(
        { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
        JSON.stringify(payload),
        { TTL: 120, urgency: payload.kind === "call" ? "high" : "normal" },
      );
      sent++;
    } catch (err: any) {
      // 404 / 410 = the subscription is gone (uninstalled, permission removed): delete it
      if (err?.statusCode === 404 || err?.statusCode === 410) {
        await admin.from("push_subscriptions").delete().eq("id", s.id);
        removed++;
      } else {
        console.error("push failed", err?.statusCode, err?.body);
      }
    }
  }
  return { sent, removed };
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return json({ error: "POST only" }, 405);
  const body = await req.json().catch(() => ({}));

  // 1) Database webhook: a new notification row
  const secret = req.headers.get("x-webhook-secret") ?? "";
  if (WEBHOOK_SECRET && secret === WEBHOOK_SECRET) {
    if (body.type !== "INSERT" || body.table !== "notifications") return json({ ignored: true });
    const n = body.record;
    const prof = n.actor_id
      ? (await admin.from("profiles").select("full_name, username").eq("id", n.actor_id).maybeSingle()).data
      : null;
    const name = prof?.full_name || prof?.username || "Someone";
    const [title, text] = textFor(n.type, name, n.body);
    return json(await sendTo(n.user_id, {
      title, body: text, url: urlFor(n.type, n.actor_id), tag: "n-" + n.id, kind: n.type,
    }, "n:" + n.id));
  }

  // 2) Incoming call from the app: must be signed in as the caller
  const token = (req.headers.get("authorization") ?? "").replace("Bearer ", "");
  const who = await createClient(SUPABASE_URL, ANON_KEY).auth.getUser(token);
  if (!who.data?.user) return json({ error: "not signed in" }, 401);
  if (body.kind !== "call" || !body.to || !body.callId) return json({ error: "bad request" }, 400);

  const from = who.data.user.id;
  const prof = (await admin.from("profiles").select("full_name, username").eq("id", from).maybeSingle()).data;
  const name = prof?.full_name || prof?.username || "Someone";
  const video = body.media === "video";
  return json(await sendTo(body.to, {
    title: video ? "Incoming video call" : "Incoming voice call",
    body: `${name} is calling you`,
    url: `messages.html?user=${encodeURIComponent(from)}&incoming=1&kind=${video ? "video" : "voice"}`,
    tag: "call-" + body.callId,
    kind: "call",
    requireInteraction: true,
  }, "c:" + body.callId));
});