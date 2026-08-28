import { prisma } from "@/lib/prisma";
import type { Party } from "@/generated/prisma";

export interface NotifyResult {
  ok: boolean;
  detail?: string;
  /** Provider's own id for the message, when it returns one — useful for support tickets. */
  providerRef?: string;
}

export interface Notifier {
  readonly channel: string;
  notify(party: Party, message: string): Promise<NotifyResult>;
}

/** Guest phones are stored as bare 10-digit Indian mobiles (see joinWaitlistSchema). */
const COUNTRY_CODE = "91";

function toE164(phone: string): string {
  const digits = phone.replace(/\D/g, "");
  if (digits.length === 10) return `${COUNTRY_CODE}${digits}`;
  return digits; // already carries a country code
}

/** Dev/demo default: logs to console, records the row, always succeeds. */
export const mockNotifier: Notifier = {
  channel: "MOCK",
  async notify(party, message) {
    // eslint-disable-next-line no-console
    console.log(`[MOCK NOTIFY] -> ${party.name} (${party.phone}): ${message}`);
    return { ok: true, detail: "mock" };
  },
};

// ─── Meta WhatsApp Cloud API (direct) ─────────────────────
// Docs: https://developers.facebook.com/docs/whatsapp/cloud-api/reference/messages
//
// Straight to Meta with no BSP in between: no monthly fee, no per-message
// markup, no vendor lock-in (every BSP is a wrapper over this exact API).
// The trade is that you configure the Meta app yourself.
//
// Template vs text follows the same rule as the other WhatsApp drivers: a
// plain text message only delivers inside the 24h customer-service window,
// which a guest who just scanned the QR is not in. Set META_TEMPLATE_NAME for
// real guests; leaving it unset uses the text path, which works for numbers
// added as test recipients in the Meta dashboard.
const META_API_VERSION = process.env.META_API_VERSION ?? "v21.0";

