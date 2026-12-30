import { createHash, randomUUID } from "node:crypto";
import { MongoServerError, ObjectId, type ClientSession, type Db, type MongoClient } from "mongodb";
import { isInventoryV2Enabled } from "@/lib/config/inventory-mode";
import { isPublicBookingV2Enabled, isPublicRatePlanSalesEnabled } from "@/lib/config/public-booking-mode";
import { COLLECTION_NAMES, roomsCollectionName } from "@/lib/db/collections";
import { evaluateStayAgainstCalendarRestrictions } from "@/lib/domain/calendar/restrictions";
import { DomainError } from "@/lib/domain/errors";
import { assertCurrency, majorToMinor, minorToMajor } from "@/lib/domain/money/money";
import type { SupportedCurrency } from "@/lib/domain/money/types";
import {
  describeOccupancyPolicy,
  occupancyCapacityCount,
  resolvePublicOccupancy,
  roomFitsOccupancy,
  type PublicOccupancy,
} from "@/lib/domain/public-booking/occupancy";
import {
  combinedSelectionCapacity,
  recommendRoomCombinations,
  selectionFitsGuests,
} from "@/lib/domain/public-booking/multi-room";
import {
  fingerprintPublicQuote,
  isRatePlanPubliclySellable,
  normalizePublicPaymentMethod,
  PUBLIC_QUOTE_TTL_MS,
} from "@/lib/domain/public-booking/quote";
import { isRoomPubliclyVisible } from "@/lib/domain/rooms/publication";
import { LEGACY_PUBLIC_STAY_LIMITS, type BookingSettingsDocument } from "@/lib/domain/settings/types";
import { searchAvailability } from "@/lib/services/availability";
import { getBookingSettings } from "@/lib/services/booking-settings";
import { loadActiveRestrictions } from "@/lib/services/calendar-restrictions";
import {
  allocateEntireVillaInSession,
  allocateMultipleRoomsInSession,
} from "@/lib/services/inventory-allocation";
import { computeHoldExpiresAt } from "@/lib/services/pending-holds";
import { dateKey, parseStayDateLegacy, validateStayRange } from "@/lib/services/stay-dates";
import type { PublicBookingCreate, PublicQuoteRequest } from "@/lib/validation/public-booking";

type RoomDoc = {
  _id: ObjectId;
  name?: string;
  slug?: string;
  description?: string;
  shortDescription?: string;
  pricePerNight?: number;
  currency?: string;
  maxGuests?: number;
  maxAdults?: number;
  maxChildren?: number;
  maxInfants?: number;
  bedrooms?: number;
  bathrooms?: number;
  amenities?: unknown;
  images?: unknown;
  isAvailable?: boolean;
  sortOrder?: number;
  status?: string;
  lifecycleStatus?: string;
};

type PublicQuoteDocument = {
  _id: ObjectId;
  quoteId: string;
  version: string;
  expiresAt: Date;
  fingerprint: ReturnType<typeof buildFingerprintInput>;
  createdAt: Date;
};

function inventoryAuthority(): "roomBlocks" | "inventoryNights" {
  return isInventoryV2Enabled() ? "inventoryNights" : "roomBlocks";
}

function stayLimits(settings: BookingSettingsDocument) {
  if (isPublicBookingV2Enabled()) {
    return { minStayNights: settings.minStayNights, maxStayNights: settings.maxStayNights };
  }
  return LEGACY_PUBLIC_STAY_LIMITS;
}

function fxRate(
  from: SupportedCurrency,
  to: SupportedCurrency,
  rates: BookingSettingsDocument["exchangeRates"]
): string | null {
  if (from === to) return "1";
  const direct = rates.find((rate) => rate.from === from && rate.to === to && Number(rate.rate) > 0);
  if (direct) return direct.rate;
  const inverse = rates.find((rate) => rate.from === to && rate.to === from && Number(rate.rate) > 0);
  if (!inverse) return null;
  return String(1 / Number(inverse.rate));
}

function convertMajor(amount: number, from: SupportedCurrency, to: SupportedCurrency, rate: string | null): number {
  if (from === to) return amount;
  if (!rate) {
    throw new DomainError("EXCHANGE_RATE_REQUIRED", `Missing approved exchange rate for ${from} → ${to}.`);
  }
  const convertedMinor = Math.round(majorToMinor(amount, from) * Number(rate));
  return minorToMajor(convertedMinor);
}

function feeState(percent: number | null): "unconfigured" | "configured_zero" | "configured" {
  if (percent == null) return "unconfigured";
  if (percent === 0) return "configured_zero";
  return "configured";
}

function applyConfiguredPercent(subtotal: number, percent: number | null): number | null {
  if (percent == null) return null;
  return Math.round(subtotal * percent) / 100;
}

async function loadPublicRooms(db: Db, session?: ClientSession): Promise<RoomDoc[]> {
  const rooms = (await db.collection(roomsCollectionName()).find({}, { session }).toArray()) as RoomDoc[];
  return rooms.filter((room) => isRoomPubliclyVisible(room));
}

async function blockedLegacyRoomIds(db: Db, nightKeys: string[], session?: ClientSession): Promise<Set<string>> {
  const blocks = await db
    .collection("roomBlocks")
    .find({ dateKey: { $in: nightKeys }, active: { $ne: false } }, { session })
    .toArray();
  const blocked = new Set<string>();
  for (const block of blocks) {
    if (typeof block.roomId === "string") blocked.add(block.roomId);
  }
  return blocked;
}

