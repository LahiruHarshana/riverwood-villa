import { ObjectId, type Db } from "mongodb";
import { COLLECTION_NAMES, roomsCollectionName } from "@/lib/db/collections";
import { isInventoryV2Enabled } from "@/lib/config/inventory-mode";
import {
  assignmentLabel,
  daysForTimelineView,
  displayStateForReservation,
  enumerateTimelineDates,
  legacyRoomTypeLabel,
  liveUnitLabel,
  packOverlappingBars,
  placeStayOnTimeline,
  rangeToken,
  simulatedUnitLabel,
  TIMELINE_HOLDING_STATUSES,
  TIMELINE_LIMITS,
  timelineStatusColor,
  unmappedRoomTypeLabel,
  type TimelineBarKind,
  type TimelineDisplayState,
} from "@/lib/domain/reservations/timeline";
import {
  bookingDateKey,
  guestNameOf,
  recordedText,
  reservationReferenceOf,
  reservationStatusOf,
  sourceOf,
  type StoredBooking,
  type StoredReservationItem,
} from "@/lib/domain/reservations/compatibility";
import type { InventoryNightDocument, RoomUnitDocument } from "@/lib/domain/inventory/types";
import { calendarToday } from "@/lib/domain/calendar/dates";
import { getBookingSettings } from "@/lib/services/booking-settings";
import { listActiveLegacyBlocksForDates } from "@/lib/services/room-blocks";
import { getVillaConfiguration } from "@/lib/services/villa-inventory";
import { addUtcDays, parseStayDate } from "@/lib/services/stay-dates";
import { reservationTimelineQuerySchema } from "@/lib/validation/reservation-timeline";

type RoomDoc = { _id: ObjectId; name?: string };

type TimelineBar = {
  id: string;
  reservationId: string | null;
  kind: TimelineBarKind;
  status: string;
  displayState: TimelineDisplayState;
  color: string;
  guestName: string | null;
  reference: string | null;
  source: string | null;
  checkIn: string;
  checkOut: string;
  startIndex: number;
  span: number;
  lane: number;
  arrival: boolean;
  departure: boolean;
  assignmentLabel: string;
  simulated: boolean;
  bookingMode: string | null;
};

function utcDate(dateKey: string): Date {
  return parseStayDate(dateKey);
}

function bookingStay(booking: StoredBooking): { checkIn: string; checkOut: string } | null {
  const checkIn = bookingDateKey(booking.checkIn);
  const checkOut = bookingDateKey(booking.checkOut);
  if (!checkIn || !checkOut || checkOut <= checkIn) return null;
  return { checkIn, checkOut };
}

function matchesFilters(
  booking: StoredBooking,
  filters: { status?: string; source?: string; q?: string; roomTypeId?: string },
  roomTypeId: string | null
) {
  if (filters.status && reservationStatusOf(booking) !== filters.status) return false;
  if (filters.source && (sourceOf(booking) || "") !== filters.source) return false;
  if (filters.roomTypeId && roomTypeId !== filters.roomTypeId) return false;
  if (filters.q) {
    const haystack = `${guestNameOf(booking) || ""} ${reservationReferenceOf(booking)} ${recordedText(booking.guestEmail) || ""}`.toLowerCase();
    if (!haystack.includes(filters.q.toLowerCase())) return false;
  }
  return true;
}

