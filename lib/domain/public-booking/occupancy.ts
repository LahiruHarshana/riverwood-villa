import type { BookingSettingsDocument } from "@/lib/domain/settings/types";

export type PublicOccupancy = {
  adults: number;
  children: number;
  infants: number;
  guests: number;
};

export type OccupancyNotice = {
  code: string;
  message: string;
};

export function resolvePublicOccupancy(input: {
  guests?: number | null;
  adults?: number | null;
  children?: number | null;
  infants?: number | null;
}): PublicOccupancy {
  const children = Number.isInteger(input.children) ? Math.max(0, Number(input.children)) : 0;
  const infants = Number.isInteger(input.infants) ? Math.max(0, Number(input.infants)) : 0;
  const adults = Number.isInteger(input.adults)
    ? Math.max(0, Number(input.adults))
    : Number.isInteger(input.guests)
      ? Math.max(1, Number(input.guests) - children - infants)
      : 1;
  const guests = adults + children + infants;
  return { adults, children, infants, guests };
}

export function occupancyCapacityCount(
  occupancy: PublicOccupancy,
  settings: BookingSettingsDocument
): number {
  const children = settings.childPolicy.childrenCountTowardMaxGuests ? occupancy.children : 0;
  const infants = settings.childPolicy.infantsCountTowardMaxGuests ? occupancy.infants : 0;
  return occupancy.adults + children + infants;
}

export function describeOccupancyPolicy(
  occupancy: PublicOccupancy,
  settings: BookingSettingsDocument
): OccupancyNotice[] {
  const notices: OccupancyNotice[] = [];
  if (occupancy.children > 0 && settings.childPolicy.childAgeMax == null) {
    notices.push({
      code: "CHILD_AGES_UNCONFIGURED",
      message: "Child age bands are not recorded. Children count toward room capacity.",
    });
  }
  if (occupancy.infants > 0 && settings.childPolicy.infantAgeMax == null) {
    notices.push({
      code: "INFANT_AGES_UNCONFIGURED",
      message: "Infant age bands are not recorded. Infants are not given a separate public rate.",
    });
  }
  if (settings.adultAgeMin == null) {
    notices.push({
      code: "ADULT_AGE_UNCONFIGURED",
      message: "The adult minimum age is not recorded. Guest counts are used as entered.",
    });
  }
  return notices;
}

export function roomFitsOccupancy(
  room: { maxGuests?: number; maxAdults?: number; maxChildren?: number; maxInfants?: number },
  occupancy: PublicOccupancy,
  settings: BookingSettingsDocument
): { ok: boolean; reasons: string[] } {
  const reasons: string[] = [];
  const counted = occupancyCapacityCount(occupancy, settings);
  const maxGuests = Number(room.maxGuests || 1);
  if (counted > maxGuests) {
    reasons.push(`This room allows a maximum of ${maxGuests} guests.`);
  }
  if (typeof room.maxAdults === "number" && occupancy.adults > room.maxAdults) {
    reasons.push(`This room allows a maximum of ${room.maxAdults} adults.`);
  }
  if (typeof room.maxChildren === "number" && occupancy.children > room.maxChildren) {
    reasons.push(`This room allows a maximum of ${room.maxChildren} children.`);
  }
  if (typeof room.maxInfants === "number" && occupancy.infants > room.maxInfants) {
    reasons.push(`This room allows a maximum of ${room.maxInfants} infants.`);
  }
  if (occupancy.adults < 1) {
    reasons.push("At least one adult is required.");
  }
  return { ok: reasons.length === 0, reasons };
}
