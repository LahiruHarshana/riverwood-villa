import { createHash } from "node:crypto";
import {
  MongoServerError,
  ObjectId,
  type ClientSession,
  type Db,
  type Filter,
  type MongoClient,
} from "mongodb";
import { COLLECTION_NAMES, roomsCollectionName } from "@/lib/db/collections";
import { evaluateStayAgainstCalendarRestrictions } from "@/lib/domain/calendar/restrictions";
import { DomainError } from "@/lib/domain/errors";
import {
  asDate,
  bookingDateKey,
  escapeRegex,
  guestEmailOf,
  guestNameOf,
  guestPhoneOf,
  isLegacySingleRoomBooking,
  outstandingBalanceOf,
  paymentMethodOf,
  paymentStatusOf,
  recordedText,
  reservationReferenceOf,
  reservationStatusOf,
  serializeReservationItem,
  sourceOf,
  syntheticLegacyItem,
  type StoredBooking,
  type StoredPayment,
  type StoredReservationItem,
} from "@/lib/domain/reservations/compatibility";
import {
  parseReservationListQuery,
  utcDayEnd,
  utcDayStart,
  type ReservationListQuery,
} from "@/lib/domain/reservations/list-query";
import { assertValidTransition, statusReleasesInventory } from "@/lib/domain/reservations/transitions";
import type { ReservationStatus } from "@/lib/domain/reservations/types";
import { isInventoryV2Enabled } from "@/lib/config/inventory-mode";
import { findUnitsFreeForEntireStay } from "@/lib/services/availability";
import { getBookingSettings } from "@/lib/services/booking-settings";
import { listBookingNotifications } from "@/lib/services/notification-outbox";
import { getPaymentLedger } from "@/lib/services/payments";
import { loadActiveRestrictions } from "@/lib/services/calendar-restrictions";
import {
  loadActiveAllocationForReservation,
  modifyReservationAllocation,
} from "@/lib/services/inventory-allocation";
import { enumerateNightKeys, propertyLocalDateKey, validateStayRange } from "@/lib/services/stay-dates";
import {
  reservationAssignSchema,
  reservationGuestUpdateSchema,
  reservationModifyPreviewSchema,
  reservationModifySchema,
  reservationNoteSchema,
  reservationTransitionSchema,
} from "@/lib/validation/reservations";

const DESTRUCTIVE_STATUSES = new Set(["declined", "cancelled", "no_show", "expired"]);

type Actor = { uid: string };

function bookingIdOf(id: string): ObjectId {
  if (!ObjectId.isValid(id)) throw new DomainError("NOT_FOUND", "Reservation not found.");
  return new ObjectId(id);
}

function versionOf(booking: StoredBooking): number {
  return typeof booking.version === "number" ? booking.version : 0;
}

function requestHash(payload: unknown): string {
  return createHash("sha256").update(JSON.stringify(payload)).digest("hex");
}

function serializeIso(value: unknown): string | null {
  const date = asDate(value);
  return date ? date.toISOString() : null;
}

function listRow(booking: StoredBooking, payments: StoredPayment[]) {
  const checkIn = asDate(booking.checkIn);
  const checkOut = asDate(booking.checkOut);
  const total = typeof booking.total === "number" ? booking.total : null;
  const paymentStatus = paymentStatusOf(booking, payments);
  const balance = outstandingBalanceOf({ total, payments });
  return {
    id: booking._id.toString(),
    bookingReference: recordedText(booking.bookingReference) || recordedText(booking.reference) || "",
    reference: reservationReferenceOf(booking),
    roomId: recordedText(booking.roomId) || "",
    roomName: recordedText(booking.roomName) || "Room",
    guestName: guestNameOf(booking) || "",
    guestEmail: guestEmailOf(booking) || "",
    guestPhone: guestPhoneOf(booking) || "",
    checkIn: checkIn ? checkIn.toISOString() : null,
    checkOut: checkOut ? checkOut.toISOString() : null,
    guests: typeof booking.guests === "number" ? booking.guests : null,
    specialRequests: recordedText(booking.specialRequests) || "",
    status: reservationStatusOf(booking),
    source: sourceOf(booking),
    paymentStatus,
    paymentStatusLabel: paymentStatus ? paymentStatus : "Not recorded",
    outstandingBalance: balance,
    outstandingBalanceLabel: balance ? `${balance.currency} ${balance.amount}` : "Not recorded",
    whatsappSent: Boolean(booking.whatsappSent),
    total,
    currency: recordedText(booking.currency),
    version: versionOf(booking),
    createdAt: serializeIso(booking.createdAt),
  };
}

