import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const { mockGetMongoClient, mockGetMongoDb, mockRunPendingHoldExpiration } = vi.hoisted(() => ({
  mockGetMongoClient: vi.fn(),
  mockGetMongoDb: vi.fn(),
  mockRunPendingHoldExpiration: vi.fn(),
}));

vi.mock("@/lib/mongodb", () => ({
  getMongoClient: mockGetMongoClient,
  getMongoDb: mockGetMongoDb,
}));

vi.mock("@/lib/services/pending-holds", () => ({
  runPendingHoldExpiration: mockRunPendingHoldExpiration,
}));

import { GET, POST } from "@/app/api/cron/expire-pending-holds/route";

describe("cron expire-pending-holds route", () => {
  const originalSecret = process.env.CRON_SECRET;

  beforeEach(() => {
    vi.clearAllMocks();
    mockGetMongoClient.mockResolvedValue({ client: true });
    mockGetMongoDb.mockResolvedValue({ db: true });
    mockRunPendingHoldExpiration.mockResolvedValue({ expiredReservationIds: ["res-1", "res-2"] });
  });

  afterEach(() => {
    if (originalSecret === undefined) {
      delete process.env.CRON_SECRET;
    } else {
      process.env.CRON_SECRET = originalSecret;
    }
  });

  it("fails closed with 503 when CRON_SECRET is not configured", async () => {
    delete process.env.CRON_SECRET;
    const req = new NextRequest("http://localhost/api/cron/expire-pending-holds", { method: "POST" });
    const res = await POST(req);
    expect(res.status).toBe(503);
    expect(mockRunPendingHoldExpiration).not.toHaveBeenCalled();
  });

  it("rejects requests without a token or with a wrong token (401)", async () => {
    process.env.CRON_SECRET = "super-secret-cron-token";

    const missingReq = new NextRequest("http://localhost/api/cron/expire-pending-holds", { method: "POST" });
    const missingRes = await POST(missingReq);
    expect(missingRes.status).toBe(401);

    const wrongReq = new NextRequest("http://localhost/api/cron/expire-pending-holds", {
      method: "GET",
      headers: { authorization: "Bearer wrong-token" },
    });
    const wrongRes = await GET(wrongReq);
    expect(wrongRes.status).toBe(401);
    expect(mockRunPendingHoldExpiration).not.toHaveBeenCalled();
  });

  it("runs hold expiration when authorized with Bearer token", async () => {
    process.env.CRON_SECRET = "super-secret-cron-token";
    const req = new NextRequest("http://localhost/api/cron/expire-pending-holds", {
      method: "POST",
      headers: { authorization: "Bearer super-secret-cron-token" },
    });

    const res = await POST(req);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toEqual({
      ok: true,
      expiredCount: 2,
      expiredReservationIds: ["res-1", "res-2"],
    });
    expect(mockRunPendingHoldExpiration).toHaveBeenCalledTimes(1);
  });

  it("runs hold expiration when authorized with x-cron-secret header", async () => {
    process.env.CRON_SECRET = "super-secret-cron-token";
    const req = new NextRequest("http://localhost/api/cron/expire-pending-holds", {
      method: "GET",
      headers: { "x-cron-secret": "super-secret-cron-token" },
    });

    const res = await GET(req);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.ok).toBe(true);
    expect(body.expiredCount).toBe(2);
    expect(mockRunPendingHoldExpiration).toHaveBeenCalledTimes(1);
  });
});
