import type { ObjectId } from "mongodb";

export const AMENITY_CATEGORY_ORDER = [
  "General",
  "Bedroom",
  "Bathroom",
  "Internet",
  "Media and Technology",
  "Kitchen",
  "Food and Drink",
  "Outdoor",
  "Room Views",
  "Accessibility",
  "Safety and Security",
  "Furniture",
  "Cleaning and Services",
  "Family and Children",
  "Other",
] as const;

export type AmenityCategory = (typeof AMENITY_CATEGORY_ORDER)[number];

export type RoomAmenityDocument = {
  _id: ObjectId;
  key: string;
  displayName: string;
  category: AmenityCategory;
  iconId: string;
  description?: string;
  displayOrder: number;
  active: boolean;
  publicVisible: boolean;
  archivedAt?: Date;
  usageCount?: number;
  createdAt: Date;
  updatedAt: Date;
};