export const metaCloudNotifier: Notifier = {
  channel: "WHATSAPP",
  async notify(party, message) {
    const token = process.env.META_ACCESS_TOKEN;
    const phoneNumberId = process.env.META_PHONE_NUMBER_ID;

    if (!token || !phoneNumberId) {
      return {
        ok: false,
        detail: "meta not configured (need META_ACCESS_TOKEN, META_PHONE_NUMBER_ID)",
      };
    }

    const templateName = process.env.META_TEMPLATE_NAME;
    const to = toE164(party.phone);

    const payload = templateName
      ? {
          messaging_product: "whatsapp",
          to,
          type: "template",
          template: {
            name: templateName,
            language: { code: process.env.META_TEMPLATE_LANG ?? "en" },
            components: [
              {
                type: "body",
                parameters: [
                  { type: "text", text: party.name },
                  { type: "text", text: message },
                ],
              },
            ],
          },
        }
      : {
          messaging_product: "whatsapp",
          to,
          type: "text",
          text: { body: message },
        };

    const result = await postToProvider(
      `https://graph.facebook.com/${META_API_VERSION}/${phoneNumberId}/messages`,
      { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      JSON.stringify(payload),
    );

    // Meta returns structured errors ({error:{message,code,error_data:{details}}}).
    // Surfacing `details` verbatim matters here: it carries the actual reason a
    // send was refused (unapproved template, number not in the allow-list,
    // expired token), which is what someone debugging this at the host stand
    // needs to see in /history rather than a bare HTTP status.
    if (!result.ok && result.detail) {
      const jsonStart = result.detail.indexOf("{");
      if (jsonStart !== -1) {
        try {
          const parsed = JSON.parse(result.detail.slice(jsonStart));
          const e = parsed.error;
          if (e) {
            const reason = e.error_data?.details ?? e.message ?? "unknown error";
            return { ok: false, detail: `meta rejected (code ${e.code}): ${reason}` };
          }
        } catch {
          // truncated or non-JSON body — fall through to the raw detail
        }
      }
    }
    return result;
  },
};

// ─── Gupshup ──────────────────────────────────────────────
// Docs: https://docs.gupshup.io/reference/msg — the WhatsApp send is a
// form-encoded POST to /sm/api/v1/msg with the API key in `apikey`.
//
// A session message (plain text) only delivers inside the 24h customer-service
// window, which a guest who just scanned the QR is NOT in. So a real deployment
// needs an approved template. We send a template when GUPSHUP_TEMPLATE_ID is
// set and fall back to a session text message otherwise — the fallback is what
// works in a sandbox where you've messaged the number first.
const GUPSHUP_ENDPOINT = "https://api.gupshup.io/sm/api/v1/msg";
const GUPSHUP_TEMPLATE_ENDPOINT = "https://api.gupshup.io/wa/api/v1/template/msg";

export const gupshupNotifier: Notifier = {
  channel: "WHATSAPP",
  async notify(party, message) {
    const apiKey = process.env.GUPSHUP_API_KEY;
    const source = process.env.GUPSHUP_SOURCE_NUMBER;
    const appName = process.env.GUPSHUP_APP_NAME;

    if (!apiKey || !source || !appName) {
      return {
        ok: false,
        detail: "gupshup not configured (need GUPSHUP_API_KEY, GUPSHUP_SOURCE_NUMBER, GUPSHUP_APP_NAME)",
      };
    }

    const destination = toE164(party.phone);
    const templateId = process.env.GUPSHUP_TEMPLATE_ID;

    const body = new URLSearchParams(
      templateId
        ? {
            source,
            destination,
            "src.name": appName,
            template: JSON.stringify({ id: templateId, params: [party.name, message] }),
          }
        : {
            channel: "whatsapp",
            source,
            destination,
            "src.name": appName,
            message: JSON.stringify({ type: "text", text: message }),
          },
    );

    return postToProvider(templateId ? GUPSHUP_TEMPLATE_ENDPOINT : GUPSHUP_ENDPOINT, {
      apikey: apiKey,
      "Content-Type": "application/x-www-form-urlencoded",
    }, body);
  },
};

// ─── Interakt ─────────────────────────────────────────────
// Docs: https://www.interakt.shop/resource-center/send-message-api/
// JSON POST with a Basic auth secret. Template-only by design — Interakt
// doesn't expose a raw session-text send, so INTERAKT_TEMPLATE_NAME is required.
const INTERAKT_ENDPOINT = "https://api.interakt.ai/v1/public/message/";

export const interaktNotifier: Notifier = {
  channel: "WHATSAPP",
  async notify(party, message) {
    const apiKey = process.env.INTERAKT_API_KEY;
    const templateName = process.env.INTERAKT_TEMPLATE_NAME;

    if (!apiKey || !templateName) {
      return {
        ok: false,
        detail: "interakt not configured (need INTERAKT_API_KEY, INTERAKT_TEMPLATE_NAME)",
      };
    }

    const digits = party.phone.replace(/\D/g, "");
    const payload = {
      countryCode: `+${COUNTRY_CODE}`,
      phoneNumber: digits.length > 10 ? digits.slice(-10) : digits,
      type: "Template",
      template: {
        name: templateName,
        languageCode: process.env.INTERAKT_TEMPLATE_LANG ?? "en",
        bodyValues: [party.name, message],
      },
    };

    return postToProvider(
      INTERAKT_ENDPOINT,
      { Authorization: `Basic ${apiKey}`, "Content-Type": "application/json" },
      JSON.stringify(payload),
    );
  },
};

// ─── MSG91 (SMS) ──────────────────────────────────────────
// Docs: https://docs.msg91.com/reference/send-sms
//
// SMS avoids WhatsApp's Meta gauntlet entirely — no dedicated number, no
// business verification, no message template review. India still requires DLT
// registration (TRAI's sender-ID/template registry), but that's a form and a
// day or two rather than document review.
//
// The DLT-approved template still lives on MSG91's side, so we don't send the
// message body — we send *variables* that fill their registered template. Our
// caller-supplied `message` therefore can't change what the guest reads; the
// template text is fixed at registration. We pass it as a variable anyway so
// a template written as ##name## / ##message## works, and callers that only
// need the standard alert get the right text either way.
const MSG91_ENDPOINT = "https://control.msg91.com/api/v5/flow/";

export const msg91Notifier: Notifier = {
  channel: "SMS",
  async notify(party, message) {
    const authKey = process.env.MSG91_AUTH_KEY;
    const templateId = process.env.MSG91_TEMPLATE_ID;

    if (!authKey || !templateId) {
      return {
        ok: false,
        detail: "msg91 not configured (need MSG91_AUTH_KEY, MSG91_TEMPLATE_ID)",
      };
    }

    const payload = {
      template_id: templateId,
      short_url: "0",
      recipients: [
        {
          mobiles: toE164(party.phone),
          name: party.name,
          message,
        },
      ],
    };

    const result = await postToProvider(
      MSG91_ENDPOINT,
      { authkey: authKey, "Content-Type": "application/json" },
      JSON.stringify(payload),
    );

    // MSG91 answers 200 with {"type":"error","message":"..."} on failure, so a
    // transport-level OK is not proof the SMS was accepted. Without this check
    // a rejected send would be recorded as SENT and the history view would
    // claim the guest was reached.
    if (result.ok && result.detail) {
      try {
        const json = JSON.parse(result.detail);
        if (json.type === "error") {
          return { ok: false, detail: `msg91 rejected: ${json.message ?? result.detail}` };
        }
      } catch {
        // non-JSON 200 — treat as success, same as any other provider
      }
    }
    return result;
  },
};

/**
 * One HTTP attempt with a hard timeout. A hung provider must never hold a
 * seat/notify request open — the guest-facing action already committed to the
 * DB by the time we get here, so a slow send should fail fast and be recorded
 * as FAILED rather than block the host stand.
 */
const PROVIDER_TIMEOUT_MS = 8000;

async function postToProvider(
  url: string,
  headers: Record<string, string>,
  body: string | URLSearchParams,
): Promise<NotifyResult> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), PROVIDER_TIMEOUT_MS);
  try {
    const res = await fetch(url, { method: "POST", headers, body, signal: controller.signal });
    const text = await res.text();
    if (!res.ok) {
      return { ok: false, detail: `HTTP ${res.status}: ${text.slice(0, 300)}` };
    }
    let providerRef: string | undefined;
    try {
      const json = JSON.parse(text);
      providerRef =
        json.messageId ??
        json.id ??
        json.result?.id ??
        json.request_id ??
        json.messages?.[0]?.id ?? // Meta Cloud API nests it here
        undefined;
    } catch {
      // non-JSON success body is fine; we just don't get a ref
    }
    return { ok: true, detail: text.slice(0, 300), providerRef };
  } catch (err) {
    const reason = err instanceof Error && err.name === "AbortError" ? "provider timed out" : String(err);
    return { ok: false, detail: reason };
  } finally {
    clearTimeout(timer);
  }
}

