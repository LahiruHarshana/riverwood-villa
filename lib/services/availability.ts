import { ObjectId, type ClientSession, type Db } from "mongodb";
import { COLLECTION_NAMES, roomsCollectionName } from "@/lib/db/collections";
import { DomainError } from "@/lib/domain/errors";
import { isRoomPubliclyVisible } from "@/lib/domain/rooms/publication";
import type { RoomTypeDocument } from "@/lib/domain/rooms/types";
import type { RoomUnitDocument } from "@/lib/domain/inventory/types";
import { validateStayRange } from "@/lib/services/stay-dates";
import { getBookingSettings } from "@/lib/services/booking-settings";
import { getEnabledVillaConfiguration, resolveIncludedUnits } from "@/lib/services/villa-inventory";

export type AvailabilityQuery = {
  checkInKey: string;
  checkOutKey: string;
  adults?: number;
  children?: number;
  infants?: number;
  roomCount?: number;
  roomTypeIds?: string[];
  unitIds?: string[];
  mode?: "rooms" | "entire_villa";
  ignoreReservationId?: string;
  /** When false, include draft/unpublished for admin (default true = public rules). */
  publicOnly?: boolean;
  includeUnitIdsInResult?: boolean;
  /**
   * Public multi-room search: keep a room type visible when one unit cannot
   * hold the whole party, as long as free units exist.
   */
  allowSplitOccupancy?: boolean;
};

export type RoomTypeAvailability = {
  roomTypeId: string;
  name: string;
  slug: string;
  maxGuests: number;
  availableUnitCount: number;
  requestedQuantity: number;
  eligibleUnitIds: string[];
  available: boolean;
  unavailableReasons: string[];
};

export type AvailabilityResult = {
  checkInKey: string;
  checkOutKey: string;
  nights: number;
  nightKeys: string[];
  mode: "rooms" | "entire_villa";
  roomTypes: RoomTypeAvailability[];
  villa?: {
    available: boolean;
    includedUnitCount: number;
    missingUnitIds: string[];
    unavailableReasons: string[];
    configurationVersion?: number;
  };
};

function toObjectId(id: string): ObjectId {
  if (!ObjectId.isValid(id)) throw new DomainError("VALIDATION_ERROR", `Invalid id: ${id}`);
  return new ObjectId(id);
}

/**
 * Units free for EVERY night in nightKeys (contiguous stay).
 * Independent daily counts are intentionally not used for "available continuous room".
 */
export async function findUnitsFreeForEntireStay(
  db: Db,
  unitIds: ObjectId[],
  nightKeys: string[],
  options?: { ignoreReservationId?: string; session?: ClientSession }
): Promise<ObjectId[]> {
  if (unitIds.length === 0 || nightKeys.length === 0) return [];

  const filter: Record<string, unknown> = {
    unitId: { $in: unitIds },
    dateKey: { $in: nightKeys },
    active: true,
  };

  if (options?.ignoreReservationId && ObjectId.isValid(options.ignoreReservationId)) {
    filter.reservationId = { $ne: toObjectId(options.ignoreReservationId) };
  }

  const blocked = await db
    .collection(COLLECTION_NAMES.inventoryNights)
    .find(filter, { session: options?.session, projection: { unitId: 1, dateKey: 1 } })
    .toArray();

  const blockedByUnit = new Map<string, Set<string>>();
  for (const row of blocked) {
    const id = String(row.unitId);
    if (!blockedByUnit.has(id)) blockedByUnit.set(id, new Set());
    blockedByUnit.get(id)!.add(String(row.dateKey));
  }

  return unitIds.filter((unitId) => {
    const set = blockedByUnit.get(unitId.toString());
    if (!set) return true;
    // Must have zero blocked nights in the stay
    return set.size === 0;
  });
}

function capacityOk(
  room: RoomTypeDocument,
  adults: number,
  children: number,
  infants: number,
  childrenCountTowardMax: boolean
): boolean {
  const totalGuests = adults + (childrenCountTowardMax ? children : 0) + (childrenCountTowardMax ? infants : 0);
  const maxGuests = Number(room.maxGuests || 1);
  if (totalGuests > maxGuests) return false;
  if (typeof room.maxAdults === "number" && adults > room.maxAdults) return false;
  if (typeof room.maxChildren === "number" && children > room.maxChildren) return false;
  if (typeof room.maxInfants === "number" && infants > room.maxInfants) return false;
  return true;
}