async function paymentsFor(db: Db, bookingIds: ObjectId[]): Promise<Map<string, StoredPayment[]>> {
  const map = new Map<string, StoredPayment[]>();
  if (!bookingIds.length) return map;
  const rows = await db
    .collection<StoredPayment>(COLLECTION_NAMES.payments)
    .find({
      $or: [{ bookingId: { $in: bookingIds } }, { bookingId: { $in: bookingIds.map((id) => id.toString()) } }],
    })
    .toArray();
  for (const row of rows) {
    const key = String(row.bookingId);
    if (!map.has(key)) map.set(key, []);
    map.get(key)!.push(row);
  }
  return map;
}

function buildListFilter(query: ReservationListQuery, propertyDate: string): Filter<StoredBooking> {
  const filter: Filter<StoredBooking> = {};
  if (query.status) filter.status = query.status;
  if (query.roomId) filter.roomId = query.roomId;
  if (query.source === "not_recorded") {
    filter.$and = [...(filter.$and || []), { $or: [{ source: { $exists: false } }, { source: "" }] }];
  } else if (query.source) {
    filter.source = query.source;
  }

  if (query.view === "arrivals_today") {
    filter.status = "confirmed";
    filter.checkIn = { $gte: utcDayStart(propertyDate), $lte: utcDayEnd(propertyDate) };
  } else if (query.view === "departures_today") {
    filter.status = "confirmed";
    filter.checkOut = { $gte: utcDayStart(propertyDate), $lte: utcDayEnd(propertyDate) };
  } else if (query.view === "upcoming_arrivals") {
    filter.status = "confirmed";
    filter.checkIn = { $gte: utcDayStart(propertyDate) };
  }

  if (query.arrivalFrom || query.arrivalTo) {
    filter.checkIn = {
      ...(query.arrivalFrom ? { $gte: utcDayStart(query.arrivalFrom) } : {}),
      ...(query.arrivalTo ? { $lte: utcDayEnd(query.arrivalTo) } : {}),
    };
  }
  if (query.departureFrom || query.departureTo) {
    filter.checkOut = {
      ...(query.departureFrom ? { $gte: utcDayStart(query.departureFrom) } : {}),
      ...(query.departureTo ? { $lte: utcDayEnd(query.departureTo) } : {}),
    };
  }

  if (query.q) {
    const regex = new RegExp(escapeRegex(query.q), "i");
    const clauses: Filter<StoredBooking>[] = [
      { bookingReference: regex },
      { reference: regex },
      { guestName: regex },
      { guestEmail: regex },
      { guestPhone: regex },
      { "guest.name": regex },
      { "guest.email": regex },
      { "guest.phone": regex },
    ];
    if (ObjectId.isValid(query.q) && query.q.length === 24) {
      clauses.push({ _id: new ObjectId(query.q) });
    }
    filter.$and = [...(filter.$and || []), { $or: clauses }];
  }

  return filter;
}

export async function listReservations(db: Db, rawQuery: URLSearchParams | Record<string, string | undefined>, options?: { paginate?: boolean }) {
  const query = parseReservationListQuery(rawQuery, { paginate: options?.paginate });
  const settings = await getBookingSettings(db);
  const propertyDate = propertyLocalDateKey(new Date(), settings.propertyTimezone);
  const filter = buildListFilter(query, propertyDate);
  const sortDir = query.order === "asc" ? 1 : -1;
  const collection = db.collection<StoredBooking>(COLLECTION_NAMES.bookings);
  const total = await collection.countDocuments(filter);
  const cursor = collection.find(filter).sort({ [query.sort]: sortDir, _id: sortDir });
  if (query.paginate) cursor.skip((query.page - 1) * query.pageSize).limit(query.pageSize);
  const docs = await cursor.toArray();
  const paymentMap = await paymentsFor(
    db,
    docs.map((doc) => doc._id)
  );
  const reservations = docs.map((doc) => listRow(doc, paymentMap.get(doc._id.toString()) || []));
  return {
    reservations,
    bookings: reservations,
    total,
    page: query.paginate ? query.page : 1,
    pageSize: query.paginate ? query.pageSize : reservations.length,
    sort: query.sort,
    order: query.order,
    inventoryV2Enabled: isInventoryV2Enabled(),
  };
}

async function loadBooking(db: Db, id: string, session?: ClientSession): Promise<StoredBooking> {
  const booking = await db.collection<StoredBooking>(COLLECTION_NAMES.bookings).findOne({ _id: bookingIdOf(id) }, { session });
  if (!booking) throw new DomainError("NOT_FOUND", "Reservation not found.");
  return booking;
}

async function loadItems(db: Db, bookingId: ObjectId, session?: ClientSession) {
  return db
    .collection<StoredReservationItem>(COLLECTION_NAMES.reservationItems)
    .find({ bookingId }, { session })
    .toArray();
}

