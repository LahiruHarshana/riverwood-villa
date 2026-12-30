import { createHash, randomBytes } from "node:crypto";
import { MongoServerError, ObjectId, type ClientSession, type Db, type MongoClient } from "mongodb";
import { COLLECTION_NAMES, roomsCollectionName } from "@/lib/db/collections";
import { evaluateStayAgainstCalendarRestrictions } from "@/lib/domain/calendar/restrictions";
import { DomainError } from "@/lib/domain/errors";
import { minorToMajor } from "@/lib/domain/money/money";
import {
  applyPriceDecision,
  assertLegacyCreateSupported,
  MANUAL_BOOKING_SOURCE_LABELS,
  MANUAL_BOOKING_SOURCES,
  normalizeManualSource,
  quotedRoomTotal,
} from "@/lib/domain/reservations/manual-booking";
import { isInventoryV2Enabled } from "@/lib/config/inventory-mode";
import { searchAvailability } from "@/lib/services/availability";
import { getBookingSettings } from "@/lib/services/booking-settings";
import { effectiveAdminConfirmationMode } from "@/lib/domain/settings/policy";
import { loadActiveRestrictions } from "@/lib/services/calendar-restrictions";
import {
  allocateEntireVillaInSession,
  allocateMultipleRoomsInSession,
} from "@/lib/services/inventory-allocation";
import { getReservationDetail } from "@/lib/services/reservations";
import { validateStayRange } from "@/lib/services/stay-dates";
import { getVillaConfiguration } from "@/lib/services/villa-inventory";
import {
  manualBookingCreateSchema,
  manualBookingPreviewSchema,
  type ManualBookingPreviewInput,
} from "@/lib/validation/manual-booking";

type Actor = { uid: string };

type RoomDoc = {
  _id: ObjectId;
  name?: string;
  pricePerNight?: number;
  currency?: string;
  maxGuests?: number;
  isAvailable?: boolean;
  status?: string;
};

function requestHash(payload: unknown): string {
  return createHash("sha256").update(JSON.stringify(payload)).digest("hex");
}

function feeState(percent: number | null): "unconfigured" | "configured_zero" | "configured" {
  if (percent == null) return "unconfigured";
  if (percent === 0) return "configured_zero";
  return "configured";
}

async function withTransaction<T>(client: MongoClient, fn: (session: ClientSession) => Promise<T>): Promise<T> {
  const session = client.startSession();
  try {
    let result!: T;
    await session.withTransaction(async () => {
      result = await fn(session);
    });
    return result;
  } catch (error) {
    if (error instanceof DomainError) throw error;
    if (error instanceof MongoServerError && error.code === 11000) {
      throw new DomainError("INVENTORY_CONFLICT", "Requested inventory is no longer available.");
    }
    if (
      String((error as Error)?.message || "").includes("Transaction numbers are only allowed") ||
      String((error as Error)?.message || "").includes("replica set")
    ) {
      throw new DomainError("TRANSACTION_UNAVAILABLE", "MongoDB transactions are unavailable. Refusing unsafe partial writes.");
    }
    throw error;
  } finally {
    await session.endSession();
  }
}

async function replayIdempotency(db: Db, key: string, hash: string) {
  const existing = await db.collection(COLLECTION_NAMES.idempotencyKeys).findOne({ key });
  if (!existing) return null;
  if (existing.requestHash && existing.requestHash !== hash) {
    throw new DomainError("IDEMPOTENCY_CONFLICT", "Idempotency key reused with a different request.");
  }
  const bookingId = existing.reservationId ? String(existing.reservationId) : existing.result?.reservation?.id;
  if (!bookingId) return existing.result ?? null;
  return getReservationDetail(db, String(bookingId));
}

function bookingReference() {
  return `RW-M-${randomBytes(4).toString("hex").toUpperCase()}`;
}

