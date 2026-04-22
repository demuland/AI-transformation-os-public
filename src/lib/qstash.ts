// src/lib/qstash.ts
import { Client, Receiver } from "@upstash/qstash";

function getAppUrl() {
  const base = process.env.APP_URL?.trim();
  if (!base) throw new Error("Missing APP_URL");
  return base.replace(/\/$/, "");
}

function getQstashBaseUrl() {
  // Prefer QSTASH_URL, but allow STASH_URL for backward compatibility.
  const base = (process.env.QSTASH_URL ?? process.env.STASH_URL ?? "").trim();
  return base ? base.replace(/\/$/, "") : undefined;
}

export function getQstashClient() {
  const token = process.env.QSTASH_TOKEN?.trim();
  if (!token) throw new Error("Missing QSTASH_TOKEN");

  const baseUrl = getQstashBaseUrl();

  // If your QStash project is on a regional endpoint (e.g. qstash-us-east-1.upstash.io),
  // you MUST pass baseUrl or you'll see "user ... not found".
  return baseUrl ? new Client({ token, baseUrl }) : new Client({ token });
}

export async function qstashPublishJSON(path: string, body: any) {
  const client = getQstashClient();
  const url = `${getAppUrl()}${path.startsWith("/") ? path : `/${path}`}`;

  // Vercel Deployment Protection bypass for automation/webhooks
  const bypass = process.env.VERCEL_AUTOMATION_BYPASS_SECRET?.trim();

  return client.publishJSON({
    url,
    body,
    headers: bypass
      ? { "x-vercel-protection-bypass": bypass }
      : undefined,
    // optional knobs:
    // retries: 3,
    // timeout: "30s",
  });
}

function getVerifyUrl(req: Request) {
  // QStash signs the *public* destination URL. On Vercel, req.url can be an internal URL.
  // Prefer Upstash forwarded URL header if present; otherwise reconstruct from x-forwarded-*.
  const upstashForwarded = req.headers.get("Upstash-Forwarded-Url");
  if (upstashForwarded) return upstashForwarded;

  const u = new URL(req.url);
  const proto = req.headers.get("x-forwarded-proto") || "https";
  const host = req.headers.get("x-forwarded-host") || req.headers.get("host");

  if (host) return `${proto}://${host}${u.pathname}${u.search}`;
  return req.url;
}

export async function verifyQstashRequest(req: Request, rawBody: string) {
  const currentSigningKey = process.env.QSTASH_CURRENT_SIGNING_KEY?.trim();
  const nextSigningKey = process.env.QSTASH_NEXT_SIGNING_KEY?.trim();

  if (!currentSigningKey || !nextSigningKey) {
    throw new Error("Missing QSTASH_CURRENT_SIGNING_KEY or QSTASH_NEXT_SIGNING_KEY");
  }

  const signature = req.headers.get("Upstash-Signature");
  if (!signature) throw new Error("Missing Upstash-Signature header");

  const receiver = new Receiver({ currentSigningKey, nextSigningKey });

  const verifyUrl = getVerifyUrl(req);

  const isValid = await receiver.verify({
    signature,
    body: rawBody,
    url: verifyUrl,
  });

  if (!isValid) throw new Error("Invalid QStash signature");
}