export async function getReservationDetail(db: Db, id: string) {
  const booking = await loadBooking(db, id);
  const [items, events, payments] = await Promise.all([
    loadItems(db, booking._id),
    db
      .collection(COLLECTION_NAMES.reservationEvents)
      .find({ bookingId: booking._id })
      .sort({ createdAt: -1 })
      .limit(100)
      .toArray(),
    db
      .collection<StoredPayment>(COLLECTION_NAMES.payments)
      .find({ $or: [{ bookingId: booking._id }, { bookingId: booking._id.toString() }] })
      .sort({ recordedAt: -1 })
      .toArray(),
  ]);

  const serializedItems = items.length ? items.map(serializeReservationItem) : [syntheticLegacyItem(booking)];
  const assignedUnitIds = serializedItems.flatMap((item) => item.assignedUnitIds);
  const units = assignedUnitIds.length
    ? await db
        .collection(COLLECTION_NAMES.roomUnits)
        .find({ _id: { $in: assignedUnitIds.filter((unitId) => ObjectId.isValid(unitId)).map((unitId) => new ObjectId(unitId)) } })
        .toArray()
    : [];

  const checkIn = asDate(booking.checkIn);
  const checkOut = asDate(booking.checkOut);
  const nights =
    checkIn && checkOut && checkOut > checkIn ? enumerateNightKeys(checkIn, checkOut).length : null;
  const total = typeof booking.total === "number" ? booking.total : null;
  const paymentStatus = paymentStatusOf(booking, payments);
  const assignmentAvailable = isInventoryV2Enabled() && items.length > 0;
  const [paymentLedger, notifications] = await Promise.all([
    getPaymentLedger(db, booking._id.toString()),
    listBookingNotifications(db, booking._id.toString()),
  ]);

  return {
    reservation: {
      ...listRow(booking, payments),
      guest: {
        name: guestNameOf(booking),
        email: guestEmailOf(booking),
        phone: guestPhoneOf(booking),
      },
      nights,
      bookingMode: recordedText(booking.bookingMode) || (items.length ? "rooms" : "legacy"),
      items: serializedItems,
      assignedUnits: units.map((unit) => ({
        id: String(unit._id),
        roomNumber: recordedText(unit.roomNumber),
        operationalStatus: recordedText(unit.operationalStatus),
      })),
      pricingSnapshot: booking.pricingSnapshot || null,
      historicalTotal: total,
      historicalCurrency: recordedText(booking.currency),
      paymentMethod: paymentMethodOf(booking, payments),
      payments: payments.map((payment) => ({
        id: payment._id.toString(),
        amount: typeof payment.amount === "number" ? payment.amount : null,
        amountMinor: typeof payment.amountMinor === "number" ? payment.amountMinor : null,
        currency: recordedText(payment.currency),
        method: recordedText(payment.method),
        status: recordedText(payment.status),
        recordedAt: serializeIso(payment.recordedAt),
      })),
      paymentStatus,
      paymentStatusLabel: paymentStatus || "Not recorded",
      outstandingBalance: outstandingBalanceOf({ total, payments }),
      outstandingBalanceLabel: outstandingBalanceOf({ total, payments })
        ? `${outstandingBalanceOf({ total, payments })!.currency} ${outstandingBalanceOf({ total, payments })!.amount}`
        : "Not recorded",
      internalNotes: recordedText(booking.internalNotes),
      modificationAdjustments: booking.modificationAdjustments || [],
      assignmentAvailable,
      assignmentUnavailableReason: assignmentAvailable
        ? null
        : isInventoryV2Enabled()
          ? "Physical assignment requires reservation items and mapped units."
          : "Physical room assignment is unavailable while Inventory V2 is disabled.",
      inventoryAuthority: isInventoryV2Enabled() ? "inventoryNights" : "roomBlocks",
      legacyCompatible: items.length === 0,
      paymentLedger,
      notifications,
    },
    events: events.map((event) => ({
      id: String(event._id),
      type: event.type,
      fromStatus: event.fromStatus || null,
      toStatus: event.toStatus || null,
      actorUid: event.actorUid || null,
      payload: event.payload || {},
      createdAt: serializeIso(event.createdAt),
    })),
    booking: {
      id: booking._id.toString(),
      roomId: recordedText(booking.roomId) || "",
      roomName: recordedText(booking.roomName) || "Room",
      guestName: guestNameOf(booking) || "",
      guestEmail: guestEmailOf(booking) || "",
      guestPhone: guestPhoneOf(booking) || "",
      checkIn: serializeIso(booking.checkIn),
      checkOut: serializeIso(booking.checkOut),
      guests: typeof booking.guests === "number" ? booking.guests : 1,
      specialRequests: recordedText(booking.specialRequests) || "",
      status: reservationStatusOf(booking),
      whatsappSent: Boolean(booking.whatsappSent),
      total: total || 0,
      currency: recordedText(booking.currency) || "USD",
      bookingReference: recordedText(booking.bookingReference) || "",
      createdAt: serializeIso(booking.createdAt),
    },
  };
}

