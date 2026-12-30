import { z } from "zod";
import { SUPPORTED_CURRENCIES } from "@/lib/domain/money/types";

const emptyToUndefined = (value: unknown) => (value === null || value === "" ? undefined : value);
const optionalNumber = <T extends z.ZodTypeAny>(schema: T) => z.preprocess(emptyToUndefined, schema.optional());

export const WIZARD_STEP_COUNT = 8;

export const ACCOMMODATION_TYPES = [
  "Single Room",
  "Double Room",
  "Twin Room",
  "Twin or Double Room",
  "Triple Room",
  "Quadruple Room",
  "Family Room",
  "Suite",
  "Studio",
  "Apartment",
  "Bungalow",
  "Villa",
  "Other",
] as const;

export const ROOM_VIEW_OPTIONS = [
  "Garden view",
  "River view",
  "Pool view",
  "Sea view",
  "Mountain view",
  "City view",
  "Courtyard view",
  "No particular view",
] as const;

export const PHOTO_CATEGORIES = [
  "Bedroom",
  "Bathroom",
  "Living Area",
  "Kitchen",
  "Balcony",
  "Terrace",
  "Room View",
  "Exterior",
  "Pool",
  "Other",
] as const;

export const bedTypeSchema = z.enum([
  "single",
  "double",
  "large_double",
  "queen",
  "king",
  "extra_large_double",
  "twin",
  "bunk",
  "sofa",
  "futon",
  "other",
]);

export const bedEntrySchema = z.object({
  type: bedTypeSchema,
  quantity: z.number().int().min(1),
  widthCm: z.number().positive().optional(),
  lengthCm: z.number().positive().optional(),
  measurementUnit: z.enum(["cm", "in"]).optional(),
});

export const bedroomConfigSchema = z.object({
  id: z.string().optional(),
  name: z.string().optional(),
  beds: z.array(bedEntrySchema).default([]),
});

export const livingRoomSleepingSchema = z.object({
  enabled: z.boolean().default(false),
  beds: z.array(bedEntrySchema).default([]),
});

export const bathroomConfigSchema = z.object({
  id: z.string().optional(),
  name: z.string().optional(),
  bathroomType: z.enum(["private", "shared", "ensuite"]).default("private"),
  ensuite: z.boolean().default(true),
  accessibleShower: z.boolean().default(false),
  grabRails: z.boolean().default(false),
  toilet: z.boolean().default(false),
  shower: z.boolean().default(false),
  bathtub: z.boolean().default(false),
  hotWater: z.boolean().default(false),
  towels: z.boolean().default(false),
  toiletPaper: z.boolean().default(false),
  toiletries: z.boolean().default(false),
  hairdryer: z.boolean().default(false),
  bidet: z.boolean().default(false),
  slippers: z.boolean().default(false),
  bathrobe: z.boolean().default(false),
  additionalToilet: z.boolean().default(false),
  customFacilities: z.array(z.string()).default([]),
});

/** Absolute http(s) URLs and site-relative property assets such as `/villa/photo.jpg`. */
export const mediaUrlSchema = z
  .string()
  .min(1, "Photo URL is required")
  .refine(
    (value) => value.startsWith("/") || /^https?:\/\//i.test(value),
    "Photo must be an absolute URL or a site-relative path"
  );

export const mediaItemSchema = z.object({
  id: z.string().optional(),
  url: mediaUrlSchema,
  cloudinaryPublicId: z.string().optional(),
  alt: z.string().optional(),
  caption: z.string().optional(),
  category: z.string().optional(),
  isCover: z.boolean().optional(),
  sortOrder: z.number().int().optional(),
  linkedBedroomId: z.string().optional(),
  linkedBathroomId: z.string().optional(),
  width: z.number().int().positive().optional(),
  height: z.number().int().positive().optional(),
});

export const physicalRoomDraftSchema = z.object({
  roomNumber: z.string().min(1),
  internalName: z.string().optional(),
  floor: z.string().optional(),
  section: z.string().optional(),
  notes: z.string().optional(),
});

export const roomWizardSchema = z.object({
  category: z.string().optional(),
  roomType: z.string().optional(),
  name: z.string().min(1, "Public room name is required"),
  internalName: z.string().optional(),
  slug: z.string().min(1, "URL slug is required").regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "Invalid slug"),
  physicalRoomCountHint: optionalNumber(z.number().int().min(1)),
  sizeValue: optionalNumber(z.number().positive()),
  sizeUnit: z.enum(["sqm", "sqft"]).optional(),
  roomViews: z.array(z.string()).default([]),
  bedrooms: z.number().int().min(0).default(0),
  bathrooms: z.number().int().min(0).default(0),
  livingRooms: z.number().int().min(0).default(0),
  smokingPolicy: z.enum(["non_smoking", "smoking", "unknown"]).default("non_smoking"),
  shortDescription: z.string().max(280).optional(),
  description: z.string().optional(),
  maxGuests: z.number().int().min(1).default(2),
  maxAdults: optionalNumber(z.number().int().min(1)),
  maxChildren: optionalNumber(z.number().int().min(0)),
  maxInfants: optionalNumber(z.number().int().min(0)),
  bedConfiguration: z
    .object({
      bedrooms: z.array(bedroomConfigSchema).default([]),
      alternativeConfigurations: z.array(bedroomConfigSchema).default([]),
      livingRoom: livingRoomSleepingSchema.default({ enabled: false, beds: [] }),
      extraBedAvailable: z.boolean().default(false),
      extraBedQty: optionalNumber(z.number().int().min(0)),
      babyCotAvailable: z.boolean().default(false),
      babyCotQty: optionalNumber(z.number().int().min(0)),
    })
    .default({
      bedrooms: [],
      alternativeConfigurations: [],
      livingRoom: { enabled: false, beds: [] },
      extraBedAvailable: false,
      babyCotAvailable: false,
    }),
  bathroomConfigurations: z.array(bathroomConfigSchema).default([]),
  amenities: z.array(z.string()).default([]),
  amenityIds: z.array(z.string()).default([]),
  images: z.array(z.string()).default([]),
  media: z.array(mediaItemSchema).default([]),
  physicalRooms: z.array(physicalRoomDraftSchema).default([]),
  pricePerNight: optionalNumber(z.number().min(0)),
  currency: z.enum(SUPPORTED_CURRENCIES).default("USD"),
  minStayNights: optionalNumber(z.number().int().min(1)),
  maxStayNights: optionalNumber(z.number().int().min(1)),
  wizardStep: z.number().int().min(1).max(WIZARD_STEP_COUNT).default(1),
  version: optionalNumber(z.number().int().min(1)),
});

export type RoomWizardFormValues = z.infer<typeof roomWizardSchema>;

export const draftRoomWizardSchema = roomWizardSchema.partial().extend({
  name: z.string().min(1).optional(),
  slug: z.string().min(1).optional(),
});

export const publishRoomWizardSchema = roomWizardSchema.extend({
  description: z.string().min(20, "Description must be at least 20 characters"),
  pricePerNight: z.number().min(1, "Base nightly rate is required"),
  maxGuests: z.number().int().min(1),
  bedrooms: z.number().int().min(1),
  bathrooms: z.number().int().min(1),
  images: z.array(z.string()).min(1, "At least one photo is required"),
});

export function slugFromName(name: string): string {
  return name
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, "")
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
}