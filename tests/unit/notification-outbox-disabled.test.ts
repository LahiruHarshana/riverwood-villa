import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ObjectId, type Db } from "mongodb";

const { mockGetBookingSettings } = vi.hoisted(() => ({
  mockGetBookingSettings: vi.fn(),
}));

vi.mock("@/lib/services/booking-settings", () => ({
  getBookingSettings: mockGetBookingSettings,
}));

import {
  isEmailProviderConfigured,
  isWhatsAppCloudConfigured,
  sendEmailNotification,
  sendWhatsAppNotification,
} from "@/lib/services/notification-providers";
import { enqueueNotificationEvent } from "@/lib/services/notification-outbox";

describe("notification providers & outbox when Resend and WhatsApp Cloud API are disabled", () => {
  const origEnv = { ...process.env };

  beforeEach(() => {
    vi.clearAllMocks();
    delete process.env.NOTIFICATION_PROVIDER;
    delete process.env.RIVERWOOD_ISOLATED_TEST_AUTH;
    delete process.env.MONGODB_DB_NAME;
    delete process.env.RESEND_API_KEY;
    delete process.env.RESEND_FROM_EMAIL;
    delete process.env.WHATSAPP_ACCESS_TOKEN;
    delete process.env.WHATSAPP_PHONE_NUMBER_ID;
  });

  afterEach(() => {
    process.env = { ...origEnv };
  });

  it("reports email and WhatsApp Cloud API as unconfigured", () => {
    expect(isEmailProviderConfigured()).toBe(false);
    expect(isWhatsAppCloudConfigured()).toBe(false);
  });

  it("returns clean no-op results without errorSummary when unconfigured", async () => {
    const emailRes = await sendEmailNotification({
      to: "guest@example.com",
      subject: "Test",
      html: "<p>Test</p>",
    });
    expect(emailRes).toEqual({
      ok: true,
      accepted: false,
      providerId: null,
      statusCode: null,
      errorSummary: null,
    });

    const waRes = await sendWhatsAppNotification({
      to: "+94770000000",
      body: "Test",
    });
    expect(waRes).toEqual({
      ok: true,
      accepted: false,
      providerId: null,
      statusCode: null,
      errorSummary: null,
    });
  });

  it("does not enqueue outbox rows when automated providers are unconfigured", async () => {
    const insertOne = vi.fn();
    const mockDb = {
      collection: () => ({ insertOne }),
    } as unknown as Db;

    mockGetBookingSettings.mockResolvedValue({
      notifications: {
        emailGuestOnCreate: true,
        emailGuestOnConfirm: true,
        emailGuestOnCancel: true,
        whatsappAdminOnCreate: true,
      },
    });

    await enqueueNotificationEvent(mockDb, new ObjectId().toString(), "booking_request");
    expect(insertOne).not.toHaveBeenCalled();
  });
});