async function loadSellableRatePlans(db: Db, roomTypeId: string, session?: ClientSession) {
  if (!isPublicRatePlanSalesEnabled()) return [];
  const settingsDoc = await db.collection(COLLECTION_NAMES.bookingSettings).findOne({ _id: "default" } as Record<string, unknown>, { session });
  if (settingsDoc?.activation?.publicRatePlansActivated !== true) return [];
  const plans = await db
    .collection(COLLECTION_NAMES.ratePlans)
    .find({ lifecycleStatus: "active", publicBookingEnabled: true }, { session })
    .toArray();
  return plans
    .filter((plan) =>
      isRatePlanPubliclySellable({
        lifecycleStatus: String(plan.lifecycleStatus),
        publicBookingEnabled: plan.publicBookingEnabled === true,
        publicRatePlanSalesEnabled: true,
      })
    )
    .filter((plan) => {
      const ids = Array.isArray(plan.applicableRoomTypeIds) ? plan.applicableRoomTypeIds.map(String) : [];
      return ids.length === 0 || ids.includes(roomTypeId);
    })
    .map((plan) => ({
      id: String(plan._id),
      publicName: String(plan.publicName || plan.code || "Rate plan"),
      publicDescription: String(plan.publicDescription || ""),
      mealPlan: plan.mealPlan ?? null,
    }));
}

function serializeRoomOffer(room: RoomDoc, nights: number, currency: string, total: number, pricePerNight: number) {
  const id = room._id.toString();
  return {
    id,
    name: room.name || "Room",
    slug: room.slug || id,
    description: room.description || "",
    shortDescription: room.shortDescription || room.description || "",
    pricePerNight,
    total,
    currency,
    maxGuests: Number(room.maxGuests || 1),
    maxGuestsPerRoom: Number(room.maxGuests || 1),
    bedrooms: Number(room.bedrooms || 1),
    bathrooms: Number(room.bathrooms || 1),
    amenities: Array.isArray(room.amenities) ? room.amenities : [],
    images: Array.isArray(room.images) ? room.images : [],
    sortOrder: Number(room.sortOrder || 0),
    status: room.status || "active",
    available: true,
  };
}

export async function getPublicBookingConfig(db: Db) {
  const settings = await getBookingSettings(db);
  const gate = isPublicBookingV2Enabled();
  const v2 = isInventoryV2Enabled();
  const paymentMethods = gate
    ? settings.paymentMethods.map((method) => (method === "pay_at_property" ? "pay_at_hotel" : method))
    : (["pay_at_hotel", "bank_transfer"] as const);

  return {
    publicBookingV2Enabled: gate,
    inventoryV2Enabled: v2,
    inventoryAuthority: inventoryAuthority(),
    confirmationMode: "manual" as const,
    automaticConfirmationActivated: false,
    publicRatePlansActivated: isPublicRatePlanSalesEnabled() && false,
    paymentMethods: [...new Set(paymentMethods)],
    multiRoomOffered: v2 && settings.multiRoomEnabled,
    villaOffered: v2 && settings.entireVillaEnabled,
    multiRoomUnavailableReason: !v2
      ? "Multi-room booking is unavailable while Inventory V2 is off."
      : !settings.multiRoomEnabled
        ? "Multi-room booking is disabled in booking settings."
        : null,
    villaUnavailableReason: !v2
      ? "Entire-villa booking is unavailable while Inventory V2 is off."
      : !settings.entireVillaEnabled
        ? "Entire-villa booking is disabled in booking settings."
        : null,
    occupancy: {
      adultAgeMin: settings.adultAgeMin,
      childAgeMax: settings.childPolicy.childAgeMax,
      infantAgeMax: settings.childPolicy.infantAgeMax,
      childrenCountTowardMaxGuests: settings.childPolicy.childrenCountTowardMaxGuests,
    },
    stay: stayLimits(settings),
    currency: settings.baseCurrency,
    supportedCurrencies: settings.supportedCurrencies,
    taxState: feeState(settings.taxPercent),
    depositEnabled: settings.depositEnabled,
    depositConfigured: settings.depositEnabled ? settings.depositPercent != null : true,
  };
}