async function loadRooms(db: Db, roomTypeIds: string[], session?: ClientSession) {
  const ids = roomTypeIds.filter((id) => ObjectId.isValid(id)).map((id) => new ObjectId(id));
  if (ids.length !== roomTypeIds.length) {
    throw new DomainError("VALIDATION_ERROR", "One or more room types are invalid.");
  }
  const rooms = (await db
    .collection(roomsCollectionName())
    .find({ _id: { $in: ids } }, { session })
    .toArray()) as RoomDoc[];
  const byId = new Map(rooms.map((room) => [room._id.toString(), room]));
  for (const id of roomTypeIds) {
    if (!byId.has(id)) throw new DomainError("MISSING_ROOM_TYPE", "The selected room type was not found.");
  }
  return byId;
}

async function evaluateManualBooking(db: Db, input: ManualBookingPreviewInput, session?: ClientSession) {
  const settings = await getBookingSettings(db, session);
  const stay = validateStayRange(input.checkIn, input.checkOut, {
    minStayNights: settings.minStayNights,
    maxStayNights: settings.maxStayNights,
  });
  const inventoryV2Enabled = isInventoryV2Enabled();
  const guests = input.adults + input.children;
  const source = normalizeManualSource(input.source);

  assertLegacyCreateSupported({
    inventoryV2Enabled,
    bookingMode: input.bookingMode,
    items: input.items,
  });

  if (inventoryV2Enabled && input.bookingMode === "rooms" && input.items.length > 1 && !settings.multiRoomEnabled) {
    throw new DomainError("FEATURE_DISABLED", "Multi-room booking is disabled in booking settings.");
  }

  const currency = (input.currency || settings.baseCurrency || "USD").toUpperCase();
  const lines: Array<{
    roomTypeId: string | null;
    roomTypeName: string;
    quantity: number;
    pricePerNight: number;
    lineTotal: number;
    currency: string;
    available: boolean;
    unavailableReasons: string[];
  }> = [];

  if (input.bookingMode === "entire_villa") {
    if (!inventoryV2Enabled) {
      throw new DomainError(
        "FEATURE_DISABLED",
        "Entire-villa bookings cannot be created while Inventory V2 is disabled. Legacy inventory can allocate only one room type."
      );
    }
    if (!settings.entireVillaEnabled) {
      throw new DomainError("FEATURE_DISABLED", "Entire villa booking is disabled.");
    }
    const villa = await getVillaConfiguration(db, session);
    if (!villa || villa.basePriceMinor == null) {
      throw new DomainError("VALIDATION_ERROR", "Entire-villa price is not recorded.");
    }
    const villaCurrency = String(villa.currency || settings.baseCurrency || "USD");
    if (villaCurrency !== currency) {
      throw new DomainError("EXCHANGE_RATE_REQUIRED", `Missing exchange rate for ${villaCurrency} → ${currency}.`);
    }
    const availability = await searchAvailability(
      db,
      {
        checkInKey: input.checkIn,
        checkOutKey: input.checkOut,
        adults: input.adults,
        children: input.children,
        mode: "entire_villa",
        publicOnly: false,
      },
      session
    );
    const pricePerNight = minorToMajor(villa.basePriceMinor);
    lines.push({
      roomTypeId: null,
      roomTypeName: villa.publicDisplayName || villa.name || "Entire villa",
      quantity: 1,
      pricePerNight,
      lineTotal: quotedRoomTotal(pricePerNight, stay.nights, 1),
      currency,
      available: Boolean(availability.villa?.available),
      unavailableReasons: availability.villa?.unavailableReasons || [],
    });
  } else {
    if (!input.items.length) {
      throw new DomainError("VALIDATION_ERROR", "Select at least one room.");
    }
    const rooms = await loadRooms(
      db,
      input.items.map((item) => item.roomTypeId),
      session
    );

    for (const item of input.items) {
      const room = rooms.get(item.roomTypeId)!;
      if (room.isAvailable === false || (room.status && room.status !== "active")) {
        throw new DomainError("INVENTORY_CONFLICT", `${room.name || "Room"} is not available for booking.`);
      }
      if (typeof room.maxGuests === "number" && guests > room.maxGuests * item.quantity) {
        throw new DomainError("VALIDATION_ERROR", `Guest count exceeds the configured capacity of ${room.name || "this room"}.`);
      }
      const roomCurrency = String(room.currency || settings.baseCurrency || "USD");
      if (roomCurrency !== currency) {
        throw new DomainError("EXCHANGE_RATE_REQUIRED", `Missing exchange rate for ${roomCurrency} → ${currency}.`);
      }
      if (typeof room.pricePerNight !== "number") {
        throw new DomainError("VALIDATION_ERROR", `Price is not recorded for ${room.name || "this room"}.`);
      }

      const rules = await loadActiveRestrictions(db, input.checkIn, input.checkOut);
      const restriction = evaluateStayAgainstCalendarRestrictions({
        checkIn: input.checkIn,
        checkOut: input.checkOut,
        rules,
        roomTypeId: item.roomTypeId,
        villaConfigurationId: null,
        ratePlanId: null,
        globalMaxStayNights: settings.maxStayNights,
      });

      const unavailableReasons = [...restriction.reasons];
      let available = restriction.ok;

      if (!inventoryV2Enabled) {
        const conflict = await db.collection("roomBlocks").findOne(
          {
            roomId: item.roomTypeId,
            dateKey: { $in: stay.nightKeys },
            active: { $ne: false },
          },
          { session }
        );
        if (conflict) {
          available = false;
          unavailableReasons.push("This room is no longer available for the selected dates.");
        }
      } else {
        const availability = await searchAvailability(
          db,
          {
            checkInKey: input.checkIn,
            checkOutKey: input.checkOut,
            adults: input.adults,
            children: input.children,
            roomCount: item.quantity,
            roomTypeIds: [item.roomTypeId],
            mode: "rooms",
            publicOnly: false,
          },
          session
        );
        const match = availability.roomTypes.find((row) => row.roomTypeId === item.roomTypeId);
        if (!match?.available) {
          available = false;
          unavailableReasons.push(...(match?.unavailableReasons || ["Requested rooms are unavailable."]));
        }
      }

      lines.push({
        roomTypeId: item.roomTypeId,
        roomTypeName: room.name || "Room",
        quantity: item.quantity,
        pricePerNight: room.pricePerNight,
        lineTotal: quotedRoomTotal(room.pricePerNight, stay.nights, item.quantity),
        currency,
        available,
        unavailableReasons,
      });
    }
  }

  const quotedTotal = lines.reduce((sum, line) => sum + line.lineTotal, 0);
  const taxState = feeState(settings.taxPercent);
  const serviceState = feeState(settings.serviceChargePercent);
  const taxes = taxState === "unconfigured" ? null : Math.round(quotedTotal * ((settings.taxPercent || 0) / 100) * 100) / 100;
  const serviceCharges =
    serviceState === "unconfigured" ? null : Math.round(quotedTotal * ((settings.serviceChargePercent || 0) / 100) * 100) / 100;
  const quotedGrandTotal = quotedTotal + (taxes || 0) + (serviceCharges || 0);
  const available = lines.every((line) => line.available);

  let duplicateExternalReference = false;
  if (input.externalReference) {
    const existing = await db.collection(COLLECTION_NAMES.bookings).findOne(
      { externalReference: input.externalReference },
      { session }
    );
    duplicateExternalReference = Boolean(existing);
  }

  const price =
    input.priceDecision != null
      ? applyPriceDecision({
          quotedTotal: quotedGrandTotal,
          priceDecision: input.priceDecision,
          adjustedTotal: input.adjustedTotal,
          adjustmentReason: input.adjustmentReason,
        })
      : { total: quotedGrandTotal, adjustment: null };

  return {
    settings,
    stay,
    guests,
    source,
    currency,
    lines,
    quotedTotal,
    quotedGrandTotal,
    taxes: { state: taxState, amount: taxes },
    serviceCharges: { state: serviceState, amount: serviceCharges },
    available,
    duplicateExternalReference,
    price,
    inventoryAuthority: inventoryV2Enabled ? "inventoryNights" : "roomBlocks",
    inventoryV2Enabled,
  };
}

