import { safeProviderError } from "@/lib/domain/notifications/outbox";

export type ProviderResult = {
  ok: boolean;
  accepted: boolean;
  unknown?: boolean;
  providerId: string | null;
  statusCode: number | null;
  errorSummary: string | null;
};

function fakeOutcome(): "success" | "fail" {
  return process.env.NOTIFICATION_FAKE_OUTCOME === "fail" ? "fail" : "success";
}

export function isFakeNotificationProvider(): boolean {
  return (
    process.env.NOTIFICATION_PROVIDER === "fake" ||
    process.env.RIVERWOOD_ISOLATED_TEST_AUTH === "1" ||
    (process.env.MONGODB_DB_NAME || "").startsWith("riverwood_test_")
  );
}

export function isEmailProviderConfigured(): boolean {
  return Boolean(process.env.RESEND_API_KEY && process.env.RESEND_FROM_EMAIL);
}

export function isWhatsAppCloudConfigured(): boolean {
  return Boolean(process.env.WHATSAPP_ACCESS_TOKEN && process.env.WHATSAPP_PHONE_NUMBER_ID);
}

export async function sendEmailNotification(input: {
  to: string;
  subject: string;
  html: string;
}): Promise<ProviderResult> {
  if (isFakeNotificationProvider()) {
    if (fakeOutcome() === "fail") {
      return {
        ok: false,
        accepted: false,
        providerId: null,
        statusCode: 502,
        errorSummary: "Fake email provider rejected the request.",
      };
    }
    return { ok: true, accepted: true, providerId: "fake-email", statusCode: 200, errorSummary: null };
  }

  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.RESEND_FROM_EMAIL;
  if (!apiKey || !from) {
    return {
      ok: true,
      accepted: false,
      providerId: null,
      statusCode: null,
      errorSummary: null,
    };
  }

  try {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ from, to: input.to, subject: input.subject, html: input.html }),
    });
    if (!response.ok) {
      return {
        ok: false,
        accepted: false,
        providerId: null,
        statusCode: response.status,
        errorSummary: "Email provider rejected the request.",
      };
    }
    const payload = (await response.json().catch(() => ({}))) as { id?: string };
    return {
      ok: true,
      accepted: true,
      providerId: payload.id || null,
      statusCode: response.status,
      errorSummary: null,
    };
  } catch (error) {
    return {
      ok: false,
      accepted: false,
      unknown: true,
      providerId: null,
      statusCode: null,
      errorSummary: safeProviderError(error),
    };
  }
}

export async function sendWhatsAppNotification(input: { to: string; body: string }): Promise<ProviderResult> {
  if (isFakeNotificationProvider()) {
    if (fakeOutcome() === "fail") {
      return {
        ok: false,
        accepted: false,
        providerId: null,
        statusCode: 502,
        errorSummary: "Fake WhatsApp provider rejected the request.",
      };
    }
    return { ok: true, accepted: true, providerId: "fake-whatsapp", statusCode: 200, errorSummary: null };
  }

  const accessToken = process.env.WHATSAPP_ACCESS_TOKEN;
  const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID;
  if (!accessToken || !phoneNumberId) {
    return {
      ok: true,
      accepted: false,
      providerId: null,
      statusCode: null,
      errorSummary: null,
    };
  }

  try {
    const response = await fetch(`https://graph.facebook.com/v20.0/${phoneNumberId}/messages`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        messaging_product: "whatsapp",
        to: input.to,
        type: "text",
        text: { preview_url: false, body: input.body },
      }),
    });
    if (!response.ok) {
      return {
        ok: false,
        accepted: false,
        providerId: null,
        statusCode: response.status,
        errorSummary: "WhatsApp provider rejected the request.",
      };
    }
    const payload = (await response.json().catch(() => ({}))) as { messages?: Array<{ id?: string }> };
    return {
      ok: true,
      accepted: true,
      providerId: payload.messages?.[0]?.id || null,
      statusCode: response.status,
      errorSummary: null,
    };
  } catch (error) {
    return {
      ok: false,
      accepted: false,
      unknown: true,
      providerId: null,
      statusCode: null,
      errorSummary: safeProviderError(error),
    };
  }
}