export async function searchPublicAvailability(
  db: Db,
  input: {
    checkIn: string;
    checkOut: string;
    guests?: number;
    adults?: number;
    children?: number;
    infants?: number;
    bookingMode?: "rooms" | "entire_villa";
    quantity?: number;
    currency?: string;
  }
) {
  const settings = await getBookingSettings(db);
  const occupancy = resolvePublicOccupancy(input);
  if (occupancy.adults < 1) {
    throw new DomainError("VALIDATION_ERROR", "At least one adult is required.");
  }
  const limits = stayLimits(settings);
  const stay = validateStayRange(input.checkIn, input.checkOut, limits);
  const bookingMode = input.bookingMode || "rooms";
  const quantity = Math.max(1, input.quantity || 1);
  const quoteCurrency = assertCurrency((input.currency || settings.baseCurrency || "USD").toUpperCase());
  const notices = describeOccupancyPolicy(occupancy, settings);
  const restrictions = await loadActiveRestrictions(db, input.checkIn, input.checkOut);

  if (bookingMode === "entire_villa" || quantity > 1) {
    if (!isInventoryV2Enabled()) {
      return {
        checkIn: input.checkIn,
        checkOut: input.checkOut,
        guests: occupancy.guests,
        adults: occupancy.adults,
        children: occupancy.children,
        infants: occupancy.infants,
        nights: stay.nights,
        rooms: [],
        bookingMode,
        quantity,
        inventoryAuthority: inventoryAuthority(),
        multiRoomOffered: false,
        villaOffered: false,
        unavailableProducts: [
          {
            product: bookingMode === "entire_villa" ? "entire_villa" : "multi_room",
            reason:
              bookingMode === "entire_villa"
                ? "Entire-villa booking is unavailable while Inventory V2 is off."
                : "Multi-room booking is unavailable while Inventory V2 is off.",
          },
        ],
        notices,
      };
    }
  }

  if (isInventoryV2Enabled()) {
    const allowSplitOccupancy = Boolean(settings.multiRoomEnabled);
    const result = await searchAvailability(db, {
      checkInKey: input.checkIn,
      checkOutKey: input.checkOut,
      adults: occupancy.adults,
      children: occupancy.children,
      infants: occupancy.infants,
      roomCount: 1,
      mode: bookingMode === "entire_villa" ? "rooms" : bookingMode,
      publicOnly: true,
      allowSplitOccupancy,
    });
    const rooms = [];
    for (const roomType of result.roomTypes.filter((room) => room.availableUnitCount > 0 && (allowSplitOccupancy || room.available))) {
      const restriction = evaluateStayAgainstCalendarRestrictions({
        checkIn: input.checkIn,
        checkOut: input.checkOut,
        rules: restrictions,
        roomTypeId: roomType.roomTypeId,
        globalMaxStayNights: limits.maxStayNights,
      });
      if (!restriction.ok) continue;
      const doc = (await db.collection(roomsCollectionName()).findOne({ _id: new ObjectId(roomType.roomTypeId) })) as RoomDoc | null;
      if (!doc) continue;
      if (!allowSplitOccupancy) {
        const fit = roomFitsOccupancy(doc, occupancy, settings);
        if (!fit.ok) continue;
      }
      const priced = priceRoomStay(doc, stay.nightKeys, quoteCurrency, settings);
      rooms.push({
        ...serializeRoomOffer(doc, stay.nights, priced.currency, priced.total, priced.pricePerNight),
        availableUnitCount: roomType.availableUnitCount,
        maxGuestsPerRoom: roomType.maxGuests,
        ratePlans: await loadSellableRatePlans(db, roomType.roomTypeId),
      });
    }

    let villaResult = result.villa;
    if (settings.entireVillaEnabled) {
      const villaSearch = await searchAvailability(db, {
        checkInKey: input.checkIn,
        checkOutKey: input.checkOut,
        adults: occupancy.adults,
        children: occupancy.children,
        infants: occupancy.infants,
        mode: "entire_villa",
        publicOnly: true,
      });
      villaResult = villaSearch.villa;
    }

    const sortedRooms = rooms.sort((a, b) => a.sortOrder - b.sortOrder || a.pricePerNight - b.pricePerNight);
    return {
      checkIn: input.checkIn,
      checkOut: input.checkOut,
      guests: occupancy.guests,
      adults: occupancy.adults,
      children: occupancy.children,
      infants: occupancy.infants,
      nights: stay.nights,
      rooms: sortedRooms,
      recommendedCombinations: allowSplitOccupancy
        ? recommendRoomCombinations(
            sortedRooms.map((room) => ({
              id: room.id,
              name: room.name,
              maxGuests: room.maxGuestsPerRoom,
              availableUnitCount: room.availableUnitCount,
              pricePerNight: room.pricePerNight,
              currency: room.currency,
            })),
            occupancyCapacityCount(occupancy, settings)
          )
        : [],
      bookingMode,
      quantity,
      villa: villaResult
        ? {
            available: Boolean(villaResult.available),
            unavailableReasons: villaResult.unavailableReasons,
            includedUnitCount: villaResult.includedUnitCount,
          }
        : undefined,
      inventoryAuthority: "inventoryNights" as const,
      multiRoomOffered: settings.multiRoomEnabled,
      villaOffered: settings.entireVillaEnabled,
      notices,
    };
  }

  const [rooms, blocked] = await Promise.all([
    loadPublicRooms(db),
    blockedLegacyRoomIds(db, stay.nightKeys),
  ]);

  const offers = [];
  for (const room of rooms) {
    const fit = roomFitsOccupancy(room, occupancy, settings);
    if (!fit.ok) continue;
    if (blocked.has(room._id.toString())) continue;
    const restriction = evaluateStayAgainstCalendarRestrictions({
      checkIn: input.checkIn,
      checkOut: input.checkOut,
      rules: restrictions,
      roomTypeId: room._id.toString(),
      globalMaxStayNights: limits.maxStayNights,
    });
    if (!restriction.ok) continue;
    const priced = priceRoomStay(room, stay.nightKeys, quoteCurrency, settings);
    offers.push({
      ...serializeRoomOffer(room, stay.nights, priced.currency, priced.total, priced.pricePerNight),
      availableUnitCount: 1,
      ratePlans: await loadSellableRatePlans(db, room._id.toString()),
    });
  }

  return {
    checkIn: input.checkIn,
    checkOut: input.checkOut,
    guests: occupancy.guests,
    adults: occupancy.adults,
    children: occupancy.children,
    infants: occupancy.infants,
    nights: stay.nights,
    rooms: offers.sort((a, b) => a.sortOrder - b.sortOrder || a.pricePerNight - b.pricePerNight),
    bookingMode: "rooms" as const,
    quantity: 1,
    inventoryAuthority: "roomBlocks" as const,
    multiRoomOffered: false,
    villaOffered: false,
    unavailableProducts: [
      { product: "multi_room", reason: "Multi-room booking is unavailable while Inventory V2 is off." },
      { product: "entire_villa", reason: "Entire-villa booking is unavailable while Inventory V2 is off." },
    ],
    notices,
  };
}

