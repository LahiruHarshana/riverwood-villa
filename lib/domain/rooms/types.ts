import type { ObjectId } from "mongodb";
import type { SupportedCurrency } from "@/lib/domain/money/types";

export type RoomLifecycleStatus = "draft" | "published" | "unpublished" | "archived";

export type BedType =
  | "single"
  | "double"
  | "queen"
  | "king"
  | "twin"
  | "sofa"
  | "bunk"
  | "extra_large_double"
  | "other";

export type BedEntry = {
  type: BedType;
  quantity: number;
};

export type BedroomConfiguration = {
  name?: string;
  beds: BedEntry[];
};

export type RoomMediaItem = {
  url: string;
  alt?: string;
  category?: string;
  isCover?: boolean;
  sortOrder?: number;
};

export type RoomTypeDocument = {
  _id: ObjectId;
  name: string;
  slug: string;
  description: string;
  shortDescription?: string;
  internalName?: string;
  category?: string;
  pricePerNight: number;
  basePriceMinor?: number;
  currency?: SupportedCurrency | string;
  maxGuests: number;
  maxAdults?: number;
  maxChildren?: number;
  maxInfants?: number;
  bedrooms: number;
  bathrooms: number;
  livingRooms?: number;
  sizeValue?: number;
  sizeUnit?: "sqm" | "sqft";
  smokingPolicy?: string;
  roomViews?: string[];
  bedConfiguration?: {
    bedrooms?: BedroomConfiguration[];
    alternativeConfigurations?: BedroomConfiguration[];
    livingRoom?: {
      enabled?: boolean;
      beds?: BedroomConfiguration["beds"];
    };
    extraBedAvailable?: boolean;
    extraBedQty?: number;
    babyCotAvailable?: boolean;
    babyCotQty?: number;
  };
  bathroomFacilities?: Record<string, boolean | string>;
  bathroomConfigurations?: unknown[];
  physicalRoomsDraft?: Array<{
    roomNumber: string;
    internalName?: string;
    floor?: string;
    section?: string;
    notes?: string;
  }>;
  physicalRoomCountHint?: number;
  roomType?: string;
  amenities: string[];
  amenityIds?: ObjectId[];
  images: string[];
  media?: RoomMediaItem[];
  isAvailable: boolean;
  status?: string;
  lifecycleStatus?: RoomLifecycleStatus;
  publishedAt?: Date;
  unpublishedAt?: Date;
  archivedAt?: Date;
  configurationComplete?: boolean;
  wizardStep?: number;
  sortOrder?: number;
  schemaVersion?: number;
  version?: number;
  createdAt: Date;
  updatedAt?: Date;
};