async function replayIdempotency(db: Db, key: string | undefined, hash: string, session?: ClientSession) {
  if (!key) return null;
  const existing = await db.collection(COLLECTION_NAMES.idempotencyKeys).findOne({ key }, { session });
  if (!existing) return null;
  if (existing.requestHash && existing.requestHash !== hash) {
    throw new DomainError("IDEMPOTENCY_CONFLICT", "Idempotency key reused with a different request.");
  }
  return existing.result ?? null;
}

async function storeIdempotency(
  db: Db,
  key: string | undefined,
  hash: string,
  result: unknown,
  session?: ClientSession
) {
  if (!key) return;
  try {
    await db.collection(COLLECTION_NAMES.idempotencyKeys).insertOne(
      {
        key,
        requestHash: hash,
        result,
        createdAt: new Date(),
        expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
      },
      { session }
    );
  } catch (error) {
    if (error instanceof MongoServerError && error.code === 11000) {
      const replay = await replayIdempotency(db, key, hash, session);
      if (replay) return;
    }
    throw error;
  }
}

async function appendEvent(
  db: Db,
  input: {
    bookingId: ObjectId;
    type: string;
    actorUid: string;
    fromStatus?: ReservationStatus;
    toStatus?: ReservationStatus;
    payload?: Record<string, unknown>;
    idempotencyKey?: string;
  },
  session?: ClientSession
) {
  await db.collection(COLLECTION_NAMES.reservationEvents).insertOne(
    {
      bookingId: input.bookingId,
      type: input.type,
      fromStatus: input.fromStatus,
      toStatus: input.toStatus,
      actorUid: input.actorUid,
      payload: input.payload || {},
      ...(input.idempotencyKey ? { idempotencyKey: input.idempotencyKey } : {}),
      createdAt: new Date(),
    },
    { session }
  );
}

async function assertVersion(booking: StoredBooking, expectedVersion?: number) {
  if (typeof expectedVersion === "number" && versionOf(booking) !== expectedVersion) {
    throw new DomainError("STALE_VERSION", "Reservation was modified by another process.", {
      details: { currentVersion: versionOf(booking) },
    });
  }
}

async function bumpBooking(
  db: Db,
  booking: StoredBooking,
  update: Record<string, unknown>,
  expectedVersion: number | undefined,
  session?: ClientSession
) {
  const current = versionOf(booking);
  const expected = typeof expectedVersion === "number" ? expectedVersion : current;
  const filter: Filter<StoredBooking> =
    expected === 0
      ? { _id: booking._id, $or: [{ version: 0 }, { version: { $exists: false } }] }
      : { _id: booking._id, version: expected };

  const result = await db.collection<StoredBooking>(COLLECTION_NAMES.bookings).findOneAndUpdate(
    filter,
    { $set: { ...update, version: current + 1, updatedAt: new Date() } },
    { returnDocument: "after", session }
  );
  if (!result) {
    throw new DomainError("STALE_VERSION", "Reservation was modified by another process.");
  }
  return result;
}

async function releaseLegacyBlocks(db: Db, bookingId: ObjectId, session?: ClientSession) {
  await db.collection("roomBlocks").updateMany(
    { bookingId: bookingId.toString(), active: { $ne: false } },
    { $set: { active: false, status: "released", updatedAt: new Date() } },
    { session }
  );
}