export async function searchAvailability(
  db: Db,
  query: AvailabilityQuery,
  session?: ClientSession
): Promise<AvailabilityResult> {
  const settings = await getBookingSettings(db, session);
  const stay = validateStayRange(query.checkInKey, query.checkOutKey, {
    minStayNights: settings.minStayNights,
    maxStayNights: settings.maxStayNights,
  });

  const adults = query.adults ?? 1;
  const children = query.children ?? 0;
  const infants = query.infants ?? 0;
  const mode = query.mode || "rooms";
  const publicOnly = query.publicOnly !== false;
  const requestedQuantity = Math.max(1, query.roomCount || 1);

  if (mode === "entire_villa") {
    if (!settings.entireVillaEnabled) {
      return {
        checkInKey: query.checkInKey,
        checkOutKey: query.checkOutKey,
        nights: stay.nights,
        nightKeys: stay.nightKeys,
        mode,
        roomTypes: [],
        villa: {
          available: false,
          includedUnitCount: 0,
          missingUnitIds: [],
          unavailableReasons: ["Entire villa booking is disabled."],
        },
      };
    }

    const config = await getEnabledVillaConfiguration(db, session);
    if (!config) {
      return {
        checkInKey: query.checkInKey,
        checkOutKey: query.checkOutKey,
        nights: stay.nights,
        nightKeys: stay.nightKeys,
        mode,
        roomTypes: [],
        villa: {
          available: false,
          includedUnitCount: 0,
          missingUnitIds: [],
          unavailableReasons: ["Entire villa is not configured or not approved."],
        },
      };
    }

    const units = await resolveIncludedUnits(db, config, session);
    const free = await findUnitsFreeForEntireStay(
      db,
      units.map((u) => u._id as ObjectId),
      stay.nightKeys,
      { ignoreReservationId: query.ignoreReservationId, session }
    );
    const freeSet = new Set(free.map((id) => id.toString()));
    const missingUnitIds = units
      .map((u) => (u._id as ObjectId).toString())
      .filter((id) => !freeSet.has(id));

    const reasons: string[] = [];
    if (missingUnitIds.length) {
      reasons.push("One or more included units are unavailable for the full stay.");
    }
    const totalCapacity = config.maxGuests ?? units.length * 2;
    if (adults + children + infants > totalCapacity) {
      reasons.push("Guest count exceeds villa capacity.");
    }

    return {
      checkInKey: query.checkInKey,
      checkOutKey: query.checkOutKey,
      nights: stay.nights,
      nightKeys: stay.nightKeys,
      mode,
      roomTypes: [],
      villa: {
        available: reasons.length === 0,
        includedUnitCount: units.length,
        missingUnitIds,
        unavailableReasons: reasons,
        configurationVersion: config.configurationVersion,
      },
    };
  }

  const roomQuery: Record<string, unknown> = {};
  if (query.roomTypeIds?.length) {
    roomQuery._id = { $in: query.roomTypeIds.map(toObjectId) };
  }

  const rooms = (await db
    .collection(roomsCollectionName())
    .find(roomQuery, { session })
    .toArray()) as RoomTypeDocument[];

  const visibleRooms = rooms.filter((room) => (publicOnly ? isRoomPubliclyVisible(room) : true));

  const roomTypes: RoomTypeAvailability[] = [];

  for (const room of visibleRooms) {
    const reasons: string[] = [];
    const units = (await db
      .collection(COLLECTION_NAMES.roomUnits)
      .find(
        {
          roomTypeId: room._id,
          operationalStatus: "in_service",
          ...(query.unitIds?.length
            ? { _id: { $in: query.unitIds.map(toObjectId) } }
            : {}),
        },
        { session }
      )
      .sort({ normalizedRoomNumber: 1 })
      .toArray()) as RoomUnitDocument[];

    if (
      !query.allowSplitOccupancy &&
      !capacityOk(room, adults, children, infants, settings.childPolicy.childrenCountTowardMaxGuests)
    ) {
      reasons.push("Guest capacity exceeded for this room type.");
    }

    const freeUnits = await findUnitsFreeForEntireStay(
      db,
      units.map((u) => u._id),
      stay.nightKeys,
      { ignoreReservationId: query.ignoreReservationId, session }
    );

    const eligibleUnitIds = freeUnits.map((id) => id.toString());
    if (eligibleUnitIds.length < requestedQuantity) {
      reasons.push(
        `Only ${eligibleUnitIds.length} continuous unit(s) available; requested ${requestedQuantity}.`
      );
    }

    roomTypes.push({
      roomTypeId: room._id.toString(),
      name: room.name || "Room",
      slug: room.slug || room._id.toString(),
      maxGuests: Number(room.maxGuests || 1),
      availableUnitCount: eligibleUnitIds.length,
      requestedQuantity,
      eligibleUnitIds: query.includeUnitIdsInResult || !publicOnly ? eligibleUnitIds : [],
      available: reasons.length === 0 && eligibleUnitIds.length >= requestedQuantity,
      unavailableReasons: reasons,
    });
  }

  return {
    checkInKey: query.checkInKey,
    checkOutKey: query.checkOutKey,
    nights: stay.nights,
    nightKeys: stay.nightKeys,
    mode,
    roomTypes,
  };
}