export async function getManualBookingCatalog(db: Db) {
  const settings = await getBookingSettings(db);
  const rooms = (await db.collection(roomsCollectionName()).find({}).sort({ name: 1 }).toArray()) as RoomDoc[];
  const villa = isInventoryV2Enabled() ? await getVillaConfiguration(db) : null;
  return {
    inventoryV2Enabled: isInventoryV2Enabled(),
    inventoryAuthority: isInventoryV2Enabled() ? "inventoryNights" : "roomBlocks",
    multiRoomSupported: isInventoryV2Enabled() && settings.multiRoomEnabled,
    entireVillaSupported: isInventoryV2Enabled() && settings.entireVillaEnabled,
    unsupportedReason: isInventoryV2Enabled()
      ? null
      : "Multi-room and entire-villa bookings cannot be created while Inventory V2 is disabled. Legacy inventory can allocate only one room.",
    sources: MANUAL_BOOKING_SOURCES.map((value) => ({ value, label: MANUAL_BOOKING_SOURCE_LABELS[value] })),
    paymentMethods: settings.paymentMethods,
    confirmationMode: effectiveAdminConfirmationMode(settings),
    currency: settings.baseCurrency,
    rooms: rooms.map((room) => ({
      id: room._id.toString(),
      name: room.name || "Room",
      pricePerNight: typeof room.pricePerNight === "number" ? room.pricePerNight : null,
      currency: room.currency || settings.baseCurrency,
      maxGuests: room.maxGuests ?? null,
      available: room.isAvailable !== false && (!room.status || room.status === "active"),
    })),
    villa: villa
      ? {
          id: villa._id.toString(),
          name: villa.publicDisplayName || villa.name,
          basePriceMinor: villa.basePriceMinor ?? null,
          currency: villa.currency || settings.baseCurrency,
        }
      : null,
    publicRatePlansActivated: false,
  };
}