async function withOptionalTransaction<T>(client: MongoClient, fn: (session: ClientSession) => Promise<T>): Promise<T> {
  const session = client.startSession();
  try {
    let result!: T;
    await session.withTransaction(async () => {
      result = await fn(session);
    });
    return result;
  } catch (error) {
    if (error instanceof DomainError) throw error;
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

export async function transitionReservation(
  client: MongoClient,
  db: Db,
  id: string,
  raw: unknown,
  actor: Actor
) {
  const input = reservationTransitionSchema.parse(raw);
  const hash = requestHash({ id, ...input, idempotencyKey: undefined });
  const replay = await replayIdempotency(db, input.idempotencyKey, hash);
  if (replay) return getReservationDetail(db, id);

  if (DESTRUCTIVE_STATUSES.has(input.status) && input.confirm !== true) {
    throw new DomainError("VALIDATION_ERROR", "Destructive status changes require explicit confirmation.");
  }

  await withOptionalTransaction(client, async (session) => {
    const booking = await loadBooking(db, id, session);
    await assertVersion(booking, input.expectedVersion);
    const from = reservationStatusOf(booking);
    const to = input.status as ReservationStatus;
    if (from === to) {
      await storeIdempotency(db, input.idempotencyKey, hash, { ok: true, id }, session);
      return;
    }
    assertValidTransition(from, to);

    await bumpBooking(db, booking, { status: to }, input.expectedVersion ?? versionOf(booking), session);

    if (statusReleasesInventory(to)) {
      if (isInventoryV2Enabled()) {
        await db.collection(COLLECTION_NAMES.inventoryNights).updateMany(
          { reservationId: booking._id, active: true },
          { $set: { active: false, releasedAt: new Date(), releaseReason: `status_${to}`, updatedAt: new Date() } },
          { session }
        );
      } else {
        await releaseLegacyBlocks(db, booking._id, session);
      }
    } else {
      await db.collection("roomBlocks").updateMany(
        { bookingId: booking._id.toString() },
        { $set: { status: to, active: true, updatedAt: new Date() } },
        { session }
      );
    }

    await appendEvent(
      db,
      {
        bookingId: booking._id,
        type: "status_change",
        actorUid: actor.uid,
        fromStatus: from,
        toStatus: to,
        payload: { reason: input.reason || null },
        idempotencyKey: input.idempotencyKey,
      },
      session
    );

    await storeIdempotency(db, input.idempotencyKey, hash, { ok: true, id }, session);
  });
  const { enqueueAndProcess } = await import("@/lib/services/notification-outbox");
  if (input.status === "confirmed") await enqueueAndProcess(db, id, "staff_confirmation");
  if (input.status === "cancelled" || input.status === "declined") {
    await enqueueAndProcess(db, id, "cancellation_or_decline");
  }
  return getReservationDetail(db, id);
}

export async function updateReservationGuest(db: Db, id: string, raw: unknown, actor: Actor) {
  const input = reservationGuestUpdateSchema.parse(raw);
  const hash = requestHash({ id, ...input, idempotencyKey: undefined });
  const replay = await replayIdempotency(db, input.idempotencyKey, hash);
  if (replay) return getReservationDetail(db, id);

  const booking = await loadBooking(db, id);
  await assertVersion(booking, input.expectedVersion);
  await bumpBooking(
    db,
    booking,
    {
      guestName: input.guestName,
      guestEmail: input.guestEmail,
      guestPhone: input.guestPhone,
      specialRequests: input.specialRequests ?? booking.specialRequests ?? "",
      guest: {
        name: input.guestName,
        email: input.guestEmail,
        phone: input.guestPhone,
      },
    },
    input.expectedVersion ?? versionOf(booking)
  );
  await appendEvent(db, {
    bookingId: booking._id,
    type: "guest_details_change",
    actorUid: actor.uid,
    payload: { fields: ["guestName", "guestEmail", "guestPhone", "specialRequests"] },
    idempotencyKey: input.idempotencyKey,
  });
  const detail = await getReservationDetail(db, id);
  await storeIdempotency(db, input.idempotencyKey, hash, detail);
  return detail;
}

export async function appendReservationNote(db: Db, id: string, raw: unknown, actor: Actor) {
  const input = reservationNoteSchema.parse(raw);
  const hash = requestHash({ id, ...input, idempotencyKey: undefined });
  const replay = await replayIdempotency(db, input.idempotencyKey, hash);
  if (replay) return getReservationDetail(db, id);

  const booking = await loadBooking(db, id);
  await assertVersion(booking, input.expectedVersion);
  const previous = recordedText(booking.internalNotes);
  const nextNotes = previous ? `${previous}\n${input.note}` : input.note;
  await bumpBooking(db, booking, { internalNotes: nextNotes }, input.expectedVersion ?? versionOf(booking));
  await appendEvent(db, {
    bookingId: booking._id,
    type: "internal_note",
    actorUid: actor.uid,
    payload: { note: input.note },
    idempotencyKey: input.idempotencyKey,
  });
  const detail = await getReservationDetail(db, id);
  await storeIdempotency(db, input.idempotencyKey, hash, detail);
  return detail;
}

async function evaluateModification(
  db: Db,
  booking: StoredBooking,
  items: StoredReservationItem[],
  checkIn: string,
  checkOut: string,
  roomId?: string
) {
  const settings = await getBookingSettings(db);
  const stay = validateStayRange(checkIn, checkOut, {
    minStayNights: settings.minStayNights,
    maxStayNights: settings.maxStayNights,
  });
  const targetRoomId = roomId || recordedText(booking.roomId);
  const rules = await loadActiveRestrictions(db, checkIn, checkOut);
  const restriction = evaluateStayAgainstCalendarRestrictions({
    checkIn,
    checkOut,
    rules,
    roomTypeId: targetRoomId,
    villaConfigurationId: null,
    ratePlanId: null,
    globalMaxStayNights: settings.maxStayNights,
  });
  if (!restriction.ok) {
    throw new DomainError("VALIDATION_ERROR", restriction.reasons[0] || "Stay restrictions rejected this modification.", {
      details: { reasons: restriction.reasons },
    });
  }

  if (!isInventoryV2Enabled()) {
    if (!isLegacySingleRoomBooking(booking, items)) {
      throw new DomainError(
        "FEATURE_DISABLED",
        "Multi-unit or entire-villa date changes are not supported while Inventory V2 is disabled."
      );
    }
    if (!targetRoomId) {
      throw new DomainError("VALIDATION_ERROR", "A room is required for this legacy reservation.");
    }
    const conflict = await db.collection("roomBlocks").findOne({
      roomId: targetRoomId,
      dateKey: { $in: stay.nightKeys },
      active: { $ne: false },
      bookingId: { $ne: booking._id.toString() },
    });
    if (conflict) {
      throw new DomainError("INVENTORY_CONFLICT", "Requested dates conflict with existing legacy inventory.");
    }
  }

  return { stay, targetRoomId, restriction };
}

export async function previewReservationModification(db: Db, id: string, raw: unknown) {
  const input = reservationModifyPreviewSchema.parse(raw);
  const booking = await loadBooking(db, id);
  const items = await loadItems(db, booking._id);
  const evaluated = await evaluateModification(db, booking, items, input.checkIn, input.checkOut, input.roomId);
  return {
    ok: true,
    current: {
      checkIn: bookingDateKey(booking.checkIn),
      checkOut: bookingDateKey(booking.checkOut),
      roomId: recordedText(booking.roomId),
      total: typeof booking.total === "number" ? booking.total : null,
      currency: recordedText(booking.currency),
    },
    proposed: {
      checkIn: input.checkIn,
      checkOut: input.checkOut,
      roomId: evaluated.targetRoomId,
      nights: evaluated.stay.nights,
    },
    pricingSnapshotPreserved: true,
    historicalTotalUnchanged: true,
    priceDecisionRequired: true,
    inventoryAuthority: isInventoryV2Enabled() ? "inventoryNights" : "roomBlocks",
  };
}

async function acquireLegacyNights(
  db: Db,
  booking: StoredBooking,
  roomId: string,
  roomName: string,
  nightKeys: string[],
  session: ClientSession
) {
  const existing = await db
    .collection("roomBlocks")
    .find({ bookingId: booking._id.toString(), active: { $ne: false } }, { session })
    .toArray();
  const heldOnTarget = new Set(
    existing.filter((row) => String(row.roomId) === roomId).map((row) => String(row.dateKey))
  );
  const acquire = nightKeys.filter((key) => !heldOnTarget.has(key));
  const release = existing.filter((row) => String(row.roomId) !== roomId || !nightKeys.includes(String(row.dateKey)));

  if (acquire.length) {
    const conflict = await db.collection("roomBlocks").findOne(
      {
        roomId,
        dateKey: { $in: acquire },
        active: { $ne: false },
        bookingId: { $ne: booking._id.toString() },
      },
      { session }
    );
    if (conflict) {
      throw new DomainError("INVENTORY_CONFLICT", "Requested dates conflict with existing legacy inventory.");
    }
    try {
      await db.collection("roomBlocks").insertMany(
        acquire.map((dateKey) => ({
          roomId,
          roomObjectId: ObjectId.isValid(roomId) ? new ObjectId(roomId) : undefined,
          roomName,
          bookingId: booking._id.toString(),
          bookingObjectId: booking._id,
          dateKey,
          type: "booking",
          status: reservationStatusOf(booking),
          active: true,
          source: "admin_modification",
          createdAt: new Date(),
          updatedAt: new Date(),
        })),
        { session, ordered: true }
      );
    } catch (error) {
      if (error instanceof MongoServerError && error.code === 11000) {
        throw new DomainError("INVENTORY_CONFLICT", "Requested dates conflict with existing legacy inventory.");
      }
      throw error;
    }
  }

  if (release.length) {
    await db.collection("roomBlocks").updateMany(
      { _id: { $in: release.map((row) => row._id) } },
      { $set: { active: false, status: "released", updatedAt: new Date() } },
      { session }
    );
  }
}

export async function applyReservationModification(
  client: MongoClient,
  db: Db,
  id: string,
  raw: unknown,
  actor: Actor
) {
  const input = reservationModifySchema.parse(raw);
  if (input.priceDecision === "record_staff_adjustment" && !input.staffAdjustmentNote) {
    throw new DomainError("VALIDATION_ERROR", "A staff adjustment note is required when recording a price decision.");
  }
  const hash = requestHash({ id, ...input, idempotencyKey: undefined });
  const replay = await replayIdempotency(db, input.idempotencyKey, hash);
  if (replay) return getReservationDetail(db, id);

  const booking = await loadBooking(db, id);
  await assertVersion(booking, input.expectedVersion);
  const items = await loadItems(db, booking._id);
  const evaluated = await evaluateModification(db, booking, items, input.checkIn, input.checkOut, input.roomId);
  const originalTotal = booking.total;
  const originalSnapshot = booking.pricingSnapshot || null;
  const room =
    evaluated.targetRoomId && ObjectId.isValid(evaluated.targetRoomId)
      ? await db.collection(roomsCollectionName()).findOne({ _id: new ObjectId(evaluated.targetRoomId) })
      : null;
  const roomName = recordedText(room?.name) || recordedText(booking.roomName) || "Room";
  const adjustments = [...(booking.modificationAdjustments || [])];
  if (input.priceDecision === "record_staff_adjustment") {
    adjustments.push({
      decidedAt: new Date().toISOString(),
      actorUid: actor.uid,
      note: input.staffAdjustmentNote,
      originalTotal,
      originalCurrency: booking.currency || null,
    });
  }

  if (isInventoryV2Enabled()) {
    const current = await loadActiveAllocationForReservation(db, id);
    if (!current.length) {
      throw new DomainError("FEATURE_DISABLED", "This reservation has no V2 allocation to modify.");
    }
    const unitIds = [...new Set(current.map((night) => night.unitId))];
    const requested = unitIds.flatMap((unitId) => {
      const roomTypeId = current.find((night) => night.unitId === unitId)?.roomTypeId || recordedText(booking.roomId) || "";
      return evaluated.stay.nightKeys.map((dateKey) => ({ unitId, dateKey, roomTypeId }));
    });
    await modifyReservationAllocation(client, db, {
      reservationId: id,
      expectedVersion: input.expectedVersion,
      requested,
      status: reservationStatusOf(booking),
      createdBy: actor.uid,
    });
    const refreshed = await loadBooking(db, id);
    await db.collection(COLLECTION_NAMES.bookings).updateOne(
      { _id: booking._id },
      {
        $set: {
          checkIn: evaluated.stay.checkIn,
          checkOut: evaluated.stay.checkOut,
          roomId: evaluated.targetRoomId,
          roomName,
          total: originalTotal,
          pricingSnapshot: originalSnapshot,
          modificationAdjustments: adjustments,
          updatedAt: new Date(),
        },
      }
    );
    void refreshed;
  } else {
    await withOptionalTransaction(client, async (session) => {
      const locked = await loadBooking(db, id, session);
      await assertVersion(locked, input.expectedVersion);
      await acquireLegacyNights(db, locked, evaluated.targetRoomId!, roomName, evaluated.stay.nightKeys, session);
      await bumpBooking(
        db,
        locked,
        {
          checkIn: evaluated.stay.checkIn,
          checkOut: evaluated.stay.checkOut,
          roomId: evaluated.targetRoomId,
          roomName,
          total: originalTotal,
          pricingSnapshot: originalSnapshot,
          modificationAdjustments: adjustments,
        },
        input.expectedVersion,
        session
      );
    });
  }

  await appendEvent(db, {
    bookingId: booking._id,
    type: "date_change",
    actorUid: actor.uid,
    payload: {
      fromCheckIn: bookingDateKey(booking.checkIn),
      fromCheckOut: bookingDateKey(booking.checkOut),
      toCheckIn: input.checkIn,
      toCheckOut: input.checkOut,
      priceDecision: input.priceDecision,
      historicalTotal: originalTotal ?? null,
    },
    idempotencyKey: input.idempotencyKey,
  });

  const detail = await getReservationDetail(db, id);
  await storeIdempotency(db, input.idempotencyKey, hash, detail);
  return detail;
}

export async function listEligibleUnits(db: Db, id: string, itemId: string) {
  if (!isInventoryV2Enabled()) {
    throw new DomainError("FEATURE_DISABLED", "Physical room assignment is unavailable while Inventory V2 is disabled.");
  }
  const booking = await loadBooking(db, id);
  const items = await loadItems(db, booking._id);
  const item = items.find((row) => row._id.toString() === itemId);
  if (!item) throw new DomainError("NOT_FOUND", "Reservation item not found.");
  const checkIn = bookingDateKey(booking.checkIn);
  const checkOut = bookingDateKey(booking.checkOut);
  if (!checkIn || !checkOut) throw new DomainError("VALIDATION_ERROR", "Reservation dates are incomplete.");
  const stay = validateStayRange(checkIn, checkOut);
  const roomTypeId = item.roomTypeId ? String(item.roomTypeId) : recordedText(booking.roomId);
  if (!roomTypeId || !ObjectId.isValid(roomTypeId)) {
    throw new DomainError("MAPPING_REQUIRED", "Reservation item is missing a mapped room type.");
  }
  const units = await db
    .collection(COLLECTION_NAMES.roomUnits)
    .find({ roomTypeId: new ObjectId(roomTypeId), operationalStatus: "in_service" })
    .toArray();
  const free = await findUnitsFreeForEntireStay(
    db,
    units.map((unit) => unit._id as ObjectId),
    stay.nightKeys,
    { ignoreReservationId: id }
  );
  const freeSet = new Set(free.map((unitId) => unitId.toString()));
  return {
    units: units
      .filter((unit) => freeSet.has(String(unit._id)))
      .map((unit) => ({
        id: String(unit._id),
        roomNumber: unit.roomNumber,
        operationalStatus: unit.operationalStatus,
      })),
  };
}

export async function assignReservationUnits(
  client: MongoClient,
  db: Db,
  id: string,
  raw: unknown,
  actor: Actor
) {
  if (!isInventoryV2Enabled()) {
    throw new DomainError("FEATURE_DISABLED", "Physical room assignment is unavailable while Inventory V2 is disabled.");
  }
  const input = reservationAssignSchema.parse(raw);
  const hash = requestHash({ id, ...input, idempotencyKey: undefined });
  const replay = await replayIdempotency(db, input.idempotencyKey, hash);
  if (replay) return getReservationDetail(db, id);

  const booking = await loadBooking(db, id);
  await assertVersion(booking, input.expectedVersion);
  const items = await loadItems(db, booking._id);
  const item = items.find((row) => row._id.toString() === input.itemId);
  if (!item) throw new DomainError("NOT_FOUND", "Reservation item not found.");
  const eligible = await listEligibleUnits(db, id, input.itemId);
  const eligibleIds = new Set(eligible.units.map((unit) => unit.id));
  const currentAssigned = (item.assignedUnitIds || []).map((unitId) => String(unitId));
  for (const unitId of input.unitIds) {
    if (!eligibleIds.has(unitId) && !currentAssigned.includes(unitId)) {
      throw new DomainError("INVENTORY_CONFLICT", "One or more selected units are not eligible for the complete stay.");
    }
  }
  if ((item.quantity || 1) !== input.unitIds.length) {
    throw new DomainError("VALIDATION_ERROR", "Assigned unit count must match the reservation item quantity.");
  }

  const checkIn = bookingDateKey(booking.checkIn)!;
  const checkOut = bookingDateKey(booking.checkOut)!;
  const stay = validateStayRange(checkIn, checkOut);
  const current = await loadActiveAllocationForReservation(db, id);
  const otherUnits = current.filter((night) => !currentAssigned.includes(night.unitId));
  const requested = [
    ...otherUnits,
    ...input.unitIds.flatMap((unitId) =>
      stay.nightKeys.map((dateKey) => ({
        unitId,
        dateKey,
        roomTypeId: item.roomTypeId ? String(item.roomTypeId) : recordedText(booking.roomId) || "",
      }))
    ),
  ];

  await modifyReservationAllocation(client, db, {
    reservationId: id,
    expectedVersion: input.expectedVersion,
    requested,
    status: reservationStatusOf(booking),
    createdBy: actor.uid,
  });

  await db.collection(COLLECTION_NAMES.reservationItems).updateOne(
    { _id: item._id },
    { $set: { assignedUnitIds: input.unitIds.map((unitId) => new ObjectId(unitId)), updatedAt: new Date() } }
  );
  await bumpBooking(db, booking, {}, input.expectedVersion);
  await appendEvent(db, {
    bookingId: booking._id,
    type: "room_assignment_change",
    actorUid: actor.uid,
    payload: { itemId: input.itemId, fromUnitIds: currentAssigned, toUnitIds: input.unitIds },
    idempotencyKey: input.idempotencyKey,
  });
  const detail = await getReservationDetail(db, id);
  await storeIdempotency(db, input.idempotencyKey, hash, detail);
  return detail;
}

export async function listReservationEvents(db: Db, id: string) {
  await loadBooking(db, id);
  const events = await db
    .collection(COLLECTION_NAMES.reservationEvents)
    .find({ bookingId: bookingIdOf(id) })
    .sort({ createdAt: -1 })
    .limit(100)
    .toArray();
  return {
    events: events.map((event) => ({
      id: String(event._id),
      type: event.type,
      fromStatus: event.fromStatus || null,
      toStatus: event.toStatus || null,
      actorUid: event.actorUid || null,
      payload: event.payload || {},
      createdAt: serializeIso(event.createdAt),
    })),
  };
}