function resolveNotifier(): Notifier {
  switch (process.env.NOTIFY_DRIVER) {
    case "meta":
      return metaCloudNotifier;
    case "gupshup":
      return gupshupNotifier;
    case "interakt":
      return interaktNotifier;
    case "msg91":
      return msg91Notifier;
    default:
      return mockNotifier;
  }
}

export const notifier: Notifier = resolveNotifier();

/**
 * Whether a real provider is wired up. The floor UI uses this to warn staff
 * that "Notify" is only logging to a console — silently pretending to text a
 * guest is the worst possible failure mode for a waitlist.
 */
export function isLiveNotifyConfigured(): boolean {
  return notifier.channel !== "MOCK";
}

/**
 * Sends the notification and records every attempt against the party.
 *
 * Retries once on failure: WhatsApp providers fail transiently often enough
 * (rate limit, upstream blip) that a single retry meaningfully improves
 * delivery, and a duplicate "your table is ready" is far less harmful than a
 * missed one. Both attempts are recorded so the audit trail shows what really
 * happened rather than only the final outcome.
 */
export async function sendNotification(party: Party, message: string): Promise<NotifyResult> {
  let result = await notifier.notify(party, message);

  if (!result.ok && notifier.channel !== "MOCK") {
    await recordAttempt(party, result, "attempt 1");
    result = await notifier.notify(party, message);
    await recordAttempt(party, result, "attempt 2 (retry)");
    return result;
  }

  await recordAttempt(party, result);
  return result;
}

async function recordAttempt(party: Party, result: NotifyResult, label?: string) {
  const parts = [label, result.providerRef ? `ref=${result.providerRef}` : null, result.detail]
    .filter(Boolean)
    .join(" | ");
  await prisma.notification.create({
    data: {
      partyId: party.id,
      channel: notifier.channel,
      status: result.ok ? "SENT" : "FAILED",
      detail: parts || null,
    },
  });
}
