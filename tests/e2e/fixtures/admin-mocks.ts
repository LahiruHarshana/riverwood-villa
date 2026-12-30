import type { Page, Route } from "@playwright/test";
import { applyReservationListFilters, parseReservationListFilters } from "../../../lib/admin/booking-filters";
import type { Booking } from "../../../lib/firestore/bookings";
import {
  buildDashboardSummaryFixture,
  SYNTHETIC_BOOKINGS,
  SYNTHETIC_ROOMS,
} from "./synthetic-data";
import { amenityMatchesSearch } from "../../../lib/admin/amenity-search";
import {
  createDefaultAmenities,
  createDefaultUnits,
  createMappingRows,
  createReadinessIndicators,
  type FixtureAmenity,
  type FixtureRoomUnit,
} from "./admin-api-store";

export type AdminMockOptions = {
  rooms?: typeof SYNTHETIC_ROOMS;
  bookings?: typeof SYNTHETIC_BOOKINGS;
  emptyPhysicalRooms?: boolean;
  failOnUnhandledAdminRoute?: boolean;
};

type WizardDraftState = {
  roomId: string;
  lifecycleStatus: string;
  version: number;
  wizardStep: number;
  payload: Record<string, unknown>;
  lastSavedAt: string;
};

const wizardDrafts = new Map<string, WizardDraftState>();

function mergedWizardPayload(draft: WizardDraftState) {
  return {
    ...draft.payload,
    wizardStep: draft.wizardStep,
    version: draft.version,
  };
}

export async function seedAdminSession(page: Page) {
  await page.context().addCookies([
    {
      name: "__session",
      value: "playwright-ui-fixture-session",
      url: page.url().startsWith("http") ? new URL(page.url()).origin : "http://127.0.0.1:3002",
      httpOnly: true,
      sameSite: "Strict",
    },
  ]);
}

