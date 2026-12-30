"use client";

import Image from "next/image";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { type FormEvent, useEffect, useEffectEvent, useRef, useState } from "react";
import { BedDouble, CalendarDays, CheckCircle2, Minus, Plus, Search, Users, MessageCircle } from "lucide-react";
import { getWhatsAppUrl } from "@/lib/whatsapp";
import {
  combinedSelectionCapacity,
  formatSelectionLabel,
  missingCapacityMessage,
  type MultiRoomSelectionItem,
  type RecommendedCombination,
} from "@/lib/domain/public-booking/multi-room";

type AvailableRoom = {
  id: string;
  name: string;
  slug: string;
  description: string;
  shortDescription: string;
  pricePerNight: number;
  total: number;
  currency: string;
  maxGuests: number;
  maxGuestsPerRoom?: number;
  availableUnitCount?: number;
  bedrooms: number;
  bathrooms: number;
  amenities: string[];
  images: string[];
};

type AvailabilityResponse = {
  rooms?: AvailableRoom[];
  nights?: number;
  error?: string;
  notices?: Array<{ code: string; message: string }>;
  unavailableProducts?: Array<{ product: string; reason: string }>;
  recommendedCombinations?: RecommendedCombination[];
  multiRoomOffered?: boolean;
  villaOffered?: boolean;
  villa?: { available?: boolean; unavailableReasons?: string[] };
};

type BookingConfigResponse = {
  publicBookingV2Enabled?: boolean;
  inventoryV2Enabled?: boolean;
  paymentMethods?: Array<"pay_at_hotel" | "bank_transfer">;
  multiRoomOffered?: boolean;
  villaOffered?: boolean;
  multiRoomUnavailableReason?: string | null;
  villaUnavailableReason?: string | null;
  occupancy?: {
    childAgeMax: number | null;
    infantAgeMax: number | null;
  };
};

type QuoteResponse = {
  quoteId?: string;
  version?: string;
  expiresAt?: string;
  nightly?: Array<{ dateKey: string; amount: number }>;
  subtotal?: number;
  total?: number;
  currency?: string;
  tax?: { state: string; amount: number | null };
  notices?: Array<{ code: string; message: string }>;
  ratePlans?: Array<{ id: string; publicName: string; publicDescription: string }>;
  error?: string;
  code?: string;
};

type BookingResponse = {
  bookingId?: string;
  status?: string;
  error?: string;
  code?: string;
};

type BookingFormState = {
  guestName: string;
  guestEmail: string;
  guestPhone: string;
  specialRequests: string;
  paymentMethod: "pay_at_hotel" | "bank_transfer";
};

const MIN_GUESTS = 1;
const MAX_GUESTS = 10;
const WHATSAPP_NUMBER = process.env.NEXT_PUBLIC_WHATSAPP_NUMBER || "94765670128";

const initialBookingForm: BookingFormState = {
  guestName: "",
  guestEmail: "",
  guestPhone: "",
  specialRequests: "",
  paymentMethod: "pay_at_hotel",
};

function formatMoney(amount: number, currency: string) {
  return new Intl.NumberFormat("en", {
    style: "currency",
    currency,
    maximumFractionDigits: 0,
  }).format(amount);
}

