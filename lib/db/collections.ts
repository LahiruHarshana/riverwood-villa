import type { Collection, Db, Document } from "mongodb";

export const COLLECTION_NAMES = {
  rooms: "rooms",
  bookings: "bookings",
  roomBlocks: "roomBlocks",
  analytics: "analytics",
  roomUnits: "roomUnits",
  villaConfigurations: "villaConfigurations",
  inventoryNights: "inventoryNights",
  reservationItems: "reservationItems",
  reservationEvents: "reservationEvents",
  bookingSettings: "bookingSettings",
  bookingSettingsEvents: "bookingSettingsEvents",
  payments: "payments",
  roomAmenities: "roomAmenities",
  idempotencyKeys: "idempotencyKeys",
  roomDrafts: "roomDrafts",
  ratePlans: "ratePlans",
  ratePlanEvents: "ratePlanEvents",
  ratePlanGraphLock: "ratePlanGraphLock",
  seasonalRates: "seasonalRates",
  seasonalRateEvents: "seasonalRateEvents",
  dailyRates: "dailyRates",
  dailyRateEvents: "dailyRateEvents",
  weekendPricing: "weekendPricing",
  weekendPricingEvents: "weekendPricingEvents",
  occupancyRules: "occupancyRules",
  occupancyRuleEvents: "occupancyRuleEvents",
  dynamicPricingLock: "dynamicPricingLock",
  restrictions: "restrictions",
  restrictionEvents: "restrictionEvents",
  calendarBatches: "calendarBatches",
  calendarEvents: "calendarEvents",
  calendarLock: "calendarLock",
  publicQuotes: "publicQuotes",
  notificationOutbox: "notificationOutbox",
} as const;

export type CollectionName = (typeof COLLECTION_NAMES)[keyof typeof COLLECTION_NAMES];

export function roomsCollectionName(): string {
  return process.env.MONGODB_ROOMS_COLLECTION || COLLECTION_NAMES.rooms;
}

export function getCollection<T extends Document>(db: Db, name: CollectionName): Collection<T> {
  if (name === COLLECTION_NAMES.rooms) {
    return db.collection<T>(roomsCollectionName());
  }
  return db.collection<T>(name);
}
