import { DomainError } from "@/lib/domain/errors";
import { RESERVATION_STATUSES } from "@/lib/domain/reservations/compatibility";

export const RESERVATION_SORT_FIELDS = ["createdAt", "checkIn", "checkOut", "guestName", "status", "total"] as const;
export type ReservationSortField = (typeof RESERVATION_SORT_FIELDS)[number];

export type ReservationListQuery = {
  status?: string;
  source?: string;
  q?: string;
  roomId?: string;
  view?: string;
  arrivalFrom?: string;
  arrivalTo?: string;
  departureFrom?: string;
  departureTo?: string;
  checkInFrom?: string;
  checkInTo?: string;
  sort: ReservationSortField;
  order: "asc" | "desc";
  page: number;
  pageSize: number;
  paginate: boolean;
};

const DATE_KEY = /^\d{4}-\d{2}-\d{2}$/;

function optionalDate(value: string | null, label: string): string | undefined {
  if (!value) return undefined;
  if (!DATE_KEY.test(value)) {
    throw new DomainError("VALIDATION_ERROR", `${label} must be a YYYY-MM-DD date.`);
  }
  return value;
}

export function parseReservationListQuery(
  params: URLSearchParams | Record<string, string | undefined>,
  options: { paginate?: boolean } = {}
): ReservationListQuery {
  const get = (key: string) => {
    if (params instanceof URLSearchParams) return params.get(key) || undefined;
    return params[key];
  };

  const status = get("status");
  if (status && status !== "all" && !RESERVATION_STATUSES.includes(status as (typeof RESERVATION_STATUSES)[number])) {
    throw new DomainError("VALIDATION_ERROR", "Unknown reservation status filter.");
  }

  const sortRaw = get("sort") || "createdAt";
  if (!RESERVATION_SORT_FIELDS.includes(sortRaw as ReservationSortField)) {
    throw new DomainError("VALIDATION_ERROR", "Unsupported sort field.");
  }

  const orderRaw = (get("order") || "desc").toLowerCase();
  if (orderRaw !== "asc" && orderRaw !== "desc") {
    throw new DomainError("VALIDATION_ERROR", "Sort order must be asc or desc.");
  }

  const paginate = options.paginate ?? Boolean(get("page") || get("pageSize") || options.paginate);
  const page = Math.max(1, Number(get("page") || 1) || 1);
  const pageSize = Math.min(100, Math.max(1, Number(get("pageSize") || 20) || 20));

  return {
    status: status && status !== "all" ? status : undefined,
    source: get("source") || undefined,
    q: get("q")?.trim() || undefined,
    roomId: get("roomId") || undefined,
    view: get("view") || undefined,
    arrivalFrom: optionalDate(get("arrivalFrom") || get("checkInFrom") || null, "Arrival from"),
    arrivalTo: optionalDate(get("arrivalTo") || get("checkInTo") || null, "Arrival to"),
    departureFrom: optionalDate(get("departureFrom") || null, "Departure from"),
    departureTo: optionalDate(get("departureTo") || null, "Departure to"),
    checkInFrom: optionalDate(get("checkInFrom") || null, "Check-in from"),
    checkInTo: optionalDate(get("checkInTo") || null, "Check-in to"),
    sort: sortRaw as ReservationSortField,
    order: orderRaw,
    page,
    pageSize,
    paginate: options.paginate ?? paginate,
  };
}

export function utcDayStart(dateKey: string): Date {
  return new Date(`${dateKey}T00:00:00.000Z`);
}

export function utcDayEnd(dateKey: string): Date {
  return new Date(`${dateKey}T23:59:59.999Z`);
}