function priceRoomStay(
  room: RoomDoc,
  nightKeys: string[],
  quoteCurrency: SupportedCurrency,
  settings: BookingSettingsDocument
) {
  const roomCurrency = assertCurrency(String(room.currency || settings.baseCurrency || "USD"));
  const rate = fxRate(roomCurrency, quoteCurrency, settings.exchangeRates);
  const nightlyMajor = convertMajor(Number(room.pricePerNight || 0), roomCurrency, quoteCurrency, rate);
  const nightly = nightKeys.map((dateKeyValue) => ({
    dateKey: dateKeyValue,
    amount: nightlyMajor,
    amountMinor: majorToMinor(nightlyMajor, quoteCurrency),
  }));
  const subtotal = nightlyMajor * nightKeys.length;
  const taxAmount = applyConfiguredPercent(subtotal, settings.taxPercent);
  const serviceAmount = applyConfiguredPercent(subtotal, settings.serviceChargePercent);
  const total = subtotal + (taxAmount ?? 0) + (serviceAmount ?? 0);
  return {
    currency: quoteCurrency,
    pricePerNight: nightlyMajor,
    nightly,
    subtotal,
    taxAmount,
    taxState: feeState(settings.taxPercent),
    serviceAmount,
    serviceState: feeState(settings.serviceChargePercent),
    total,
    fx:
      roomCurrency === quoteCurrency
        ? null
        : { from: roomCurrency, to: quoteCurrency, rate },
  };
}

function buildFingerprintInput(input: {
  checkIn: string;
  checkOut: string;
  occupancy: PublicOccupancy;
  bookingMode: "rooms" | "entire_villa";
  roomId: string | null;
  quantity: number;
  items?: Array<{ roomTypeId: string; quantity: number }>;
  ratePlanId: string | null;
  currency: string;
  totalMinor: number;
  settingsVersion: number;
  inventoryAuthority: "roomBlocks" | "inventoryNights";
  nightly: Array<{ dateKey: string; amountMinor: number }>;
}) {
  return {
    checkIn: input.checkIn,
    checkOut: input.checkOut,
    adults: input.occupancy.adults,
    children: input.occupancy.children,
    infants: input.occupancy.infants,
    bookingMode: input.bookingMode,
    roomId: input.roomId,
    quantity: input.quantity,
    items: input.items
      ?.map((item) => ({ roomTypeId: item.roomTypeId, quantity: item.quantity }))
      .sort((a, b) => a.roomTypeId.localeCompare(b.roomTypeId)),
    ratePlanId: input.ratePlanId,
    currency: input.currency,
    totalMinor: input.totalMinor,
    settingsVersion: input.settingsVersion,
    inventoryAuthority: input.inventoryAuthority,
    nightly: input.nightly,
  };
}

function priceSelectedRooms(
  lines: Array<{ room: RoomDoc; quantity: number }>,
  nightKeys: string[],
  quoteCurrency: SupportedCurrency,
  settings: BookingSettingsDocument
) {
  const pricedLines = lines.map((line) => ({
    ...line,
    priced: priceRoomStay(line.room, nightKeys, quoteCurrency, settings),
  }));
  const currency = pricedLines[0]?.priced.currency || quoteCurrency;
  const nightly = nightKeys.map((dateKeyValue, index) => {
    const amount = pricedLines.reduce((sum, line) => sum + (line.priced.nightly[index]?.amount || 0) * line.quantity, 0);
    return {
      dateKey: dateKeyValue,
      amount,
      amountMinor: majorToMinor(amount, currency),
    };
  });
  const subtotal = pricedLines.reduce((sum, line) => sum + line.priced.subtotal * line.quantity, 0);
  const taxAmount = applyConfiguredPercent(subtotal, settings.taxPercent);
  const serviceAmount = applyConfiguredPercent(subtotal, settings.serviceChargePercent);
  const total = subtotal + (taxAmount ?? 0) + (serviceAmount ?? 0);
  return {
    currency,
    pricePerNight: nightly[0]?.amount || 0,
    nightly,
    subtotal,
    taxAmount,
    taxState: feeState(settings.taxPercent),
    serviceAmount,
    serviceState: feeState(settings.serviceChargePercent),
    total,
    fx: pricedLines[0]?.priced.fx ?? null,
  };
}