function barFromStay(input: {
  id: string;
  reservationId: string | null;
  kind: TimelineBarKind;
  status: string;
  displayState: TimelineDisplayState;
  guestName: string | null;
  reference: string | null;
  source: string | null;
  checkIn: string;
  checkOut: string;
  dates: string[];
  assignmentLabel: string;
  simulated: boolean;
  bookingMode: string | null;
}): Omit<TimelineBar, "lane"> | null {
  const placement = placeStayOnTimeline({
    checkIn: input.checkIn,
    checkOut: input.checkOut,
    dates: input.dates,
  });
  if (!placement.visible && !placement.arrivalDate && !placement.departureDate) return null;
  return {
    id: input.id,
    reservationId: input.reservationId,
    kind: input.kind,
    status: input.status,
    displayState: input.displayState,
    color: timelineStatusColor(input.displayState),
    guestName: input.guestName,
    reference: input.reference,
    source: input.source,
    checkIn: input.checkIn,
    checkOut: input.checkOut,
    startIndex: Math.max(placement.startIndex, 0),
    span: Math.max(placement.span, placement.visible ? placement.span : 1),
    arrival: Boolean(placement.arrivalDate),
    departure: Boolean(placement.departureDate),
    assignmentLabel: input.assignmentLabel,
    simulated: input.simulated,
    bookingMode: input.bookingMode,
  };
}

