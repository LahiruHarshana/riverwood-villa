import { z } from "zod";
import { TIMELINE_VIEWS } from "@/lib/domain/reservations/timeline";

const dateKey = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use a YYYY-MM-DD date.");

export const reservationTimelineQuerySchema = z.object({
  startDate: dateKey.optional(),
  view: z.enum(TIMELINE_VIEWS).default("multiweek"),
  roomTypeId: z.string().trim().min(1).optional(),
  status: z.enum(["pending", "confirmed", "checked_in"]).optional(),
  source: z.string().trim().min(1).max(40).optional(),
  q: z.string().trim().max(120).optional(),
});

export type ReservationTimelineQuery = z.infer<typeof reservationTimelineQuerySchema>;