async function assertSelectedRoomsAvailable(
  db: Db,
  input: {
    items: Array<{ roomTypeId: string; quantity: number }>;
    occupancy: PublicOccupancy;
    settings: BookingSettingsDocument;
    availabilityRooms: Array<{ id: string; maxGuests?: number; maxGuestsPerRoom?: number; availableUnitCount?: number }>;
  }
) {
  if (!input.items.length) {
    throw new DomainError("VALIDATION_ERROR", "Select a room to quote.");
  }

  const offers = [];
  for (const item of input.items) {
    const offer = input.availabilityRooms.find((room) => room.id === item.roomTypeId);
    if (!offer) {
      throw new DomainError("INVENTORY_CONFLICT", "This room is no longer available for the selected dates.");
    }
    const availableUnitCount = offer.availableUnitCount ?? 1;
    if (item.quantity > availableUnitCount) {
      throw new DomainError(
        "INVENTORY_CONFLICT",
        `Only ${availableUnitCount} unit(s) are free for the selected room type.`
      );
    }
    const room = (await db.collection(roomsCollectionName()).findOne({ _id: new ObjectId(item.roomTypeId) })) as RoomDoc | null;
    if (!room) throw new DomainError("NOT_FOUND", "Selected room was not found.");
    offers.push({
      id: item.roomTypeId,
      maxGuests: Number(offer.maxGuestsPerRoom || offer.maxGuests || room.maxGuests || 1),
      room,
      quantity: item.quantity,
    });
  }

  const guests = occupancyCapacityCount(input.occupancy, input.settings);
  if (!selectionFitsGuests(input.items, offers, guests)) {
    throw new DomainError(
      "VALIDATION_ERROR",
      `Selected rooms sleep ${combinedSelectionCapacity(input.items, offers)} guests; this stay has ${guests}.`
    );
  }

  return offers;
}

async function assertProductAllowed(input: {
  bookingMode: "rooms" | "entire_villa";
  quantity: number;
  itemCount: number;
}) {
  if ((input.bookingMode === "entire_villa" || input.quantity > 1 || input.itemCount > 1) && !isInventoryV2Enabled()) {
    throw new DomainError(
      "FEATURE_DISABLED",
      input.bookingMode === "entire_villa"
        ? "Entire-villa booking is unavailable while Inventory V2 is off."
        : "Multi-room booking is unavailable while Inventory V2 is off."
    );
  }
}

export async function createPublicQuote(db: Db, raw: PublicQuoteRequest) {
  if (!isPublicBookingV2Enabled() && !isInventoryV2Enabled()) {
    throw new DomainError("FEATURE_DISABLED", "Public quotes are not enabled.");
  }
  const settings = await getBookingSettings(db);
  const occupancy = resolvePublicOccupancy(raw);
  const bookingMode = raw.bookingMode || "rooms";
  const items = raw.items?.length
    ? raw.items
    : raw.roomId
      ? [{ roomTypeId: raw.roomId, quantity: raw.quantity || 1, ratePlanId: raw.ratePlanId }]
      : [];
  const quantity = items.reduce((sum, item) => sum + (item.quantity || 1), 0) || raw.quantity || 1;
  await assertProductAllowed({ bookingMode, quantity, itemCount: items.length });
  if ((quantity > 1 || items.length > 1) && !settings.multiRoomEnabled) {
    throw new DomainError("FEATURE_DISABLED", "Multi-room booking is disabled in booking settings.");
  }

  if (settings.depositEnabled && settings.depositPercent == null) {
    throw new DomainError("VALIDATION_ERROR", "Deposit is enabled but the deposit percent is not recorded.");
  }

  const availability = await searchPublicAvailability(db, {
    checkIn: raw.checkIn,
    checkOut: raw.checkOut,
    adults: occupancy.adults,
    children: occupancy.children,
    infants: occupancy.infants,
    bookingMode,
    quantity: 1,
    currency: raw.currency,
  });

  if (bookingMode === "entire_villa") {
    if (!availability.villa?.available) {
      throw new DomainError("INVENTORY_CONFLICT", availability.villa?.unavailableReasons?.[0] || "Entire villa is unavailable.");
    }
  } else {
    await assertSelectedRoomsAvailable(db, {
      items: items.map((item) => ({ roomTypeId: item.roomTypeId, quantity: item.quantity || 1 })),
      occupancy,
      settings,
      availabilityRooms: availability.rooms,
    });
  }

  if (raw.ratePlanId) {
    const sellable = await loadSellableRatePlans(db, items[0]?.roomTypeId || "");
    if (!sellable.some((plan) => plan.id === raw.ratePlanId)) {
      throw new DomainError("VALIDATION_ERROR", "The selected rate plan is not available for public booking.");
    }
  }

  const roomId = bookingMode === "entire_villa" ? null : items[0]?.roomTypeId || null;
  const selectedRooms =
    bookingMode === "entire_villa"
      ? []
      : await Promise.all(
          items.map(async (item) => {
            const room = (await db.collection(roomsCollectionName()).findOne({ _id: new ObjectId(item.roomTypeId) })) as RoomDoc | null;
            if (!room) throw new DomainError("NOT_FOUND", "Selected room was not found.");
            return { room, quantity: item.quantity || 1 };
          })
        );
  if (bookingMode !== "entire_villa" && selectedRooms.length === 0) {
    throw new DomainError("NOT_FOUND", "Selected room was not found.");
  }

  const stay = validateStayRange(raw.checkIn, raw.checkOut, stayLimits(settings));
  const quoteCurrency = assertCurrency((raw.currency || settings.baseCurrency || "USD").toUpperCase());
  const priced =
    bookingMode === "entire_villa"
      ? await priceVillaStay(db, stay.nightKeys, quoteCurrency, settings)
      : priceSelectedRooms(selectedRooms, stay.nightKeys, quoteCurrency, settings);

  const fingerprint = buildFingerprintInput({
    checkIn: raw.checkIn,
    checkOut: raw.checkOut,
    occupancy,
    bookingMode,
    roomId,
    quantity,
    items: items.map((item) => ({ roomTypeId: item.roomTypeId, quantity: item.quantity || 1 })),
    ratePlanId: raw.ratePlanId || null,
    currency: priced.currency,
    totalMinor: majorToMinor(priced.total, priced.currency),
    settingsVersion: settings.version,
    inventoryAuthority: inventoryAuthority(),
    nightly: priced.nightly.map((night) => ({ dateKey: night.dateKey, amountMinor: night.amountMinor })),
  });
  const version = fingerprintPublicQuote(fingerprint);
  const quoteId = randomUUID();
  const now = new Date();
  const expiresAt = new Date(now.getTime() + PUBLIC_QUOTE_TTL_MS);

  await db.collection(COLLECTION_NAMES.publicQuotes).insertOne({
    _id: new ObjectId(),
    quoteId,
    version,
    expiresAt,
    fingerprint,
    createdAt: now,
  });

  const notices = [
    ...describeOccupancyPolicy(occupancy, settings),
    ...(priced.taxState === "unconfigured"
      ? [{ code: "TAX_UNCONFIGURED", message: "Tax is not recorded. The quoted total is the accommodation subtotal only." }]
      : []),
    ...(settings.depositEnabled
      ? []
      : [{ code: "DEPOSIT_UNCONFIGURED", message: "A deposit policy is not recorded. No deposit is collected with this request." }]),
  ];

  return {
    quoteId,
    version,
    expiresAt: expiresAt.toISOString(),
    checkIn: raw.checkIn,
    checkOut: raw.checkOut,
    nights: stay.nights,
    occupancy,
    bookingMode,
    roomId,
    quantity,
    items: items.map((item) => ({ roomTypeId: item.roomTypeId, quantity: item.quantity || 1 })),
    currency: priced.currency,
    nightly: priced.nightly,
    subtotal: priced.subtotal,
    tax: { state: priced.taxState, amount: priced.taxAmount },
    serviceCharge: { state: priced.serviceState, amount: priced.serviceAmount },
    total: priced.total,
    fx: priced.fx,
    confirmationMode: "manual" as const,
    paymentCapture: false,
    ratePlans: roomId ? await loadSellableRatePlans(db, roomId) : [],
    notices,
    inventoryAuthority: inventoryAuthority(),
  };
}