export async function installAdminApiMocks(page: Page, options: AdminMockOptions = {}) {
  const rooms = [...(options.rooms ?? SYNTHETIC_ROOMS)];
  const bookings = [...(options.bookings ?? SYNTHETIC_BOOKINGS)];
  const units: FixtureRoomUnit[] = options.emptyPhysicalRooms ? [] : createDefaultUnits();
  const amenities: FixtureAmenity[] = createDefaultAmenities();
  const mappingRows = createMappingRows();
  const failOnUnhandled = options.failOnUnhandledAdminRoute !== false;

  await page.route("**/api/admin/**", async (route: Route) => {
    const url = new URL(route.request().url());
    const { pathname, searchParams } = url;

    if (pathname.endsWith("/dashboard/summary") && route.request().method() === "GET") {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(buildDashboardSummaryFixture()),
      });
    }

    if (pathname.endsWith("/analytics") && route.request().method() === "GET") {
      const date = searchParams.get("date") || buildDashboardSummaryFixture().propertyDate;
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ views: 42, date }),
      });
    }

    if (pathname.endsWith("/rooms") && route.request().method() === "GET") {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ rooms }),
      });
    }

    const wizardMatch = pathname.match(/\/api\/admin\/room-wizard\/([^/]+)$/);
    if (wizardMatch && route.request().method() === "GET") {
      const roomId = wizardMatch[1];
      const draft = wizardDrafts.get(roomId);
      const room = rooms.find((r) => r.id === roomId);
      if (!draft && !room) {
        return route.fulfill({ status: 404, body: JSON.stringify({ error: "Not found" }) });
      }
      const lifecycleStatus =
        draft?.lifecycleStatus ?? (room?.status === "published" ? "published" : "draft");
      const merged = draft
        ? mergedWizardPayload(draft)
        : {
            name: room?.name,
            slug: room?.slug,
            description: room?.description,
            shortDescription: room?.shortDescription,
            pricePerNight: room?.pricePerNight,
            currency: room?.currency,
            maxGuests: room?.maxGuests,
            bedrooms: room?.bedrooms,
            bathrooms: room?.bathrooms,
            amenities: room?.amenities,
            images: room?.images,
            wizardStep: 1,
            version: 1,
          };
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          roomId,
          lifecycleStatus,
          merged,
          hasUnpublishedDraft: lifecycleStatus === "draft",
          hasPublishedSnapshot: lifecycleStatus === "published",
          version: draft?.version ?? 1,
        }),
      });
    }

    if (wizardMatch && route.request().method() === "POST") {
      const roomId = wizardMatch[1];
      const body = route.request().postDataJSON() as { action?: string; version?: number };
      if (body.action === "publish") {
        const draft = wizardDrafts.get(roomId);
        if (draft && body.version != null && body.version < draft.version) {
          return route.fulfill({
            status: 409,
            contentType: "application/json",
            body: JSON.stringify({ error: "Stale draft version", code: "VERSION_CONFLICT" }),
          });
        }
        if (draft) {
          draft.lifecycleStatus = "published";
          wizardDrafts.set(roomId, draft);
        }
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({ lifecycleStatus: "published", roomId }),
        });
      }
    }

    if (wizardMatch && route.request().method() === "PATCH") {
      const roomId = wizardMatch[1];
      const body = route.request().postDataJSON() as { payload?: Record<string, unknown> };
      const existing =
        wizardDrafts.get(roomId) ??
        ({
          roomId,
          lifecycleStatus: "draft",
          version: 1,
          wizardStep: 1,
          payload: {},
          lastSavedAt: new Date().toISOString(),
        } satisfies WizardDraftState);
      const payload = body.payload ?? {};
      const nextStep =
        typeof payload.wizardStep === "number" ? payload.wizardStep : existing.wizardStep;
      const next: WizardDraftState = {
        ...existing,
        version: existing.version + 1,
        wizardStep: nextStep,
        payload: { ...existing.payload, ...payload },
        lastSavedAt: new Date().toISOString(),
      };
      wizardDrafts.set(roomId, next);
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          roomId,
          lifecycleStatus: next.lifecycleStatus,
          wizardStep: next.wizardStep,
          version: next.version,
          lastSavedAt: next.lastSavedAt,
          hasPublishedSnapshot: existing.lifecycleStatus === "published",
        }),
      });
    }

    if (pathname.endsWith("/room-wizard") && route.request().method() === "POST") {
      const body = route.request().postDataJSON() as { payload?: Record<string, unknown> };
      const payload = body.payload ?? {};
      const roomId = "fixture-room-new-draft";
      const wizardStep = typeof payload.wizardStep === "number" ? payload.wizardStep : 1;
      const draft: WizardDraftState = {
        roomId,
        lifecycleStatus: "draft",
        version: 1,
        wizardStep,
        payload,
        lastSavedAt: new Date().toISOString(),
      };
      wizardDrafts.set(roomId, draft);
      return route.fulfill({
        status: 201,
        contentType: "application/json",
        body: JSON.stringify({
          roomId,
          lifecycleStatus: "draft",
          wizardStep,
          version: 1,
          lastSavedAt: draft.lastSavedAt,
          hasPublishedSnapshot: false,
        }),
      });
    }

    const unitDetailMatch = pathname.match(/\/api\/admin\/room-units\/([^/]+)$/);
    if (unitDetailMatch && route.request().method() === "GET") {
      const unit = units.find((u) => u.id === unitDetailMatch[1]);
      if (!unit) return route.fulfill({ status: 404, body: JSON.stringify({ error: "Not found" }) });
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          unit: {
            ...unit,
            villaInclusion: unit.id === "fixture-unit-101" || unit.id === "fixture-unit-102" ? "included" : "excluded",
            upcomingAllocation: "none",
          },
          parentRoomType: { id: unit.roomTypeId, name: "Deluxe Double Room", slug: "deluxe-double" },
          configurationReadiness: "Unknown mapping",
          upcomingAllocations: [],
          roomBlocks: [],
          history: [{ at: "2026-12-22T00:00:00.000Z", action: "created", actor: "fixture" }],
        }),
      });
    }

    if (unitDetailMatch && route.request().method() === "PATCH") {
      const body = route.request().postDataJSON() as Partial<FixtureRoomUnit>;
      const idx = units.findIndex((u) => u.id === unitDetailMatch[1]);
      if (idx < 0) return route.fulfill({ status: 404, body: JSON.stringify({ error: "Not found" }) });
      units[idx] = {
        ...units[idx],
        ...body,
        id: units[idx].id,
        version: units[idx].version + 1,
      };
      return route.fulfill({ status: 200, body: JSON.stringify({ unit: units[idx] }) });
    }

    const unitArchiveMatch = pathname.match(/\/api\/admin\/room-units\/([^/]+)\/(archive|restore)$/);
    if (unitArchiveMatch && route.request().method() === "POST") {
      if (unitArchiveMatch[2] === "archive" && unitArchiveMatch[1] === "fixture-unit-103") {
        return route.fulfill({
          status: 409,
          contentType: "application/json",
          body: JSON.stringify({ error: "Active reservation blocks archive for this physical room." }),
        });
      }
      const idx = units.findIndex((u) => u.id === unitArchiveMatch[1]);
      if (idx < 0) return route.fulfill({ status: 404, body: JSON.stringify({ error: "Not found" }) });
      units[idx] = {
        ...units[idx],
        operationalStatus: unitArchiveMatch[2] === "archive" ? "archived" : "in_service",
        version: units[idx].version + 1,
      };
      return route.fulfill({ status: 200, body: JSON.stringify({ unit: units[idx] }) });
    }

    if (pathname.endsWith("/room-units") && route.request().method() === "GET") {
      let filtered = [...units];
      const roomTypeId = searchParams.get("roomTypeId");
      const operationalStatus = searchParams.get("operationalStatus");
      const search = searchParams.get("search")?.toLowerCase();
      if (roomTypeId) filtered = filtered.filter((u) => u.roomTypeId === roomTypeId);
      if (operationalStatus) filtered = filtered.filter((u) => u.operationalStatus === operationalStatus);
      if (search) {
        filtered = filtered.filter(
          (u) =>
            u.roomNumber.toLowerCase().includes(search) ||
            (u.internalName ?? "").toLowerCase().includes(search)
        );
      }
      const floor = searchParams.get("floor");
      const villa = searchParams.get("villa");
      if (floor) filtered = filtered.filter((u) => (u.floor ?? "") === floor);
      if (villa === "included") filtered = filtered.filter((u) => u.id === "fixture-unit-101" || u.id === "fixture-unit-102");
      if (villa === "excluded") filtered = filtered.filter((u) => u.id !== "fixture-unit-101" && u.id !== "fixture-unit-102");
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          units: filtered.map((unit) => ({
            ...unit,
            villaInclusion: unit.id === "fixture-unit-101" || unit.id === "fixture-unit-102" ? "included" : "excluded",
            upcomingAllocation: "none",
          })),
          counts: {
            total: filtered.length,
            configured: filtered.filter((u) => u.operationalStatus !== "archived").length,
            in_service: filtered.filter((u) => u.operationalStatus === "in_service").length,
            out_of_service: filtered.filter((u) => u.operationalStatus === "out_of_service").length,
            archived: filtered.filter((u) => u.operationalStatus === "archived").length,
          },
        }),
      });
    }

    if (pathname.endsWith("/room-units/bulk") && route.request().method() === "POST") {
      const body = route.request().postDataJSON() as { preview?: boolean; batch?: { quantity?: number } };
      const quantity = body.batch?.quantity ?? 4;
      const roomNumbers = Array.from({ length: quantity }, (_, i) => `A${String(i + 1).padStart(2, "0")}`);
      if (body.preview) {
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({
            roomNumbers,
            conflicts: { internalDuplicates: [], externalDuplicates: ["A01"] },
          }),
        });
      }
      return route.fulfill({ status: 201, body: JSON.stringify({ units: [] }) });
    }

    if (pathname.endsWith("/inventory-mapping") && route.request().method() === "GET") {
      const conflictsOnly = searchParams.get("conflicts") === "1";
      const rows = conflictsOnly ? mappingRows.filter((r) => r.conflictCount > 0) : mappingRows;
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ rows }),
      });
    }

    if (pathname.endsWith("/inventory-mapping") && route.request().method() === "PATCH") {
      const body = route.request().postDataJSON() as {
        roomTypeId: string;
        proposedUnitIds: string[];
        approvalStatus: string;
        mappingVersion?: number;
      };
      const idx = mappingRows.findIndex((row) => row.roomTypeId === body.roomTypeId);
      if (idx < 0) return route.fulfill({ status: 404, body: JSON.stringify({ error: "Not found" }) });
      if (typeof body.mappingVersion === "number" && body.mappingVersion !== mappingRows[idx].mappingVersion) {
        return route.fulfill({
          status: 409,
          contentType: "application/json",
          body: JSON.stringify({ error: "Mapping was modified by another process.", code: "STALE_VERSION" }),
        });
      }
      mappingRows[idx] = {
        ...mappingRows[idx],
        proposedUnitIds: body.proposedUnitIds,
        approvalStatus: body.approvalStatus,
        mappingVersion: mappingRows[idx].mappingVersion + 1,
        conflictCount: 0,
      };
      return route.fulfill({ status: 200, body: JSON.stringify({ row: mappingRows[idx] }) });
    }

    if (pathname.endsWith("/inventory-mapping/validate") && route.request().method() === "POST") {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ orphanBookings: 0, duplicateAssignments: 1, unmappedListings: 1 }),
      });
    }

    if (pathname.endsWith("/inventory-readiness") && route.request().method() === "GET") {
      const indicators = createReadinessIndicators();
      const readyCount = indicators.filter((i) => i.state === "ready").length;
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          indicators,
          productionActivationReady: false,
          summary: {
            readyCount,
            totalChecks: indicators.length,
            outstanding: indicators.length - readyCount,
            criticalBlockers: indicators.filter((i) => i.state === "conflict").length,
            verifiedAt: "2026-12-22T12:00:00.000Z",
          },
        }),
      });
    }

    if (pathname.endsWith("/room-amenities") && route.request().method() === "GET") {
      let filtered = [...amenities];
      const search = searchParams.get("search");
      const category = searchParams.get("category");
      const active = searchParams.get("active");
      if (category) filtered = filtered.filter((a) => a.category === category);
      if (active === "true") filtered = filtered.filter((a) => a.active);
      if (active === "false") filtered = filtered.filter((a) => !a.active);
      if (search?.trim()) {
        filtered = filtered.filter((a) =>
          amenityMatchesSearch(search, {
            id: a.key,
            label: a.displayName,
            category: a.category,
            key: a.key,
          })
        );
      }
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ amenities: filtered }),
      });
    }

    if (pathname.endsWith("/room-amenities") && route.request().method() === "POST") {
      const body = route.request().postDataJSON() as { displayName: string; category: string; key?: string };
      const created: FixtureAmenity = {
        id: `amenity-${amenities.length + 1}`,
        key: body.key || `custom_${amenities.length + 1}`,
        displayName: body.displayName,
        category: body.category,
        active: true,
        usageCount: 0,
        displayOrder: amenities.length + 1,
      };
      amenities.push(created);
      return route.fulfill({ status: 201, body: JSON.stringify({ amenity: created }) });
    }

    const amenityMatch = pathname.match(/\/api\/admin\/room-amenities\/([^/]+)$/);
    if (amenityMatch && route.request().method() === "PATCH") {
      const body = route.request().postDataJSON() as Partial<FixtureAmenity>;
      const idx = amenities.findIndex((a) => a.id === amenityMatch[1]);
      if (idx < 0) return route.fulfill({ status: 404, body: JSON.stringify({ error: "Not found" }) });
      amenities[idx] = { ...amenities[idx], ...body, id: amenities[idx].id };
      return route.fulfill({ status: 200, body: JSON.stringify({ amenity: amenities[idx] }) });
    }

    if (amenityMatch && route.request().method() === "POST") {
      const body = route.request().postDataJSON() as { action?: string };
      const idx = amenities.findIndex((a) => a.id === amenityMatch[1]);
      if (idx < 0) return route.fulfill({ status: 404, body: JSON.stringify({ error: "Not found" }) });
      amenities[idx] = {
        ...amenities[idx],
        active: body.action === "restore",
      };
      return route.fulfill({ status: 200, body: JSON.stringify({ amenity: amenities[idx] }) });
    }

    if (pathname.endsWith("/room-units") && route.request().method() === "POST") {
      const body = route.request().postDataJSON() as Partial<FixtureRoomUnit> & {
        roomNumber: string;
        roomTypeId: string;
      };
      if (units.some((u) => u.roomNumber.toUpperCase() === body.roomNumber.toUpperCase())) {
        return route.fulfill({
          status: 409,
          contentType: "application/json",
          body: JSON.stringify({ error: "Room number already exists for this property." }),
        });
      }
      const created: FixtureRoomUnit = {
        id: `fixture-unit-${units.length + 1}`,
        roomTypeId: body.roomTypeId,
        roomNumber: body.roomNumber,
        normalizedRoomNumber: body.roomNumber.toUpperCase(),
        internalName: body.internalName,
        floor: body.floor,
        operationalStatus: "in_service",
        version: 1,
      };
      units.push(created);
      return route.fulfill({ status: 201, body: JSON.stringify({ unit: created }) });
    }

    if (pathname.endsWith("/villa-configuration") && route.request().method() === "GET") {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          configuration: {
            id: "villa-config",
            name: "Entire Villa",
            description: "Shared inventory configuration",
            enabled: false,
            includedUnitIds: ["fixture-unit-101", "fixture-unit-102"],
            excludedUnitIds: ["fixture-unit-103"],
            mappingApproved: false,
            configurationVersion: 1,
            maxGuests: 8,
          },
          publicActivationEnabled: false,
        }),
      });
    }

    if (pathname.endsWith("/villa-configuration") && route.request().method() === "PATCH") {
      const body = route.request().postDataJSON() as Record<string, unknown>;
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          configuration: {
            id: "villa-config",
            name: body.name ?? "Entire Villa",
            description: body.description,
            enabled: false,
            includedUnitIds: body.includedUnitIds ?? [],
            excludedUnitIds: body.excludedUnitIds ?? [],
            mappingApproved: false,
            configurationVersion: 2,
          },
        }),
      });
    }

    const roomMatch = pathname.match(/\/api\/admin\/rooms\/([^/]+)$/);
    if (roomMatch && route.request().method() === "GET") {
      const room = rooms.find((r) => r.id === roomMatch[1]);
      if (!room) {
        return route.fulfill({ status: 404, body: JSON.stringify({ error: "Not found" }) });
      }
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ room }),
      });
    }

    if ((pathname.endsWith("/reservations") || pathname.endsWith("/bookings")) && route.request().method() === "GET" && !pathname.includes("/reservations/")) {
      const parsedFilters = parseReservationListFilters(searchParams);
      const asBookings: Booking[] = bookings.map((booking) => ({
        ...booking,
        checkIn: new Date(booking.checkIn),
        checkOut: new Date(booking.checkOut),
        createdAt: new Date(booking.createdAt),
      }));
      const filtered = applyReservationListFilters(
        asBookings,
        parsedFilters,
        buildDashboardSummaryFixture().propertyDate
      ).map((booking) => ({
        ...booking,
        checkIn: booking.checkIn.toISOString(),
        checkOut: booking.checkOut.toISOString(),
        createdAt: booking.createdAt.toISOString(),
        source: null,
        paymentStatusLabel: "Not recorded",
        outstandingBalanceLabel: "Not recorded",
        reference: booking.bookingReference || booking.id,
        version: 0,
      }));
      const page = Number(searchParams.get("page") || 1);
      const pageSize = Number(searchParams.get("pageSize") || filtered.length || 20);
      const paged = pathname.endsWith("/reservations") ? filtered.slice((page - 1) * pageSize, page * pageSize) : filtered;
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          bookings: paged,
          reservations: paged,
          total: filtered.length,
          page,
          pageSize,
        }),
      });
    }

    if (pathname.endsWith("/bookings") && route.request().method() === "GET") {
      const parsedFilters = parseReservationListFilters(searchParams);
      const asBookings: Booking[] = bookings.map((booking) => ({
        ...booking,
        checkIn: new Date(booking.checkIn),
        checkOut: new Date(booking.checkOut),
        createdAt: new Date(booking.createdAt),
      }));
      const filtered = applyReservationListFilters(
        asBookings,
        parsedFilters,
        buildDashboardSummaryFixture().propertyDate
      ).map((booking) => ({
        ...booking,
        checkIn: booking.checkIn.toISOString(),
        checkOut: booking.checkOut.toISOString(),
        createdAt: booking.createdAt.toISOString(),
      }));

      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ bookings: filtered }),
      });
    }

    const reservationMatch = pathname.match(/\/api\/admin\/reservations\/([^/]+)(?:\/(transition|notes|modify|assign|events))?$/);
    if (reservationMatch) {
      const booking = bookings.find((b) => b.id === reservationMatch[1]);
      if (!booking) {
        return route.fulfill({ status: 404, body: JSON.stringify({ error: "Not found" }) });
      }
      const reservation = {
        ...booking,
        reference: booking.bookingReference || booking.id,
        source: null,
        paymentStatusLabel: "Not recorded",
        paymentMethod: null,
        outstandingBalanceLabel: "Not recorded",
        historicalTotal: booking.total ?? null,
        historicalCurrency: booking.currency || "USD",
        guest: { name: booking.guestName, email: booking.guestEmail, phone: booking.guestPhone },
        nights: 2,
        items: [
          {
            id: `legacy-${booking.id}`,
            synthetic: true,
            roomTypeName: booking.roomName,
            quantity: 1,
            assignedUnitIds: [],
          },
        ],
        assignmentUnavailableReason: "Physical room assignment is unavailable while Inventory V2 is disabled.",
        inventoryAuthority: "roomBlocks",
        version: 0,
        internalNotes: null,
      };
      if (route.request().method() === "GET") {
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({ reservation, booking, events: [] }),
        });
      }
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ reservation, booking, events: [{ id: "evt-1", type: "status_change", createdAt: new Date().toISOString() }] }),
      });
    }

    const bookingMatch = pathname.match(/\/api\/admin\/bookings\/([^/]+)$/);
    if (bookingMatch) {
      const booking = bookings.find((b) => b.id === bookingMatch[1]);
      if (route.request().method() === "GET") {
        if (!booking) {
          return route.fulfill({ status: 404, body: JSON.stringify({ error: "Not found" }) });
        }
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({ booking }),
        });
      }
      if (route.request().method() === "PATCH") {
        return route.fulfill({ status: 200, body: JSON.stringify({ ok: true }) });
      }
      if (route.request().method() === "DELETE") {
        return route.fulfill({ status: 200, body: JSON.stringify({ ok: true }) });
      }
    }

    if (pathname.endsWith("/rate-plans/catalog") && route.request().method() === "GET") {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          rooms: rooms.map((room) => ({
            id: room.id,
            name: room.name,
            slug: room.slug,
            thumbnail: room.images?.[0] || null,
            pricePerNight: room.pricePerNight,
            currency: "USD",
            maxGuests: room.maxGuests,
            publicationStatus: "published",
            inventoryConfigurationStatus: "unmapped",
            physicalRoomCount: 0,
          })),
          villa: null,
          publicBookingEnabled: false,
        }),
      });
    }

    if (pathname.endsWith("/rate-plans") && route.request().method() === "GET") {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          plans: [],
          summary: { total: 0, active: 0, drafts: 0, inactive: 0, needsAttention: 0 },
          configurationOnly: true,
          publicBookingEnabled: false,
        }),
      });
    }

    const message = `Unhandled admin mock route: ${pathname}`;
    if (failOnUnhandled) {
      return route.fulfill({
        status: 500,
        contentType: "application/json",
        body: JSON.stringify({ error: message }),
      });
    }
    return route.fulfill({
      status: 501,
      contentType: "application/json",
      body: JSON.stringify({ error: message }),
    });
  });
}

export async function prepareMockedAdminPage(page: Page, options?: AdminMockOptions) {
  await installAdminApiMocks(page, options);
  await page.goto("/admin/login");
  await seedAdminSession(page);
}