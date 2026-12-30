/**
 * Public booking capability gate.
 * Default false keeps guest search and POST /api/bookings on the legacy request-to-book path.
 * Isolated tests may enable this flag. Production must keep it off until owner approval.
 */

export function isPublicBookingV2Enabled(): boolean {
  const raw = (process.env.PUBLIC_BOOKING_V2 || "false").toLowerCase().trim();
  return raw === "true" || raw === "1" || raw === "yes";
}

/**
 * Public rate-plan sales stay off unless an explicit env gate is on.
 * Admin save/activate alone never sells a plan.
 */
export function isPublicRatePlanSalesEnabled(): boolean {
  const raw = (process.env.PUBLIC_RATE_PLANS || "false").toLowerCase().trim();
  return raw === "true" || raw === "1" || raw === "yes";
}