async function priceVillaStay(
  db: Db,
  nightKeys: string[],
  quoteCurrency: SupportedCurrency,
  settings: BookingSettingsDocument
) {
  const config = await db.collection(COLLECTION_NAMES.villaConfigurations).findOne({ enabled: true });
  if (!config || config.basePriceMinor == null) {
    throw new DomainError("VALIDATION_ERROR", "Entire-villa pricing is not recorded.");
  }
  const villaCurrency = assertCurrency(String(config.currency || settings.baseCurrency));
  const rate = fxRate(villaCurrency, quoteCurrency, settings.exchangeRates);
  const nightlyMajor = convertMajor(minorToMajor(Number(config.basePriceMinor)), villaCurrency, quoteCurrency, rate);
  const nightly = nightKeys.map((dateKeyValue) => ({
    dateKey: dateKeyValue,
    amount: nightlyMajor,
    amountMinor: majorToMinor(nightlyMajor, quoteCurrency),
  }));
  const subtotal = nightlyMajor * nightKeys.length;
  const taxAmount = applyConfiguredPercent(subtotal, settings.taxPercent);
  const serviceAmount = applyConfiguredPercent(subtotal, settings.serviceChargePercent);
  return {
    currency: quoteCurrency,
    pricePerNight: nightlyMajor,
    nightly,
    subtotal,
    taxAmount,
    taxState: feeState(settings.taxPercent),
    serviceAmount,
    serviceState: feeState(settings.serviceChargePercent),
    total: subtotal + (taxAmount ?? 0) + (serviceAmount ?? 0),
    fx: villaCurrency === quoteCurrency ? null : { from: villaCurrency, to: quoteCurrency, rate },
  };
}

function guestFromCreate(input: PublicBookingCreate) {
  const name = input.guest?.name || input.guestName;
  const email = input.guest?.email || input.guestEmail;
  const phone = input.guest?.phone || input.guestPhone;
  if (!name || !email || !phone) {
    throw new DomainError("VALIDATION_ERROR", "Guest name, email and phone are required.");
  }
  return { name, email, phone };
}