export async function previewManualBooking(db: Db, raw: unknown) {
  const input = manualBookingPreviewSchema.parse(raw);
  const evaluated = await evaluateManualBooking(db, input);
  return {
    previewOnly: true,
    bookingCreated: false,
    inventoryHeld: false,
    publicRatePlansActivated: false,
    available: evaluated.available,
    inventoryAuthority: evaluated.inventoryAuthority,
    inventoryV2Enabled: evaluated.inventoryV2Enabled,
    duplicateExternalReference: evaluated.duplicateExternalReference,
    stay: {
      checkIn: input.checkIn,
      checkOut: input.checkOut,
      nights: evaluated.stay.nights,
      adults: input.adults,
      children: input.children,
      guests: evaluated.guests,
    },
    lines: evaluated.lines,
    quote: {
      currency: evaluated.currency,
      quotedAccommodationTotal: evaluated.quotedTotal,
      taxes: evaluated.taxes,
      serviceCharges: evaluated.serviceCharges,
      quotedTotal: evaluated.quotedGrandTotal,
      deposit: null,
      fx: null,
      pricingSource: "room_base",
    },
    priceDecision: input.priceDecision || null,
    payableTotal: evaluated.price.total,
    adjustment: evaluated.price.adjustment,
    notice: evaluated.available
      ? "Availability and price were calculated on the server. No inventory is held until the reservation is created."
      : "The selected stay is not available. Existing reservations were not changed.",
  };
}