function toDateInputValue(date: Date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function addDays(value: string, days: number) {
  const date = value ? new Date(`${value}T00:00:00`) : new Date();
  date.setDate(date.getDate() + days);
  return toDateInputValue(date);
}

function createRoomHref(room: AvailableRoom, checkIn: string, checkOut: string, guests: number) {
  const params = new URLSearchParams();

  if (checkIn) params.set("checkIn", checkIn);
  if (checkOut) params.set("checkOut", checkOut);
  params.set("guests", String(guests));
  params.set("room", room.slug);

  return `/rooms/${room.slug}?${params.toString()}`;
}

function createBookingWhatsAppMessage(
  room: AvailableRoom,
  checkIn: string,
  checkOut: string,
  guests: number,
  bookingForm: BookingFormState,
  selectionLabel?: string
) {
  return `Hi, I just submitted a booking request.\n\n*Room:* ${selectionLabel || room.name}\n*Dates:* ${checkIn} to ${checkOut}\n*Guests:* ${guests}\n\n*Name:* ${bookingForm.guestName}\n*Email:* ${bookingForm.guestEmail}\n*Phone:* ${bookingForm.guestPhone}\n*Payment Method:* ${bookingForm.paymentMethod === "bank_transfer" ? "Bank Transfer" : "Pay at Hotel"}${bookingForm.specialRequests ? `\n*Special Requests:* ${bookingForm.specialRequests}` : ""}`;
}

type BookingSuccessPanelProps = {
  room: AvailableRoom;
  checkIn: string;
  checkOut: string;
  guests: number;
  submittedForm: BookingFormState;
  onNewRequest: () => void;
  selectionLabel?: string;
};

function BookingSuccessPanel({
  room,
  checkIn,
  checkOut,
  guests,
  submittedForm,
  onNewRequest,
  selectionLabel,
}: BookingSuccessPanelProps) {
  const whatsappUrl = getWhatsAppUrl(
    WHATSAPP_NUMBER,
    createBookingWhatsAppMessage(room, checkIn, checkOut, guests, submittedForm, selectionLabel)
  );

  return (
    <div className="ms-booking-success" role="status" aria-live="polite">
      <div className="ms-booking-success-icon">
        <CheckCircle2 size={28} />
      </div>
      <div className="ms-booking-success-copy">
        <h3>Booking request sent</h3>
        <p>Thank you, {submittedForm.guestName}. We received your request and will contact you shortly to confirm your stay.</p>
      </div>
      <dl className="ms-booking-success-summary">
        <div>
          <dt>Room</dt>
          <dd>{selectionLabel || room.name}</dd>
        </div>
        <div>
          <dt>Dates</dt>
          <dd>{checkIn} to {checkOut}</dd>
        </div>
        <div>
          <dt>Guests</dt>
          <dd>{guests}</dd>
        </div>
        <div>
          <dt>Payment</dt>
          <dd>{submittedForm.paymentMethod === "bank_transfer" ? "Bank transfer" : "Pay at hotel"}</dd>
        </div>
      </dl>
      <div className="ms-booking-success-actions">
        <a className="ms-booking-success-whatsapp" href={whatsappUrl} target="_blank" rel="noopener noreferrer">
          <MessageCircle size={18} /> Open WhatsApp to confirm
        </a>
        <button type="button" className="ms-booking-success-reset" onClick={onNewRequest}>
          Send another request
        </button>
      </div>
    </div>
  );
}

type BookingSearchProps = {
  className?: string;
  eyebrow?: string;
  title?: string;
  variant?: "default" | "hero";
};

function OccupancyStepper({
  label,
  value,
  min,
  max,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  onChange: (next: number) => void;
}) {
  return (
    <div className="ms-guest-field" role="group" aria-label={label}>
      <span className="ms-field-label">{label}</span>
      <div className="ms-guest-control">
        <button type="button" onClick={() => onChange(Math.max(min, value - 1))} disabled={value <= min} aria-label={`Decrease ${label.toLowerCase()}`}>
          <Minus size={14} />
        </button>
        <strong>{value}</strong>
        <button type="button" onClick={() => onChange(Math.min(max, value + 1))} disabled={value >= max} aria-label={`Increase ${label.toLowerCase()}`}>
          <Plus size={14} />
        </button>
      </div>
    </div>
  );
}

function roomCapacity(room: AvailableRoom) {
  return room.maxGuestsPerRoom || room.maxGuests || 1;
}

function roomUnitCount(room: AvailableRoom) {
  return Math.max(0, room.availableUnitCount ?? 1);
}

function selectionItemsFromQuantities(quantities: Record<string, number>): MultiRoomSelectionItem[] {
  return Object.entries(quantities)
    .filter(([, quantity]) => quantity > 0)
    .map(([roomTypeId, quantity]) => ({ roomTypeId, quantity }));
}

function QuantitySelector({
  value,
  max,
  onChange,
  label,
}: {
  value: number;
  max: number;
  onChange: (next: number) => void;
  label: string;
}) {
  return (
    <div className="ms-qty" role="group" aria-label={label}>
      <button type="button" onClick={() => onChange(Math.max(0, value - 1))} disabled={value <= 0} aria-label={`Decrease ${label}`}>
        <Minus size={14} />
      </button>
      <strong>{value}</strong>
      <button type="button" onClick={() => onChange(Math.min(max, value + 1))} disabled={value >= max} aria-label={`Increase ${label}`}>
        <Plus size={14} />
      </button>
    </div>
  );
}

function SelectionSummary({
  label,
  capacity,
  guests,
  nightly,
  total,
  currency,
  capacityMessage,
}: {
  label: string;
  capacity: number;
  guests: number;
  nightly: number;
  total: number;
  currency: string;
  capacityMessage: string | null;
}) {
  return (
    <div className="ms-selection-summary" aria-live="polite">
      <p><strong>{label || "No rooms selected"}</strong></p>
      <p>Capacity: {capacity} / Guests: {guests}</p>
      <p>{formatMoney(nightly, currency)} / night · {formatMoney(total, currency)} total</p>
      {capacityMessage && <p className="ms-note is-error">{capacityMessage}</p>}
    </div>
  );
}

function QuoteBreakdown({ quote }: { quote: QuoteResponse | null }) {
  if (!quote?.quoteId) return null;
  return (
    <div className="ms-quote" aria-live="polite">
      <p className="ms-quote-title">Price breakdown</p>
      <ul>
        {(quote.nightly || []).map((night) => (
          <li key={night.dateKey}>
            <span>{night.dateKey}</span>
            <span>{formatMoney(night.amount, quote.currency || "USD")}</span>
          </li>
        ))}
      </ul>
      <p>
        Tax: {quote.tax?.state === "unconfigured" ? "not recorded" : formatMoney(quote.tax?.amount || 0, quote.currency || "USD")}
      </p>
      <p>
        <strong>Total {formatMoney(quote.total || 0, quote.currency || "USD")}</strong>
      </p>
      <p className="ms-note">This quote expires at {quote.expiresAt}. The stay stays pending until the property confirms it. Payment is not collected here.</p>
      {(quote.notices || []).map((notice) => (
        <p key={notice.code} className="ms-note">{notice.message}</p>
      ))}
      {(quote.ratePlans || []).length > 0 && (
        <ul>
          {quote.ratePlans!.map((plan) => (
            <li key={plan.id}>{plan.publicName}</li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function BookingSearch({
  className = "",
  eyebrow = "Availability first",
  title = "Find your riverside room",
  variant = "default",
}: BookingSearchProps) {
  const searchParams = useSearchParams();
  const hasHydratedFromUrl = useRef(false);
  const [checkIn, setCheckIn] = useState("");
  const [checkOut, setCheckOut] = useState("");
  const [guests, setGuests] = useState(2);
  const [isSearching, setIsSearching] = useState(false);
  const [isBooking, setIsBooking] = useState(false);
  const [statusMessage, setStatusMessage] = useState("");
  const [errorMessage, setErrorMessage] = useState("");
  const [availableRooms, setAvailableRooms] = useState<AvailableRoom[]>([]);
  const [selectedRoomId, setSelectedRoomId] = useState("");
  const [quantities, setQuantities] = useState<Record<string, number>>({});
  const [recommendedCombinations, setRecommendedCombinations] = useState<RecommendedCombination[]>([]);
  const [bookingForm, setBookingForm] = useState<BookingFormState>(initialBookingForm);
  const [submittedBookingForm, setSubmittedBookingForm] = useState<BookingFormState | null>(null);
  const [bookingError, setBookingError] = useState("");
  const [bookingStatus, setBookingStatus] = useState("");
  const [isRequestFormOpen, setIsRequestFormOpen] = useState(false);
  const [isReady, setIsReady] = useState(false);
  const [publicBookingV2Enabled, setPublicBookingV2Enabled] = useState(false);
  const [inventoryV2Enabled, setInventoryV2Enabled] = useState(false);
  const [multiRoomOffered, setMultiRoomOffered] = useState(false);
  const [villaOffered, setVillaOffered] = useState(false);
  const [villaAvailable, setVillaAvailable] = useState(false);
  const [adults, setAdults] = useState(2);
  const [children, setChildren] = useState(0);
  const [bookingMode, setBookingMode] = useState<"rooms" | "entire_villa">("rooms");
  const [roomQuantity, setRoomQuantity] = useState(1);
  const [quote, setQuote] = useState<QuoteResponse | null>(null);
  const [occupancyNotices, setOccupancyNotices] = useState<string[]>([]);
  const [unavailableProducts, setUnavailableProducts] = useState<string[]>([]);
  const [paymentMethods, setPaymentMethods] = useState<Array<"pay_at_hotel" | "bank_transfer">>([
    "pay_at_hotel",
    "bank_transfer",
  ]);
  const submitLock = useRef(false);
  const idempotencyKey = useRef("");

  useEffect(() => {
    const timer = setTimeout(() => setIsReady(true), 1200);
    return () => clearTimeout(timer);
  }, []);

  useEffect(() => {
    let cancelled = false;
    void fetch("/api/booking/config")
      .then((response) => response.json())
      .then((data: BookingConfigResponse) => {
        if (cancelled) return;
        setPublicBookingV2Enabled(Boolean(data.publicBookingV2Enabled));
        setInventoryV2Enabled(Boolean(data.inventoryV2Enabled));
        setMultiRoomOffered(Boolean(data.multiRoomOffered));
        setVillaOffered(Boolean(data.villaOffered));
        if (data.paymentMethods?.length) setPaymentMethods(data.paymentMethods);
        const reasons = [data.multiRoomUnavailableReason, data.villaUnavailableReason].filter(Boolean) as string[];
        setUnavailableProducts(reasons);
      })
      .catch(() => {
        if (!cancelled) setPublicBookingV2Enabled(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const selectedItems = selectionItemsFromQuantities(quantities);
  const selectedCapacity = combinedSelectionCapacity(
    selectedItems,
    availableRooms.map((room) => ({ id: room.id, maxGuests: roomCapacity(room) }))
  );
  const requestedGuests = publicBookingV2Enabled ? adults + children : guests;
  const selectionLabel = formatSelectionLabel(selectedItems, availableRooms);
  const capacityMessage = missingCapacityMessage(selectedCapacity, requestedGuests);
  const selectionReady = selectedItems.length > 0 && !capacityMessage;
  const selectedRoom =
    availableRooms.find((room) => room.id === selectedItems[0]?.roomTypeId) ||
    availableRooms.find((room) => room.id === selectedRoomId) ||
    null;
  const quotesEnabled = publicBookingV2Enabled || inventoryV2Enabled;
  const selectedNightly = availableRooms.reduce((sum, room) => sum + room.pricePerNight * (quantities[room.id] || 0), 0);
  const selectedStayTotal = availableRooms.reduce((sum, room) => sum + room.total * (quantities[room.id] || 0), 0);
  const today = toDateInputValue(new Date());
  const checkoutMin = checkIn ? addDays(checkIn, 1) : addDays(today, 1);

  const clearBookingState = () => {
    setAvailableRooms([]);
    setSelectedRoomId("");
    setQuantities({});
    setRecommendedCombinations([]);
    setVillaAvailable(false);
    setBookingError("");
    setBookingStatus("");
    setSubmittedBookingForm(null);
    setIsRequestFormOpen(false);
    setQuote(null);
  };

  const resetBookingRequest = () => {
    setBookingError("");
    setBookingStatus("");
    setSubmittedBookingForm(null);
    setBookingForm(initialBookingForm);
    setIsRequestFormOpen(true);
  };

  const isBookingComplete = Boolean(bookingStatus && !bookingError && submittedBookingForm && selectedRoom);

  const requestQuote = async (
    items: MultiRoomSelectionItem[],
    mode: "rooms" | "entire_villa" = bookingMode,
    roomsList: AvailableRoom[] = availableRooms
  ) => {
    if (!quotesEnabled || !checkIn || !checkOut) return;
    if (mode !== "entire_villa" && items.length === 0) {
      setQuote(null);
      return;
    }
    const guestsNeeded = publicBookingV2Enabled ? adults + children : guests;
    const capacity = combinedSelectionCapacity(
      items,
      roomsList.map((room) => ({ id: room.id, maxGuests: roomCapacity(room) }))
    );
    if (mode !== "entire_villa" && capacity < guestsNeeded) {
      setQuote(null);
      setBookingError("");
      return;
    }
    try {
      const response = await fetch("/api/quotes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          checkIn,
          checkOut,
          adults: publicBookingV2Enabled ? adults : guests,
          children: publicBookingV2Enabled ? children : 0,
          guests: publicBookingV2Enabled ? adults + children : guests,
          roomId: items[0]?.roomTypeId,
          bookingMode: mode,
          quantity: items.reduce((sum, item) => sum + item.quantity, 0) || 1,
          items: mode === "entire_villa" ? undefined : items,
        }),
      });
      const data = (await response.json()) as QuoteResponse;
      if (!response.ok) {
        setQuote(null);
        setBookingError(data.error || "Unable to quote this room.");
        return;
      }
      setQuote(data);
      setBookingError("");
    } catch (error) {
      setQuote(null);
      setBookingError(error instanceof Error ? error.message : "Unable to quote this room.");
    }
  };

  const updateQuantity = (roomId: string, next: number) => {
    const max = roomUnitCount(availableRooms.find((room) => room.id === roomId) || { availableUnitCount: 0 } as AvailableRoom);
    const quantity = Math.max(0, Math.min(max, next));
    const updated = { ...quantities, [roomId]: quantity };
    if (quantity <= 0) delete updated[roomId];
    setQuantities(updated);
    setSelectedRoomId(Object.keys(updated)[0] || "");
    setBookingError("");
    setBookingStatus("");
    setSubmittedBookingForm(null);
    setIsRequestFormOpen(false);
    void requestQuote(selectionItemsFromQuantities(updated));
  };

  const applyCombination = (combo: RecommendedCombination) => {
    const next: Record<string, number> = {};
    for (const item of combo.items) next[item.roomTypeId] = item.quantity;
    setQuantities(next);
    setSelectedRoomId(combo.items[0]?.roomTypeId || "");
    setBookingError("");
    setIsRequestFormOpen(false);
    void requestQuote(combo.items);
  };

  const runAvailabilitySearch = async ({
    nextCheckIn,
    nextCheckOut,
    nextGuests,
    preferredRoomSlug,
  }: {
    nextCheckIn: string;
    nextCheckOut: string;
    nextGuests: number;
    preferredRoomSlug?: string | null;
  }) => {
    setErrorMessage("");
    setStatusMessage("");
    clearBookingState();

    if (!nextCheckIn || !nextCheckOut) {
      setErrorMessage("Choose your arrival and departure dates to search availability.");
      return;
    }

    if (nextCheckOut <= nextCheckIn) {
      setErrorMessage("Departure must be after arrival.");
      return;
    }

    const params = new URLSearchParams({
      checkIn: nextCheckIn,
      checkOut: nextCheckOut,
      guests: String(publicBookingV2Enabled ? adults + children : nextGuests),
    });
    if (publicBookingV2Enabled) {
      params.set("adults", String(adults));
      params.set("children", String(children));
      params.set("rooms", String(roomQuantity));
      params.set("mode", bookingMode === "entire_villa" ? "villa" : "rooms");
    }

    setIsSearching(true);

    try {
      const response = await fetch(`/api/availability?${params.toString()}`);
      const data = (await response.json()) as AvailabilityResponse;

      if (!response.ok) {
        throw new Error(data.error || "Availability search failed.");
      }

      const roomCount = data.rooms?.length ?? 0;
      const nights = data.nights ?? 0;
      const rooms = data.rooms || [];
      const preferredRoom = preferredRoomSlug ? rooms.find((room) => room.slug === preferredRoomSlug) : null;

      setAvailableRooms(rooms);
      const stayGuests = publicBookingV2Enabled ? adults + children : nextGuests;
      const nextQuantities: Record<string, number> = {};
      const preferredCombo = (data.recommendedCombinations || []).find((combo) => combo.capacity >= stayGuests);
      if (preferredRoom && roomUnitCount(preferredRoom) > 0) {
        nextQuantities[preferredRoom.id] = stayGuests > roomCapacity(preferredRoom) && multiRoomOffered ? Math.min(roomUnitCount(preferredRoom), Math.ceil(stayGuests / roomCapacity(preferredRoom))) : 1;
      } else if (stayGuests > 2 && preferredCombo) {
        for (const item of preferredCombo.items) nextQuantities[item.roomTypeId] = item.quantity;
      } else if (rooms[0] && roomCapacity(rooms[0]) >= stayGuests) {
        nextQuantities[rooms[0].id] = 1;
      }
      const nextSelected = preferredRoom?.id || Object.keys(nextQuantities)[0] || rooms[0]?.id || "";
      setSelectedRoomId(nextSelected);
      setQuantities(nextQuantities);
      setRecommendedCombinations(data.recommendedCombinations || []);
      setVillaAvailable(Boolean(data.villa?.available));
      if (data.multiRoomOffered != null) setMultiRoomOffered(Boolean(data.multiRoomOffered));
      if (data.villaOffered != null) setVillaOffered(Boolean(data.villaOffered));
      const nextItems = selectionItemsFromQuantities(nextQuantities);
      if (nextItems.length) void requestQuote(nextItems, bookingMode, rooms);
      setIsRequestFormOpen(false);
      setOccupancyNotices((data.notices || []).map((notice) => notice.message));
      if (data.unavailableProducts?.length) {
        setUnavailableProducts(data.unavailableProducts.map((item) => item.reason));
      }
      setStatusMessage(
        roomCount > 0
          ? `${roomCount} room${roomCount === 1 ? "" : "s"} available for ${nights} night${nights === 1 ? "" : "s"}.`
          : data.unavailableProducts?.[0]?.reason || "No rooms are currently available for those dates. Try adjusting your stay."
      );
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "Availability search failed.");
    } finally {
      setIsSearching(false);
    }
  };

  const restoreSearchFromUrl = useEffectEvent(
    async (nextCheckIn: string, nextCheckOut: string, nextGuests: number, preferredRoomSlug?: string | null) => {
      await runAvailabilitySearch({
        nextCheckIn,
        nextCheckOut,
        nextGuests,
        preferredRoomSlug,
      });
    }
  );

  const adjustGuests = (direction: 1 | -1) => {
    setGuests((current) => Math.min(MAX_GUESTS, Math.max(MIN_GUESTS, current + direction)));
    clearBookingState();
  };

  const updateBookingForm = (field: keyof BookingFormState, value: string) => {
    setBookingForm((current) => ({ ...current, [field]: value }));
  };

  const updateCheckIn = (value: string) => {
    setCheckIn(value);
    clearBookingState();
    if (value && checkOut && checkOut <= value) {
      setCheckOut("");
    }
  };

  const updateCheckOut = (value: string) => {
    setCheckOut(value);
    clearBookingState();
  };

  const resetSearch = () => {
    setCheckIn("");
    setCheckOut("");
    setGuests(2);
    setStatusMessage("");
    setErrorMessage("");
    setBookingForm(initialBookingForm);
    clearBookingState();
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    await runAvailabilitySearch({
      nextCheckIn: checkIn,
      nextCheckOut: checkOut,
      nextGuests: publicBookingV2Enabled ? adults + children : guests,
      preferredRoomSlug: searchParams.get("room"),
    });
  };

  useEffect(() => {
    if (hasHydratedFromUrl.current) return;
    hasHydratedFromUrl.current = true;

    const nextCheckIn = searchParams.get("checkIn") || "";
    const nextCheckOut = searchParams.get("checkOut") || "";
    const nextGuestsValue = Number(searchParams.get("guests") || "2");
    const nextGuests = Number.isInteger(nextGuestsValue)
      ? Math.min(MAX_GUESTS, Math.max(MIN_GUESTS, nextGuestsValue))
      : 2;
    const preferredRoomSlug = searchParams.get("room");

    queueMicrotask(() => {
      if (nextCheckIn) setCheckIn(nextCheckIn);
      if (nextCheckOut) setCheckOut(nextCheckOut);
      setGuests(nextGuests);

      if (nextCheckIn && nextCheckOut) {
        void restoreSearchFromUrl(nextCheckIn, nextCheckOut, nextGuests, preferredRoomSlug);
      }
    });
  }, [searchParams]);

  const handleBookingSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setBookingError("");
    setBookingStatus("");
    setSubmittedBookingForm(null);

    if (!selectedRoom || selectedItems.length === 0) {
      setBookingError("Select a room before sending your booking request.");
      return;
    }
    if (capacityMessage) {
      setBookingError(capacityMessage);
      return;
    }

    if (!bookingForm.guestName.trim() || !bookingForm.guestEmail.trim() || !bookingForm.guestPhone.trim()) {
      setBookingError("Add your name, email, and phone number to request this room.");
      return;
    }

    if (submitLock.current) return;
    submitLock.current = true;
    setIsBooking(true);

    try {
      if (quotesEnabled && !quote?.quoteId) {
        throw new Error("Request a current quote before sending this booking request.");
      }
      if (!idempotencyKey.current) {
        idempotencyKey.current = crypto.randomUUID();
      }
      const useUpgradedBooking = quotesEnabled || selectedItems.length > 1 || (selectedItems[0]?.quantity || 0) > 1;
      const response = await fetch("/api/bookings", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(useUpgradedBooking ? { "Idempotency-Key": idempotencyKey.current } : {}),
        },
        body: JSON.stringify(
          useUpgradedBooking
            ? {
                roomId: selectedRoom.id,
                quoteId: quote?.quoteId,
                bookingMode,
                items: bookingMode === "entire_villa" ? undefined : selectedItems,
                guestName: bookingForm.guestName,
                guestEmail: bookingForm.guestEmail,
                guestPhone: bookingForm.guestPhone,
                checkIn,
                checkOut,
                guests: requestedGuests,
                adults: publicBookingV2Enabled ? adults : requestedGuests,
                children: publicBookingV2Enabled ? children : 0,
                specialRequests: bookingForm.specialRequests,
                paymentMethod: bookingForm.paymentMethod,
              }
            : {
                roomId: selectedRoom.id,
                guestName: bookingForm.guestName,
                guestEmail: bookingForm.guestEmail,
                guestPhone: bookingForm.guestPhone,
                checkIn,
                checkOut,
                guests,
                specialRequests: bookingForm.specialRequests,
                paymentMethod: bookingForm.paymentMethod,
              }
        ),
      });
      const data = (await response.json()) as BookingResponse;

      if (!response.ok) {
        if (data.code === "PRICE_CHANGED" || data.code === "QUOTE_EXPIRED") {
          setQuote(null);
          throw new Error(data.error || "The quote changed. Review the updated price before submitting.");
        }
        if (response.status === 409) {
          throw new Error(data.error || "This room is no longer available for the selected dates.");
        }
        throw new Error(data.error || "Booking request failed.");
      }

      setSubmittedBookingForm({ ...bookingForm });
      setBookingStatus("Booking request sent. The stay stays pending until the property confirms it.");
      setBookingForm(initialBookingForm);
      setIsRequestFormOpen(false);
      idempotencyKey.current = "";
    } catch (error) {
      setBookingError(error instanceof Error ? error.message : "Booking request failed.");
    } finally {
      submitLock.current = false;
      setIsBooking(false);
    }
  };

  if (variant === "hero") {
    return (
      <div className={`ms-hero ${className}`.trim()} data-ready={isReady}>
        {!isReady && (
          <div className="ms-hero-skeleton" aria-hidden="true">
            <div className="ms-hero-skeleton-row">
              <div className="ms-hero-skeleton-block" />
              <div className="ms-hero-skeleton-block" />
              <div className="ms-hero-skeleton-block is-narrow" />
            </div>
            <div className="ms-hero-skeleton-btn" />
          </div>
        )}

        <form className="ms-hero-card" onSubmit={handleSubmit}>
          <div className="ms-hero-fields">
            <label className="ms-hero-field">
              <span className="ms-hero-field-label">Arrival</span>
              <span className="ms-hero-field-control">
                <CalendarDays size={16} />
                <input
                  type="date"
                  value={checkIn}
                  min={today}
                  onChange={(e) => updateCheckIn(e.target.value)}
                  aria-label="Check-in date"
                  required
                />
              </span>
            </label>

            <label className="ms-hero-field">
              <span className="ms-hero-field-label">Departure</span>
              <span className="ms-hero-field-control">
                <CalendarDays size={16} />
                <input
                  type="date"
                  value={checkOut}
                  min={checkoutMin}
                  onChange={(e) => updateCheckOut(e.target.value)}
                  aria-label="Check-out date"
                  required
                />
              </span>
            </label>

            {publicBookingV2Enabled ? (
              <>
                <div className="ms-hero-field ms-hero-guest-field">
                  <span className="ms-hero-field-label">Adults</span>
                  <div className="ms-hero-field-control">
                    <Users size={16} />
                    <button type="button" onClick={() => { setAdults((current) => Math.max(1, current - 1)); clearBookingState(); }} disabled={adults <= 1} aria-label="Decrease adults">
                      <Minus size={13} />
                    </button>
                    <span className="ms-hero-guest-count">{adults}</span>
                    <button type="button" onClick={() => { setAdults((current) => Math.min(MAX_GUESTS, current + 1)); clearBookingState(); }} disabled={adults >= MAX_GUESTS} aria-label="Increase adults">
                      <Plus size={13} />
                    </button>
                  </div>
                </div>
                <div className="ms-hero-field ms-hero-guest-field">
                  <span className="ms-hero-field-label">Children</span>
                  <div className="ms-hero-field-control">
                    <button type="button" onClick={() => { setChildren((current) => Math.max(0, current - 1)); clearBookingState(); }} disabled={children <= 0} aria-label="Decrease children">
                      <Minus size={13} />
                    </button>
                    <span className="ms-hero-guest-count">{children}</span>
                    <button type="button" onClick={() => { setChildren((current) => Math.min(MAX_GUESTS, current + 1)); clearBookingState(); }} disabled={children >= MAX_GUESTS} aria-label="Increase children">
                      <Plus size={13} />
                    </button>
                  </div>
                </div>
              </>
            ) : (
              <div className="ms-hero-field ms-hero-guest-field">
                <span className="ms-hero-field-label">Guests</span>
                <div className="ms-hero-field-control">
                  <Users size={16} />
                  <button type="button" onClick={() => adjustGuests(-1)} disabled={guests <= MIN_GUESTS} aria-label="Decrease guests">
                    <Minus size={13} />
                  </button>
                  <span className="ms-hero-guest-count">{guests}</span>
                  <button type="button" onClick={() => adjustGuests(1)} disabled={guests >= MAX_GUESTS} aria-label="Increase guests">
                    <Plus size={13} />
                  </button>
                </div>
              </div>
            )}
          </div>
          {publicBookingV2Enabled && (
            <div className="ms-product-prep">
              <label>
                <input type="radio" name="hero-booking-mode" checked={bookingMode === "rooms"} onChange={() => { setBookingMode("rooms"); setRoomQuantity(1); clearBookingState(); }} />
                Individual rooms
              </label>
              <label>
                <input type="radio" name="hero-booking-mode" checked={multiRoomOffered} disabled={!multiRoomOffered} readOnly />
                Multiple rooms
              </label>
              <label>
                <input
                  type="radio"
                  name="hero-booking-mode"
                  checked={bookingMode === "entire_villa"}
                  disabled={!villaOffered}
                  onChange={() => { setBookingMode("entire_villa"); clearBookingState(); }}
                />
                Entire villa
              </label>
              {unavailableProducts.map((reason) => (
                <p key={reason} className="ms-note">{reason}</p>
              ))}
            </div>
          )}

          <button className="ms-hero-submit" type="submit" disabled={isSearching}>
            <span>{isSearching ? "Checking..." : "Check availability"}</span>
            <Search size={16} />
          </button>
        </form>

        {(errorMessage || (statusMessage && availableRooms.length === 0)) && (
          <p className={`ms-note ${errorMessage ? "is-error" : ""}`}>
            {errorMessage || statusMessage}
          </p>
        )}
        {occupancyNotices.map((notice) => (
          <p key={notice} className="ms-note">{notice}</p>
        ))}

        {(checkIn || checkOut || statusMessage || errorMessage || availableRooms.length > 0) && (
          <button className="ms-reset-btn" type="button" onClick={resetSearch}>
            Reset search
          </button>
        )}

        {availableRooms.length > 0 && (
          <div className="ms-hero-results">
            {!isRequestFormOpen && (
              <>
                <div className="ms-hero-results-header">
                  <span className="ms-hero-results-label">Choose your rooms</span>
                  <span className="ms-hero-results-meta">{checkIn} → {checkOut} · {requestedGuests} guest{requestedGuests === 1 ? "" : "s"}</span>
                </div>
                {requestedGuests >= 3 && multiRoomOffered && (
                  <p className="ms-note">Groups of 3+ can select multiple rooms below (e.g., 2 rooms for 4 guests).</p>
                )}
                {recommendedCombinations.length > 0 && (
                  <div className="ms-combo-list">
                    {recommendedCombinations.map((combo) => (
                      <button key={combo.id} type="button" className="ms-combo" onClick={() => applyCombination(combo)}>
                        {combo.label} · sleeps {combo.capacity}
                      </button>
                    ))}
                  </div>
                )}
                {villaOffered && villaAvailable && (
                  <button
                    type="button"
                    className={`ms-room-option ${bookingMode === "entire_villa" ? "is-selected" : ""}`}
                    onClick={() => {
                      setBookingMode("entire_villa");
                      setQuantities({});
                      void requestQuote([], "entire_villa");
                    }}
                  >
                    <span className="ms-room-info">
                      <strong>Entire Villa</strong>
                      <span>All included rooms for this stay</span>
                    </span>
                  </button>
                )}

                <div className="ms-room-list">
                  {availableRooms.map((room) => (
                    <div
                      key={room.id}
                      className={`ms-room-option ${(quantities[room.id] || 0) > 0 ? "is-selected" : ""}`}
                    >
                      <span className="ms-room-thumb">
                        {room.images[0] ? (
                          <Image src={room.images[0]} alt="" width={56} height={56} unoptimized />
                        ) : (
                          <BedDouble size={20} />
                        )}
                      </span>
                      <span className="ms-room-info">
                        <strong>{room.name}</strong>
                        <span>{roomCapacity(room)} guests per room · {roomUnitCount(room)} available · {formatMoney(room.pricePerNight, room.currency)} / night</span>
                      </span>
                      <QuantitySelector
                        value={quantities[room.id] || 0}
                        max={multiRoomOffered ? roomUnitCount(room) : Math.min(1, roomUnitCount(room))}
                        onChange={(next) => updateQuantity(room.id, next)}
                        label={`${room.name} quantity`}
                      />
                    </div>
                  ))}
                </div>
                <SelectionSummary
                  label={selectionLabel}
                  capacity={selectedCapacity}
                  guests={requestedGuests}
                  nightly={quote?.nightly?.[0]?.amount ?? selectedNightly}
                  total={quote?.total ?? selectedStayTotal}
                  currency={quote?.currency || availableRooms[0]?.currency || "USD"}
                  capacityMessage={capacityMessage}
                />
              </>
            )}

            {selectedRoom && (
              <div className="ms-request">
                {isBookingComplete && submittedBookingForm ? (
                  <BookingSuccessPanel
                    room={selectedRoom}
                    checkIn={checkIn}
                    checkOut={checkOut}
                    guests={requestedGuests}
                    submittedForm={submittedBookingForm}
                    onNewRequest={resetBookingRequest}
                    selectionLabel={selectionLabel}
                  />
                ) : (
                  <>
                    <div className="ms-request-summary">
                      <div>
                        <strong>{selectionLabel || selectedRoom.name}</strong>
                        <span>{formatMoney(quote?.nightly?.[0]?.amount ?? selectedNightly, selectedRoom.currency)} / night</span>
                      </div>
                      <div className="ms-request-actions">
                        <Link className="ms-room-link" href={createRoomHref(selectedRoom, checkIn, checkOut, requestedGuests)}>
                          View room details
                        </Link>
                        <button
                          type="button"
                          className="ms-request-toggle"
                          onClick={() => setIsRequestFormOpen((current) => !current)}
                          aria-expanded={isRequestFormOpen}
                          disabled={!selectionReady && bookingMode !== "entire_villa"}
                        >
                          {isRequestFormOpen ? "Hide form" : "Request room"}
                        </button>
                      </div>
                    </div>

                    {bookingError && (
                      <p className="ms-note is-error" style={{ marginTop: "1rem" }}>
                        {bookingError}
                      </p>
                    )}

                    {quotesEnabled && <QuoteBreakdown quote={quote} />}

                    {isRequestFormOpen && (
                      <form className="ms-request-form" onSubmit={handleBookingSubmit}>
                        <div className="ms-request-grid">
                          <input
                            value={bookingForm.guestName}
                            onChange={(e) => updateBookingForm("guestName", e.target.value)}
                            placeholder="Full name"
                            autoComplete="name"
                            required
                          />
                          <input
                            type="email"
                            value={bookingForm.guestEmail}
                            onChange={(e) => updateBookingForm("guestEmail", e.target.value)}
                            placeholder="Email address"
                            autoComplete="email"
                            required
                          />
                          <input
                            value={bookingForm.guestPhone}
                            onChange={(e) => updateBookingForm("guestPhone", e.target.value)}
                            placeholder="Phone / WhatsApp"
                            autoComplete="tel"
                            required
                          />
                          <select
                            value={bookingForm.paymentMethod}
                            onChange={(e) => updateBookingForm("paymentMethod", e.target.value)}
                            aria-label="Payment method"
                          >
                            {paymentMethods.includes("pay_at_hotel") && (
                              <option value="pay_at_hotel">{publicBookingV2Enabled ? "Pay at property" : "Pay at hotel"}</option>
                            )}
                            {paymentMethods.includes("bank_transfer") && <option value="bank_transfer">Bank transfer</option>}
                          </select>
                        </div>
                        <textarea
                          value={bookingForm.specialRequests}
                          onChange={(e) => updateBookingForm("specialRequests", e.target.value)}
                          placeholder="Special requests, arrival time, or questions"
                          rows={2}
                        />
                        <button className="ms-request-submit" type="submit" disabled={isBooking || (!selectionReady && bookingMode !== "entire_villa")}>
                          {isBooking ? "Sending request..." : "Send booking request"}
                        </button>
                      </form>
                    )}
                  </>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className={`ms ${className}`.trim()}>
      <form className="ms-card" onSubmit={handleSubmit}>
        <div className="ms-header">
          <span className="ms-eyebrow">{eyebrow}</span>
          <h3>{title}</h3>
        </div>

        <div className="ms-date-grid">
          <label className="ms-field">
            <span className="ms-field-label">Arrival</span>
            <span className="ms-field-control">
              <CalendarDays size={17} />
              <input
                type="date"
                value={checkIn}
                min={today}
                onChange={(e) => updateCheckIn(e.target.value)}
                aria-label="Check-in date"
                required
              />
            </span>
          </label>

          <label className="ms-field">
            <span className="ms-field-label">Departure</span>
            <span className="ms-field-control">
              <CalendarDays size={17} />
              <input
                type="date"
                value={checkOut}
                min={checkoutMin}
                onChange={(e) => updateCheckOut(e.target.value)}
                aria-label="Check-out date"
                required
              />
            </span>
          </label>
        </div>

        {publicBookingV2Enabled && (
          <div className="ms-product-prep">
            <OccupancyStepper label="Adults" value={adults} min={1} max={MAX_GUESTS} onChange={(next) => { setAdults(next); clearBookingState(); }} />
            <OccupancyStepper label="Children" value={children} min={0} max={MAX_GUESTS} onChange={(next) => { setChildren(next); clearBookingState(); }} />
            <label>
              <input type="radio" name="booking-mode" checked={bookingMode === "rooms"} onChange={() => { setBookingMode("rooms"); setRoomQuantity(1); clearBookingState(); }} />
              Individual rooms
            </label>
            <label>
              <input type="radio" name="booking-mode" checked={multiRoomOffered} disabled={!multiRoomOffered} readOnly />
              Multiple rooms
            </label>
            <label>
              <input
                type="radio"
                name="booking-mode"
                checked={bookingMode === "entire_villa"}
                disabled={!villaOffered}
                onChange={() => { setBookingMode("entire_villa"); clearBookingState(); }}
              />
              Entire villa
            </label>
            {unavailableProducts.map((reason) => (
              <p key={reason} className="ms-note">{reason}</p>
            ))}
          </div>
        )}

        <div className="ms-bottom">
          {!publicBookingV2Enabled && (
          <div className="ms-guest-field">
            <span className="ms-field-label">Guests</span>
            <div className="ms-guest-control">
              <Users size={17} />
              <button type="button" onClick={() => adjustGuests(-1)} disabled={guests <= MIN_GUESTS} aria-label="Decrease guests">
                <Minus size={14} />
              </button>
              <strong>{guests}</strong>
              <button type="button" onClick={() => adjustGuests(1)} disabled={guests >= MAX_GUESTS} aria-label="Increase guests">
                <Plus size={14} />
              </button>
            </div>
          </div>
          )}

          <button className="ms-submit" type="submit" disabled={isSearching}>
            <span>{isSearching ? "Searching..." : "Search availability"}</span>
            <Search size={17} />
          </button>
        </div>

        {(statusMessage || errorMessage) && (
          <p className={`ms-note ${errorMessage ? "is-error" : ""}`}>
            {errorMessage || statusMessage}
          </p>
        )}
        {occupancyNotices.map((notice) => (
          <p key={notice} className="ms-note">{notice}</p>
        ))}
      </form>

      {availableRooms.length > 0 && (
        <div className="ms-results">
          <div className="ms-results-header">
            <span className="ms-eyebrow">Choose rooms</span>
            <p>{checkIn} to {checkOut} · {requestedGuests} guest{requestedGuests === 1 ? "" : "s"}</p>
          </div>
          {requestedGuests >= 3 && multiRoomOffered && (
            <p className="ms-note">Groups of 3+ can select multiple rooms below (e.g., 2 rooms for 4 guests).</p>
          )}
          {recommendedCombinations.length > 0 && (
            <div className="ms-combo-list">
              {recommendedCombinations.map((combo) => (
                <button key={combo.id} type="button" className="ms-combo" onClick={() => applyCombination(combo)}>
                  {combo.label} · sleeps {combo.capacity}
                </button>
              ))}
            </div>
          )}

          <div className="ms-room-list">
            {availableRooms.map((room) => (
              <div
                key={room.id}
                className={`ms-room-option ${(quantities[room.id] || 0) > 0 ? "is-selected" : ""}`}
              >
                <span className="ms-room-thumb">
                  {room.images[0] ? (
                    <Image src={room.images[0]} alt="" width={64} height={64} unoptimized />
                  ) : (
                    <BedDouble size={22} />
                  )}
                </span>
                <span className="ms-room-info">
                  <strong>{room.name}</strong>
                  <small>{room.shortDescription || room.description}</small>
                  <span>{roomCapacity(room)} guests per room · {roomUnitCount(room)} available · {formatMoney(room.pricePerNight, room.currency)} / night</span>
                </span>
                <QuantitySelector
                  value={quantities[room.id] || 0}
                  max={multiRoomOffered ? roomUnitCount(room) : Math.min(1, roomUnitCount(room))}
                  onChange={(next) => updateQuantity(room.id, next)}
                  label={`${room.name} quantity`}
                />
              </div>
            ))}
          </div>
          <SelectionSummary
            label={selectionLabel}
            capacity={selectedCapacity}
            guests={requestedGuests}
            nightly={quote?.nightly?.[0]?.amount ?? selectedNightly}
            total={quote?.total ?? selectedStayTotal}
            currency={quote?.currency || availableRooms[0]?.currency || "USD"}
            capacityMessage={capacityMessage}
          />

          {selectedRoom && (
            isBookingComplete && submittedBookingForm ? (
              <BookingSuccessPanel
                room={selectedRoom}
                checkIn={checkIn}
                checkOut={checkOut}
                guests={requestedGuests}
                submittedForm={submittedBookingForm}
                onNewRequest={resetBookingRequest}
                selectionLabel={selectionLabel}
              />
            ) : (
              <form className="ms-request-form" onSubmit={handleBookingSubmit}>
                {quotesEnabled && <QuoteBreakdown quote={quote} />}
                <div className="ms-request-summary">
                  <div>
                    <strong>Request {selectionLabel || selectedRoom.name}</strong>
                    <span>{formatMoney(quote?.nightly?.[0]?.amount ?? selectedNightly, selectedRoom.currency)} / night</span>
                  </div>
                  <Link className="ms-room-link" href={createRoomHref(selectedRoom, checkIn, checkOut, requestedGuests)}>
                    View room details
                  </Link>
                </div>

                <div className="ms-request-grid">
                  <input
                    value={bookingForm.guestName}
                    onChange={(e) => updateBookingForm("guestName", e.target.value)}
                    placeholder="Full name"
                    autoComplete="name"
                  />
                  <input
                    type="email"
                    value={bookingForm.guestEmail}
                    onChange={(e) => updateBookingForm("guestEmail", e.target.value)}
                    placeholder="Email address"
                    autoComplete="email"
                  />
                  <input
                    value={bookingForm.guestPhone}
                    onChange={(e) => updateBookingForm("guestPhone", e.target.value)}
                    placeholder="Phone / WhatsApp"
                    autoComplete="tel"
                  />
                  <select
                    value={bookingForm.paymentMethod}
                    onChange={(e) => updateBookingForm("paymentMethod", e.target.value)}
                    aria-label="Payment method"
                  >
                    {paymentMethods.includes("pay_at_hotel") && (
                      <option value="pay_at_hotel">{publicBookingV2Enabled ? "Pay at property" : "Pay at hotel"}</option>
                    )}
                    {paymentMethods.includes("bank_transfer") && <option value="bank_transfer">Bank transfer</option>}
                  </select>
                </div>

                <textarea
                  value={bookingForm.specialRequests}
                  onChange={(e) => updateBookingForm("specialRequests", e.target.value)}
                  placeholder="Special requests, arrival time, or questions"
                  rows={3}
                />

                {bookingError && (
                  <p className="ms-note is-error" style={{ marginTop: "1rem" }}>
                    {bookingError}
                  </p>
                )}

                <button className="ms-request-submit" type="submit" disabled={isBooking || !selectionReady}>
                  {isBooking ? "Sending request..." : "Request this stay"}
                </button>
              </form>
            )
          )}
        </div>
      )}
    </div>
  );
}
