import { z } from "zod";

export const roomUnitCreateSchema = z.object({
  roomTypeId: z.string().min(1),
  roomNumber: z.string().min(1).max(64),
  internalName: z.string().max(120).optional(),
  floor: z.string().max(64).optional(),
  building: z.string().max(64).optional(),
  operationalStatus: z.enum(["in_service", "out_of_service", "archived"]).default("in_service"),
  notes: z.string().max(2000).optional(),
});

export const roomUnitUpdateSchema = roomUnitCreateSchema.partial().omit({ roomTypeId: true }).extend({
  roomTypeId: z.string().min(1).optional(),
  version: z.number().int().min(0).optional(),
});

export const villaConfigurationSchema = z.object({
  name: z.string().min(1),
  slug: z.string().min(1).optional(),
  publicDisplayName: z.string().max(120).optional(),
  description: z.string().optional(),
  enabled: z.boolean(),
  includedUnitIds: z.array(z.string().min(1)),
  excludedUnitIds: z.array(z.string().min(1)).default([]),
  maxGuests: z.number().int().min(1).optional(),
  maxAdults: z.number().int().min(0).optional(),
  maxChildren: z.number().int().min(0).optional(),
  maxInfants: z.number().int().min(0).optional(),
  mappingApproved: z.boolean().default(false),
  configurationVersion: z.number().int().min(0).optional(),
});

export const blockCreateSchema = z.object({
  unitIds: z.array(z.string().min(1)).min(1),
  checkInKey: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  checkOutKey: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  allocationType: z.enum(["maintenance", "owner_block"]),
  reason: z.string().max(2000).optional(),
});

export function normalizeRoomNumber(value: string): string {
  return value.trim().toUpperCase().replace(/\s+/g, "");
}