export async function createManualBooking(client: MongoClient, db: Db, raw: unknown, actor: Actor) {
  const input = manualBookingCreateSchema.parse(raw);
  const hash = requestHash({ ...input, idempotencyKey: undefined });
  const replay = await replayIdempotency(db, input.idempotencyKey, hash);
  if (replay) return replay;

  const bookingId = new ObjectId();
  await withTransaction(client, async (session) => {
    const existing = await db.collection(COLLECTION_NAMES.idempotencyKeys).findOne({ key: input.idempotencyKey }, { session });
    if (existing) {
      if (existing.requestHash && existing.requestHash !== hash) {
        throw new DomainError("IDEMPOTENCY_CONFLICT", "Idempotency key reused with a different request.");
      }
      return;
    }

    const evaluated = await evaluateManualBooking(db, input, session);
    if (!evaluated.available) {
      throw new DomainError("INVENTORY_CONFLICT", "Requested dates conflict with existing inventory.", {
        details: { lines: evaluated.lines },
      });
    }

    const now = new Date();
    const status = effectiveAdminConfirmationMode(evaluated.settings) === "automatic" ? "confirmed" : "pending";
    const reference = bookingReference();
    const primaryRoom = evaluated.lines[0];
    const snapshot = {
      immutable: true,
      quotedAt: now.toISOString(),
      currency: evaluated.currency,
      pricingSource: "room_base",
      publicRatePlansActivated: false,
      nights: evaluated.stay.nights,
      lines: evaluated.lines.map((line) => ({
        roomTypeId: line.roomTypeId,
        roomTypeName: line.roomTypeName,
        quantity: line.quantity,
        pricePerNight: line.pricePerNight,
        lineTotal: line.lineTotal,
      })),
      quotedAccommodationTotal: evaluated.quotedTotal,
      taxes: evaluated.taxes,
      serviceCharges: evaluated.serviceCharges,
      quotedTotal: evaluated.quotedGrandTotal,
      priceDecision: input.priceDecision,
      adjustment: evaluated.price.adjustment
        ? { ...evaluated.price.adjustment, actorUid: actor.uid }
        : null,
      total: evaluated.price.total,
      deposit: null,
      fx: null,
      inventoryAuthority: evaluated.inventoryAuthority,
    };

    await db.collection(COLLECTION_NAMES.bookings).insertOne(
      {
        _id: bookingId,
        bookingReference: reference,
        reference,
        roomId: primaryRoom.roomTypeId || "",
        roomName: primaryRoom.roomTypeName,
        guestName: input.guestName,
        guestEmail: input.guestEmail,
        guestPhone: input.guestPhone,
        guest: {
          name: input.guestName,
          email: input.guestEmail,
          phone: input.guestPhone,
          adults: input.adults,
          children: input.children,
        },
        checkIn: evaluated.stay.checkIn,
        checkOut: evaluated.stay.checkOut,
        checkInKey: input.checkIn,
        checkOutKey: input.checkOut,
        nightKeys: evaluated.stay.nightKeys,
        guests: evaluated.guests,
        adults: input.adults,
        children: input.children,
        nights: evaluated.stay.nights,
        total: evaluated.price.total,
        currency: evaluated.currency,
        paymentMethod: input.paymentMethod,
        paymentStatus: "unpaid",
        status,
        source: evaluated.source,
        externalReference: input.externalReference || null,
        specialRequests: input.specialRequests || "",
        internalNotes: input.internalNotes || "",
        bookingMode: input.bookingMode,
        pricingSnapshot: snapshot,
        confirmationMode: evaluated.settings.confirmationMode,
        version: 0,
        whatsappSent: false,
        createdAt: now,
        updatedAt: now,
        createdBy: actor.uid,
      },
      { session }
    );

    const itemIds: ObjectId[] = [];
    for (const line of evaluated.lines) {
      const itemId = new ObjectId();
      itemIds.push(itemId);
      await db.collection(COLLECTION_NAMES.reservationItems).insertOne(
        {
          _id: itemId,
          bookingId,
          roomTypeId: line.roomTypeId && ObjectId.isValid(line.roomTypeId) ? new ObjectId(line.roomTypeId) : null,
          roomTypeName: line.roomTypeName,
          quantity: line.quantity,
          assignedUnitIds: [],
          guests: { adults: input.adults, children: input.children, infants: 0 },
          status: "active",
          createdAt: now,
          updatedAt: now,
        },
        { session }
      );
    }

    if (!evaluated.inventoryV2Enabled) {
      const roomId = primaryRoom.roomTypeId!;
      await db.collection("roomBlocks").insertMany(
        evaluated.stay.nightKeys.map((dateKey) => ({
          roomId,
          roomObjectId: new ObjectId(roomId),
          roomName: primaryRoom.roomTypeName,
          bookingId: bookingId.toString(),
          bookingObjectId: bookingId,
          dateKey,
          type: "booking",
          status,
          active: true,
          source: evaluated.source,
          createdAt: now,
          updatedAt: now,
        })),
        { session, ordered: true }
      );
    } else if (input.bookingMode === "entire_villa") {
      const allocation = await allocateEntireVillaInSession(db, session, {
        reservationId: bookingId.toString(),
        checkInKey: input.checkIn,
        checkOutKey: input.checkOut,
        allocationType: status === "pending" ? "pending_hold" : "reservation",
        status,
        source: evaluated.source,
        createdBy: actor.uid,
      });
      if (itemIds[0]) {
        await db.collection(COLLECTION_NAMES.reservationItems).updateOne(
          { _id: itemIds[0] },
          { $set: { assignedUnitIds: [...new Set(allocation.allocated.map((night) => new ObjectId(night.unitId)))] } },
          { session }
        );
      }
    } else {
      for (const [index, line] of evaluated.lines.entries()) {
        const allocation = await allocateMultipleRoomsInSession(db, session, {
          reservationId: bookingId.toString(),
          checkInKey: input.checkIn,
          checkOutKey: input.checkOut,
          lines: [
            {
              roomTypeId: line.roomTypeId!,
              quantity: line.quantity,
              reservationItemId: itemIds[index]?.toString(),
            },
          ],
          allocationType: status === "pending" ? "pending_hold" : "reservation",
          status,
          source: evaluated.source,
          createdBy: actor.uid,
        });
        if (itemIds[index]) {
          await db.collection(COLLECTION_NAMES.reservationItems).updateOne(
            { _id: itemIds[index] },
            { $set: { assignedUnitIds: [...new Set(allocation.allocated.map((night) => new ObjectId(night.unitId)))] } },
            { session }
          );
        }
      }
    }

    await db.collection(COLLECTION_NAMES.reservationEvents).insertOne(
      {
        bookingId,
        type: "created",
        actorUid: actor.uid,
        toStatus: status,
        payload: {
          source: evaluated.source,
          bookingMode: input.bookingMode,
          priceDecision: input.priceDecision,
          inventoryAuthority: evaluated.inventoryAuthority,
        },
        idempotencyKey: input.idempotencyKey,
        createdAt: now,
      },
      { session }
    );

    await db.collection(COLLECTION_NAMES.idempotencyKeys).insertOne(
      {
        key: input.idempotencyKey,
        requestHash: hash,
        reservationId: bookingId,
        createdAt: now,
        expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
      },
      { session }
    );
  });

  const stored = await db.collection(COLLECTION_NAMES.idempotencyKeys).findOne({ key: input.idempotencyKey });
  const id = stored?.reservationId ? String(stored.reservationId) : bookingId.toString();
  const detail = await getReservationDetail(db, id);
  await notifyManualBookingCreated(db, id, String(detail.reservation.status || "pending"));
  return getReservationDetail(db, id);
}

export async function notifyManualBookingCreated(db: Db, bookingId: string, status: string) {
  const { enqueueAndProcess } = await import("@/lib/services/notification-outbox");
  await enqueueAndProcess(db, bookingId, status === "confirmed" ? "staff_confirmation" : "booking_request");
  return { attempted: true, delivered: false, reason: "Notification delivery is recorded separately from reservation creation." };
}