export async function loadReservationTimeline(db: Db, rawQuery: Record<string, string | undefined>) {
  const query = reservationTimelineQuerySchema.parse(rawQuery);
  const settings = await getBookingSettings(db);
  const timezone = settings.propertyTimezone || "Asia/Colombo";
  const today = calendarToday(timezone);
  const view = query.view || TIMELINE_LIMITS.defaultView;
  const startDate = query.startDate || today;
  const days = daysForTimelineView(view);
  const dates = enumerateTimelineDates(startDate, days);
  const endDateExclusive = addUtcDays(startDate, days);
  const inventoryV2Enabled = isInventoryV2Enabled();

  const [rooms, units, villa, bookings, blocks, nights] = await Promise.all([
    db.collection<RoomDoc>(roomsCollectionName()).find({}).sort({ name: 1 }).toArray(),
    db.collection<RoomUnitDocument>(COLLECTION_NAMES.roomUnits).find({ operationalStatus: { $ne: "archived" } }).toArray(),
    getVillaConfiguration(db),
    db
      .collection<StoredBooking>(COLLECTION_NAMES.bookings)
      .find({
        status: { $in: TIMELINE_HOLDING_STATUSES },
        checkIn: { $lt: utcDate(endDateExclusive) },
        checkOut: { $gt: utcDate(startDate) },
      })
      .toArray(),
    listActiveLegacyBlocksForDates(db, dates),
    db
      .collection<InventoryNightDocument>(COLLECTION_NAMES.inventoryNights)
      .find({ dateKey: { $in: dates }, active: true })
      .toArray(),
  ]);

  const bookingIds = bookings.map((booking) => booking._id);
  const rangedItems = bookingIds.length
    ? await db
        .collection<StoredReservationItem>(COLLECTION_NAMES.reservationItems)
        .find({ bookingId: { $in: bookingIds }, status: { $ne: "cancelled" } })
        .toArray()
    : [];

  const bookingsById = new Map(bookings.map((booking) => [booking._id.toString(), booking]));
  const itemsByBooking = new Map<string, StoredReservationItem[]>();
  for (const item of rangedItems) {
    const bookingId = String(item.bookingId);
    itemsByBooking.set(bookingId, [...(itemsByBooking.get(bookingId) || []), item]);
  }

  const unitsByType = new Map<string, RoomUnitDocument[]>();
  for (const unit of units) {
    const roomTypeId = unit.roomTypeId.toString();
    unitsByType.set(roomTypeId, [...(unitsByType.get(roomTypeId) || []), unit]);
  }

  const filters = {
    status: query.status,
    source: query.source,
    q: query.q,
    roomTypeId: query.roomTypeId,
  };

  const legacyRows = rooms
    .filter((room) => !query.roomTypeId || room._id.toString() === query.roomTypeId)
    .map((room) => {
      const roomTypeId = room._id.toString();
      const roomName = room.name || "Room";
      const bars: Array<Omit<TimelineBar, "lane">> = [];

      if (!inventoryV2Enabled) {
        for (const booking of bookings) {
          const stay = bookingStay(booking);
          if (!stay) continue;
          const bookingRoomId = recordedText(booking.roomId);
          if (bookingRoomId !== roomTypeId) continue;
          if (!matchesFilters(booking, filters, roomTypeId)) continue;
          const bar = barFromStay({
            id: `legacy-${booking._id.toString()}`,
            reservationId: booking._id.toString(),
            kind: reservationStatusOf(booking) === "pending" ? "hold" : "reservation",
            status: reservationStatusOf(booking),
            displayState: displayStateForReservation(reservationStatusOf(booking)),
            guestName: guestNameOf(booking),
            reference: reservationReferenceOf(booking),
            source: sourceOf(booking),
            checkIn: stay.checkIn,
            checkOut: stay.checkOut,
            dates,
            assignmentLabel: assignmentLabel({ inventoryV2Enabled: false, assignedUnitIds: [] }),
            simulated: false,
            bookingMode: recordedText(booking.bookingMode) || "rooms",
          });
          if (bar) bars.push(bar);
        }

        for (const block of blocks) {
          if (String(block.roomId) !== roomTypeId) continue;
          if (block.bookingId && bookingsById.has(String(block.bookingId))) continue;
          const dateKey = String(block.dateKey);
          const bar = barFromStay({
            id: `legacy-block-${String(block._id || `${roomTypeId}-${dateKey}`)}`,
            reservationId: null,
            kind: "block",
            status: "blocked",
            displayState: "legacy_block",
            guestName: null,
            reference: recordedText(block.reason) || "Legacy block",
            source: null,
            checkIn: dateKey,
            checkOut: addUtcDays(dateKey, 1),
            dates,
            assignmentLabel: "Legacy room-type block · Physical unit not assigned",
            simulated: false,
            bookingMode: null,
          });
          if (bar) bars.push(bar);
        }
      }

      return {
        id: `legacy-${roomTypeId}`,
        kind: "legacy_room_type" as const,
        label: legacyRoomTypeLabel(roomName),
        roomTypeId,
        unitId: null,
        mappingState: (unitsByType.get(roomTypeId) || []).length ? "mapped" : "unmapped",
        simulated: false,
        liveAuthority: !inventoryV2Enabled,
        bars: packOverlappingBars(bars.filter((bar) => bar.span > 0)),
      };
    });

  const showUnitRows = units.length > 0 || rooms.some((room) => !(unitsByType.get(room._id.toString()) || []).length);
  const unitRows = showUnitRows
    ? [
        ...units
          .filter((unit) => !query.roomTypeId || unit.roomTypeId.toString() === query.roomTypeId)
          .map((unit) => {
            const room = rooms.find((row) => row._id.toString() === unit.roomTypeId.toString());
            const roomName = room?.name || "Room";
            const simulated = !inventoryV2Enabled;
            const unitNights = nights.filter((night) => night.unitId.toString() === unit._id.toString());
            const grouped = new Map<string, InventoryNightDocument[]>();
            for (const night of unitNights) {
              const key = night.reservationId
                ? `res-${night.reservationId.toString()}`
                : `block-${night.blockId?.toString() || night.allocationType}-${night.dateKey}`;
              grouped.set(key, [...(grouped.get(key) || []), night]);
            }

            const bars: Array<Omit<TimelineBar, "lane">> = [];
            for (const group of grouped.values()) {
              const first = group[0];
              const dateKeys = group.map((night) => night.dateKey).sort();
              const checkIn = dateKeys[0];
              const checkOut = addUtcDays(dateKeys[dateKeys.length - 1], 1);
              const reservation = first.reservationId ? bookingsById.get(first.reservationId.toString()) : null;
              if (reservation && !matchesFilters(reservation, filters, unit.roomTypeId.toString())) continue;
              if (!reservation && (filters.status || filters.source || filters.q)) continue;

              const displayState: TimelineDisplayState =
                first.allocationType === "maintenance"
                  ? "maintenance"
                  : first.allocationType === "owner_block"
                    ? "owner_block"
                    : first.allocationType === "pending_hold" || (reservation && reservationStatusOf(reservation) === "pending")
                      ? "pending_hold"
                      : reservation
                        ? displayStateForReservation(reservationStatusOf(reservation))
                        : "confirmed";

              const assigned = reservation
                ? (itemsByBooking.get(reservation._id.toString()) || []).flatMap((item) =>
                    (item.assignedUnitIds || []).map((unitId) => String(unitId))
                  )
                : [];

              const bar = barFromStay({
                id: `${simulated ? "sim" : "v2"}-${unit._id.toString()}-${first.reservationId?.toString() || first._id.toString()}`,
                reservationId: reservation?._id.toString() || null,
                kind:
                  first.allocationType === "maintenance" || first.allocationType === "owner_block"
                    ? "block"
                    : displayState === "pending_hold"
                      ? "hold"
                      : "reservation",
                status: reservation ? reservationStatusOf(reservation) : first.allocationType,
                displayState: simulated && displayState !== "maintenance" && displayState !== "owner_block" ? displayState : displayState,
                guestName: reservation ? guestNameOf(reservation) : null,
                reference: reservation
                  ? reservationReferenceOf(reservation)
                  : first.allocationType === "owner_block"
                    ? "Owner block"
                    : "Maintenance",
                source: reservation ? sourceOf(reservation) : null,
                checkIn: reservation ? bookingStay(reservation)?.checkIn || checkIn : checkIn,
                checkOut: reservation ? bookingStay(reservation)?.checkOut || checkOut : checkOut,
                dates,
                assignmentLabel: simulated
                  ? "Simulated V2 data · not live availability"
                  : assignmentLabel({
                      inventoryV2Enabled: true,
                      assignedUnitIds: assigned.length ? assigned : [unit.roomNumber],
                    }),
                simulated,
                bookingMode: reservation ? recordedText(reservation.bookingMode) : null,
              });
              if (bar) {
                bars.push({
                  ...bar,
                  displayState: simulated && (bar.displayState === "confirmed" || bar.displayState === "checked_in" || bar.displayState === "pending_hold")
                    ? bar.displayState
                    : bar.displayState,
                });
              }
            }

            return {
              id: `unit-${unit._id.toString()}`,
              kind: "physical_unit" as const,
              label: simulated ? simulatedUnitLabel(unit.roomNumber, roomName) : liveUnitLabel(unit.roomNumber, roomName),
              roomTypeId: unit.roomTypeId.toString(),
              unitId: unit._id.toString(),
              mappingState: "mapped" as const,
              simulated,
              liveAuthority: inventoryV2Enabled,
              bars: packOverlappingBars(bars.filter((bar) => bar.span > 0)),
            };
          }),
        ...rooms
          .filter((room) => !(unitsByType.get(room._id.toString()) || []).length)
          .filter((room) => !query.roomTypeId || room._id.toString() === query.roomTypeId)
          .map((room) => ({
            id: `unmapped-${room._id.toString()}`,
            kind: "unmapped_room_type" as const,
            label: unmappedRoomTypeLabel(room.name || "Room"),
            roomTypeId: room._id.toString(),
            unitId: null,
            mappingState: "unmapped" as const,
            simulated: !inventoryV2Enabled,
            liveAuthority: false,
            bars: [] as ReturnType<typeof packOverlappingBars>,
          })),
      ]
    : [];

  const villaBand =
    villa
      ? {
          id: `villa-${villa._id.toString()}`,
          kind: "villa_band" as const,
          label: `${villa.publicDisplayName || villa.name} · included units ${villa.includedUnitIds?.length || 0}${
            villa.includedUnitIds?.length ? "" : " · Unmapped villa"
          }${inventoryV2Enabled ? "" : " · Simulated V2 villa occupancy"}`,
          roomTypeId: null,
          unitId: null,
          mappingState: villa.mappingApproved && villa.includedUnitIds?.length ? "mapped" : "unmapped",
          simulated: !inventoryV2Enabled,
          liveAuthority: inventoryV2Enabled,
          includedUnitIds: (villa.includedUnitIds || []).map((unitId) => unitId.toString()),
          bars: packOverlappingBars(
            bookings
              .filter((booking) => recordedText(booking.bookingMode) === "entire_villa")
              .filter((booking) => matchesFilters(booking, filters, null))
              .map((booking) => {
                const stay = bookingStay(booking);
                if (!stay) return null;
                return barFromStay({
                  id: `villa-${booking._id.toString()}`,
                  reservationId: booking._id.toString(),
                  kind: reservationStatusOf(booking) === "pending" ? "hold" : "reservation",
                  status: reservationStatusOf(booking),
                  displayState: displayStateForReservation(reservationStatusOf(booking)),
                  guestName: guestNameOf(booking),
                  reference: reservationReferenceOf(booking),
                  source: sourceOf(booking),
                  checkIn: stay.checkIn,
                  checkOut: stay.checkOut,
                  dates,
                  assignmentLabel: inventoryV2Enabled
                    ? "Occupies included villa units"
                    : "Simulated villa occupancy · not live availability",
                  simulated: !inventoryV2Enabled,
                  bookingMode: "entire_villa",
                });
              })
              .filter((bar): bar is Omit<TimelineBar, "lane"> => Boolean(bar && bar.span > 0))
          ),
        }
      : null;

  const rows = [
    ...(!inventoryV2Enabled ? legacyRows : []),
    ...(inventoryV2Enabled ? unitRows : unitRows),
    ...(villaBand ? [villaBand] : []),
  ];

  const visibleRows = inventoryV2Enabled ? rows.filter((row) => row.kind !== "legacy_room_type") : rows;

  return {
    timezone,
    today,
    startDate,
    endDate: addUtcDays(endDateExclusive, -1),
    endDateExclusive,
    view,
    dates,
    inventoryV2Enabled,
    inventoryAuthority: inventoryV2Enabled ? "inventoryNights" : "roomBlocks",
    simulation: !inventoryV2Enabled && (units.length > 0 || nights.length > 0),
    notice: inventoryV2Enabled
      ? "Physical units are live Inventory V2 rows. Entire-villa stays occupy every included unit."
      : "Inventory V2 is disabled. Legacy reservations appear on room-type rows without a confirmed physical unit assignment. Any unit rows are simulated V2 data and are not live availability.",
    rangeToken: rangeToken({ startDate, view, ...filters }),
    filters: {
      roomTypeId: query.roomTypeId || "",
      status: query.status || "",
      source: query.source || "",
      q: query.q || "",
    },
    rooms: rooms.map((room) => ({ id: room._id.toString(), name: room.name || "Room" })),
    legend: [
      { state: "pending_hold", label: "Pending hold", color: timelineStatusColor("pending_hold") },
      { state: "confirmed", label: "Confirmed stay", color: timelineStatusColor("confirmed") },
      { state: "checked_in", label: "Checked in", color: timelineStatusColor("checked_in") },
      { state: "maintenance", label: "Maintenance block", color: timelineStatusColor("maintenance") },
      { state: "owner_block", label: "Owner block", color: timelineStatusColor("owner_block") },
      { state: "legacy_unassigned", label: "Legacy · unit not assigned", color: timelineStatusColor("legacy_unassigned") },
      { state: "unmapped", label: "Unmapped room type", color: timelineStatusColor("unmapped") },
      { state: "simulated", label: "Simulated V2 data", color: timelineStatusColor("simulated") },
    ],
    actions: {
      canOpenReservation: true,
      canCreateBooking: true,
      canMove: inventoryV2Enabled,
      canChangeDates: true,
      moveDisabledReason: inventoryV2Enabled
        ? null
        : "Drag-to-move and unit reassignment stay disabled while Inventory V2 is off. Date changes use the existing reservation modification flow.",
    },
    rows: visibleRows,
    villa: villa
      ? {
          id: villa._id.toString(),
          name: villa.publicDisplayName || villa.name,
          includedUnitIds: villa.includedUnitIds.map((unitId) => unitId.toString()),
          mappingApproved: villa.mappingApproved,
        }
      : null,
  };
}