export async function createPublicBooking(
  client: MongoClient,
  db: Db,
  raw: PublicBookingCreate,
  idempotencyKey?: string | null
) {
  const settings = await getBookingSettings(db);
  const occupancy = resolvePublicOccupancy(raw);
  const guest = guestFromCreate(raw);
  const bookingMode = raw.bookingMode || "rooms";
  const items = raw.items?.length
    ? raw.items
    : raw.roomId
      ? [{ roomTypeId: raw.roomId, quantity: 1, ratePlanId: raw.ratePlanId }]
      : [];
  const quantity = items.reduce((sum, item) => sum + (item.quantity || 1), 0) || 1;
  await assertProductAllowed({ bookingMode, quantity, itemCount: items.length });
  if ((quantity > 1 || items.length > 1) && !(await getBookingSettings(db)).multiRoomEnabled) {
    throw new DomainError("FEATURE_DISABLED", "Multi-room booking is disabled in booking settings.");
  }

  const checkIn = parseStayDateLegacy(raw.checkIn);
  const checkOut = parseStayDateLegacy(raw.checkOut);
  if (!checkIn || !checkOut) throw new DomainError("VALIDATION_ERROR", "Invalid stay dates.");
  const checkInKey = dateKey(checkIn);
  const checkOutKey = dateKey(checkOut);

  if (idempotencyKey) {
    const existing = await db.collection(COLLECTION_NAMES.idempotencyKeys).findOne({ key: idempotencyKey });
    if (existing?.reservationId) {
      return {
        bookingId: String(existing.reservationId),
        status: "pending" as const,
        replayed: true,
        confirmationMode: "manual" as const,
      };
    }
  }

  if (raw.quoteId) {
    const stored = (await db.collection(COLLECTION_NAMES.publicQuotes).findOne({ quoteId: raw.quoteId })) as PublicQuoteDocument | null;
    if (!stored) throw new DomainError("NOT_FOUND", "The quote was not found. Request a new quote.");
    if (stored.expiresAt.getTime() <= Date.now()) {
      throw new DomainError("QUOTE_EXPIRED", "The quote expired. Review the updated price before submitting.");
    }
    const fresh = await createPublicQuote(db, {
      checkIn: checkInKey,
      checkOut: checkOutKey,
      adults: occupancy.adults,
      children: occupancy.children,
      infants: occupancy.infants,
      bookingMode,
      roomId: items[0]?.roomTypeId,
      quantity,
      ratePlanId: raw.ratePlanId,
      currency: raw.currency,
      items,
    });
    if (fresh.version !== stored.version) {
      throw new DomainError("PRICE_CHANGED", "The quote changed. Review the updated price before submitting.", {
        details: { quote: fresh },
      });
    }
  }

  const quote = await createPublicQuote(db, {
    checkIn: checkInKey,
    checkOut: checkOutKey,
    adults: occupancy.adults,
    children: occupancy.children,
    infants: occupancy.infants,
    bookingMode,
    roomId: items[0]?.roomTypeId,
    quantity,
    ratePlanId: raw.ratePlanId,
    currency: raw.currency,
    items,
  });

  const requestHash = createHash("sha256")
    .update(JSON.stringify({ raw: { ...raw, total: undefined }, quoteVersion: quote.version }))
    .digest("hex");

  if (idempotencyKey) {
    const existing = await db.collection(COLLECTION_NAMES.idempotencyKeys).findOne({ key: idempotencyKey });
    if (existing?.requestHash && existing.requestHash !== requestHash) {
      throw new DomainError("IDEMPOTENCY_CONFLICT", "This idempotency key was already used with a different request.");
    }
    if (existing?.reservationId) {
      return {
        bookingId: String(existing.reservationId),
        status: "pending" as const,
        replayed: true,
        confirmationMode: "manual" as const,
      };
    }
  }

  const bookingId = new ObjectId();
  const now = new Date();
  const holdExpiresAt = computeHoldExpiresAt(
    now,
    settings.pendingHoldDurationHours,
    settings.pendingHoldEnabled,
    settings.autoExpirePending
  );
  const paymentMethod = normalizePublicPaymentMethod(raw.paymentMethod);
  const stay = validateStayRange(checkInKey, checkOutKey, stayLimits(settings));
  const session = client.startSession();

  try {
    await session.withTransaction(async () => {
      if (idempotencyKey) {
        await db.collection(COLLECTION_NAMES.idempotencyKeys).updateOne(
          { key: idempotencyKey },
          {
            $setOnInsert: {
              key: idempotencyKey,
              requestHash,
              createdAt: now,
              expiresAt: new Date(now.getTime() + 24 * 60 * 60 * 1000),
            },
          },
          { upsert: true, session }
        );
        const locked = await db.collection(COLLECTION_NAMES.idempotencyKeys).findOne({ key: idempotencyKey }, { session });
        if (locked?.reservationId) {
          throw new DomainError("IDEMPOTENCY_CONFLICT", "replay");
        }
      }

      const snapshot = {
        immutable: true,
        quoteId: raw.quoteId || quote.quoteId,
        quoteVersion: quote.version,
        currency: quote.currency,
        nightly: quote.nightly,
        subtotal: quote.subtotal,
        tax: quote.tax,
        serviceCharge: quote.serviceCharge,
        total: quote.total,
        fx: quote.fx,
        inventoryAuthority: quote.inventoryAuthority,
        quotedAt: now.toISOString(),
      };

      const roomId = items[0]?.roomTypeId || "";
      const room = roomId
        ? ((await db.collection(roomsCollectionName()).findOne({ _id: new ObjectId(roomId) }, { session })) as RoomDoc | null)
        : null;
      const selectedRoomDocs = [];
      for (const item of items) {
        const selected = (await db.collection(roomsCollectionName()).findOne(
          { _id: new ObjectId(item.roomTypeId) },
          { session }
        )) as RoomDoc | null;
        if (selected) selectedRoomDocs.push({ item, room: selected });
      }
      const roomName =
        bookingMode === "entire_villa"
          ? "Entire villa"
          : selectedRoomDocs
              .map(({ item, room: selected }) => `${item.quantity || 1} × ${selected.name || "Room"}`)
              .join(" + ") || String(room?.name || "Room");

      await db.collection(COLLECTION_NAMES.bookings).insertOne(
        {
          _id: bookingId,
          roomId,
          roomObjectId: room?._id,
          roomName,
          guestName: guest.name,
          guestEmail: guest.email,
          guestPhone: guest.phone,
          guest: { name: guest.name, email: guest.email, phone: guest.phone, adults: occupancy.adults, children: occupancy.children },
          checkIn,
          checkOut,
          checkInKey,
          checkOutKey,
          nightKeys: stay.nightKeys,
          guests: occupancy.guests,
          adults: occupancy.adults,
          children: occupancy.children,
          infants: occupancy.infants,
          nights: stay.nights,
          pricePerNight: quote.nightly[0]?.amount ?? 0,
          subtotal: quote.subtotal,
          taxes: quote.tax.amount ?? 0,
          total: quote.total,
          currency: quote.currency,
          paymentMethod,
          paymentStatus: "unpaid",
          status: "pending",
          confirmationMode: "manual",
          source: "website",
          specialRequests: raw.specialRequests || "",
          bookingMode,
          pricingSnapshot: snapshot,
          holdExpiresAt,
          whatsappSent: false,
          version: 0,
          createdAt: now,
          updatedAt: now,
        },
        { session }
      );

      if (!isInventoryV2Enabled()) {
        if (!roomId) throw new DomainError("VALIDATION_ERROR", "Select a room before sending your booking request.");
        const existingBlock = await db.collection("roomBlocks").findOne(
          { roomId, dateKey: { $in: stay.nightKeys }, active: { $ne: false } },
          { session }
        );
        if (existingBlock) {
          throw new DomainError("INVENTORY_CONFLICT", "This room is no longer available for the selected dates.");
        }
        await db.collection("roomBlocks").insertMany(
          stay.nightKeys.map((night) => ({
            roomId,
            roomObjectId: new ObjectId(roomId),
            roomName: String(room?.name || "Room"),
            bookingId: bookingId.toString(),
            bookingObjectId: bookingId,
            dateKey: night,
            type: "booking",
            status: "pending",
            active: true,
            source: "website",
            holdExpiresAt,
            createdAt: now,
            updatedAt: now,
          })),
          { session }
        );
      } else if (bookingMode === "entire_villa") {
        await allocateEntireVillaInSession(db, session, {
          reservationId: bookingId.toString(),
          checkInKey,
          checkOutKey,
          allocationType: "pending_hold",
          status: "pending",
          source: "website",
          holdExpiresAt,
        });
      } else {
        const lines = [];
        for (const { item, room: selected } of selectedRoomDocs) {
          const itemId = new ObjectId();
          await db.collection(COLLECTION_NAMES.reservationItems).insertOne(
            {
              _id: itemId,
              bookingId,
              roomTypeId: new ObjectId(item.roomTypeId),
              roomTypeName: String(selected.name || "Room"),
              quantity: item.quantity || 1,
              assignedUnitIds: [],
              guests: { adults: occupancy.adults, children: occupancy.children, infants: occupancy.infants },
              status: "active",
              createdAt: now,
              updatedAt: now,
            },
            { session }
          );
          lines.push({
            roomTypeId: item.roomTypeId,
            quantity: item.quantity || 1,
            reservationItemId: itemId.toString(),
          });
        }
        const allocation = await allocateMultipleRoomsInSession(db, session, {
          reservationId: bookingId.toString(),
          checkInKey,
          checkOutKey,
          lines,
          allocationType: "pending_hold",
          status: "pending",
          source: "website",
          holdExpiresAt,
        });
        for (const line of lines) {
          const assignedUnitIds = [
            ...new Set(
              allocation.allocated
                .filter((night) => night.roomTypeId === line.roomTypeId)
                .map((night) => new ObjectId(night.unitId))
            ),
          ];
          await db.collection(COLLECTION_NAMES.reservationItems).updateOne(
            { _id: new ObjectId(line.reservationItemId) },
            { $set: { assignedUnitIds } },
            { session }
          );
        }
      }

      if (idempotencyKey) {
        await db.collection(COLLECTION_NAMES.idempotencyKeys).updateOne(
          { key: idempotencyKey },
          { $set: { reservationId: bookingId, completedAt: new Date() } },
          { session }
        );
      }
    });
  } catch (error) {
    if (error instanceof DomainError && error.message === "replay" && idempotencyKey) {
      const existing = await db.collection(COLLECTION_NAMES.idempotencyKeys).findOne({ key: idempotencyKey });
      if (existing?.reservationId) {
        return {
          bookingId: String(existing.reservationId),
          status: "pending" as const,
          replayed: true,
          confirmationMode: "manual" as const,
        };
      }
    }
    if (error instanceof MongoServerError && error.code === 11000) {
      throw new DomainError("INVENTORY_CONFLICT", "This room is no longer available for the selected dates.");
    }
    throw error;
  } finally {
    await session.endSession();
  }

  return {
    bookingId: bookingId.toString(),
    status: "pending" as const,
    replayed: false,
    confirmationMode: "manual" as const,
    total: quote.total,
    currency: quote.currency,
    holdExpiresAt: holdExpiresAt?.toISOString() ?? null,
  };
}
