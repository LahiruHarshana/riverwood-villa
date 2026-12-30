"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { AdminPageHeader } from "@/components/admin/AdminPageHeader";
import { AdminCard } from "@/components/admin/ui/AdminCard";
import { AdminErrorState } from "@/components/admin/ui/AdminErrorState";
import { AdminLoadingSkeleton } from "@/components/admin/ui/AdminLoadingSkeleton";
import {
  createManualBooking,
  fetchManualBookingCatalog,
  previewManualBooking,
  ReservationRequestError,
} from "@/lib/admin/reservation-client";

type Catalog = {
  inventoryV2Enabled: boolean;
  multiRoomSupported: boolean;
  entireVillaSupported: boolean;
  unsupportedReason: string | null;
  sources: Array<{ value: string; label: string }>;
  paymentMethods: string[];
  currency: string;
  rooms: Array<{
    id: string;
    name: string;
    pricePerNight: number | null;
    currency: string;
    maxGuests: number | null;
    available: boolean;
  }>;
};

type Preview = {
  available: boolean;
  notice: string;
  stay: { nights: number };
  lines: Array<{
    roomTypeName: string;
    quantity: number;
    available: boolean;
    unavailableReasons: string[];
    lineTotal: number;
  }>;
  quote: {
    currency: string;
    quotedTotal: number;
    taxes: { state: string; amount: number | null };
    serviceCharges: { state: string; amount: number | null };
    deposit: null;
    fx: null;
  };
};

function newIdempotencyKey() {
  return `manual-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export function ManualBookingPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [catalog, setCatalog] = useState<Catalog | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [conflict, setConflict] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [idempotencyKey] = useState(newIdempotencyKey);

  const [source, setSource] = useState("walk_in");
  const [externalReference, setExternalReference] = useState("");
  const [guestName, setGuestName] = useState("");
  const [guestEmail, setGuestEmail] = useState("");
  const [guestPhone, setGuestPhone] = useState("");
  const [checkIn, setCheckIn] = useState(searchParams.get("checkIn") || "");
  const [checkOut, setCheckOut] = useState(searchParams.get("checkOut") || "");
  const [adults, setAdults] = useState("2");
  const [children, setChildren] = useState("0");
  const [bookingMode, setBookingMode] = useState<"rooms" | "entire_villa">("rooms");
  const [roomTypeId, setRoomTypeId] = useState("");
  const [quantity, setQuantity] = useState("1");
  const [paymentMethod, setPaymentMethod] = useState("pay_at_property");
  const [specialRequests, setSpecialRequests] = useState("");
  const [internalNotes, setInternalNotes] = useState("");
  const [priceDecision, setPriceDecision] = useState<"use_quoted_price" | "record_staff_adjustment">("use_quoted_price");
  const [adjustedTotal, setAdjustedTotal] = useState("");
  const [adjustmentReason, setAdjustmentReason] = useState("");

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const data = (await fetchManualBookingCatalog()) as Catalog;
        if (!active) return;
        setCatalog(data);
        setRoomTypeId(searchParams.get("roomTypeId") || data.rooms[0]?.id || "");
        if (data.paymentMethods[0]) setPaymentMethod(data.paymentMethods[0]);
        setError(null);
      } catch (err) {
        if (!active) return;
        setError((err as Error).message);
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [searchParams]);

  const payload = useMemo(
    () => ({
      source,
      externalReference: externalReference || undefined,
      guestName,
      guestEmail,
      guestPhone,
      checkIn,
      checkOut,
      adults: Number(adults),
      children: Number(children),
      bookingMode,
      items: bookingMode === "rooms" ? [{ roomTypeId, quantity: Number(quantity) || 1 }] : [],
      paymentMethod,
      specialRequests: specialRequests || undefined,
      internalNotes: internalNotes || undefined,
      currency: catalog?.currency,
      priceDecision,
      adjustedTotal: priceDecision === "record_staff_adjustment" ? Number(adjustedTotal) : undefined,
      adjustmentReason: priceDecision === "record_staff_adjustment" ? adjustmentReason : undefined,
    }),
    [
      source,
      externalReference,
      guestName,
      guestEmail,
      guestPhone,
      checkIn,
      checkOut,
      adults,
      children,
      bookingMode,
      roomTypeId,
      quantity,
      paymentMethod,
      specialRequests,
      internalNotes,
      catalog?.currency,
      priceDecision,
      adjustedTotal,
      adjustmentReason,
    ]
  );

  const runPreview = async () => {
    try {
      setSaving(true);
      setConflict(null);
      const data = (await previewManualBooking(payload)) as Preview;
      setPreview(data);
      if (!data.available) {
        setConflict(data.lines.flatMap((line) => line.unavailableReasons).join(" ") || data.notice);
      }
    } catch (err) {
      setPreview(null);
      setConflict(err instanceof ReservationRequestError ? err.message : (err as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const submit = async () => {
    try {
      setSaving(true);
      setConflict(null);
      const created = await createManualBooking({
        ...payload,
        confirm: true,
        idempotencyKey,
      });
      const id = created.reservation?.id;
      if (!id) throw new Error("Reservation was created without an identifier.");
      router.push(`/admin/reservations/${id}`);
    } catch (err) {
      setConflict(err instanceof ReservationRequestError ? err.message : (err as Error).message);
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return <AdminLoadingSkeleton variant="table" rows={8} />;
  }

  if (error || !catalog) {
    return <AdminErrorState title="Failed to load booking form" message={error || "Catalog unavailable."} />;
  }

  return (
    <div className="space-y-6">
      <AdminPageHeader
        kicker="Reservations"
        title="New reservation"
        subtitle="Create a direct or manually entered external booking."
        backHref="/admin/reservations"
        backLabel="Back to reservations"
      />

      {catalog.unsupportedReason ? (
        <AdminCard>
          <p className="text-sm">{catalog.unsupportedReason}</p>
        </AdminCard>
      ) : null}

      {conflict ? (
        <div className="admin-ops-card p-4" role="alert">
          <p className="font-medium">Reservation could not be created</p>
          <p className="text-sm mt-1">{conflict}</p>
        </div>
      ) : null}

      <AdminCard>
        <h2 className="admin-detail-section-title mb-3">Source and guest</h2>
        <div className="grid gap-3 md:grid-cols-2">
          <label className="admin-field-label">
            Source
            <select className="admin-input" value={source} onChange={(event) => setSource(event.target.value)}>
              {catalog.sources.map((item) => (
                <option key={item.value} value={item.value}>
                  {item.label}
                </option>
              ))}
            </select>
          </label>
          <label className="admin-field-label">
            External reference
            <input className="admin-input" value={externalReference} onChange={(event) => setExternalReference(event.target.value)} />
          </label>
          <label className="admin-field-label">
            Guest name
            <input className="admin-input" value={guestName} onChange={(event) => setGuestName(event.target.value)} />
          </label>
          <label className="admin-field-label">
            Email
            <input className="admin-input" type="email" value={guestEmail} onChange={(event) => setGuestEmail(event.target.value)} />
          </label>
          <label className="admin-field-label">
            Phone
            <input className="admin-input" value={guestPhone} onChange={(event) => setGuestPhone(event.target.value)} />
          </label>
        </div>
      </AdminCard>

      <AdminCard>
        <h2 className="admin-detail-section-title mb-3">Stay and rooms</h2>
        <div className="grid gap-3 md:grid-cols-2">
          <label className="admin-field-label">
            Check-in
            <input className="admin-input" type="date" value={checkIn} onChange={(event) => setCheckIn(event.target.value)} />
          </label>
          <label className="admin-field-label">
            Check-out
            <input className="admin-input" type="date" value={checkOut} onChange={(event) => setCheckOut(event.target.value)} />
          </label>
          <label className="admin-field-label">
            Adults
            <input className="admin-input" type="number" min={1} value={adults} onChange={(event) => setAdults(event.target.value)} />
          </label>
          <label className="admin-field-label">
            Children
            <input className="admin-input" type="number" min={0} value={children} onChange={(event) => setChildren(event.target.value)} />
          </label>
          <label className="admin-field-label">
            Booking mode
            <select
              className="admin-input"
              value={bookingMode}
              onChange={(event) => setBookingMode(event.target.value as "rooms" | "entire_villa")}
            >
              <option value="rooms">Individual rooms</option>
              <option value="entire_villa" disabled={!catalog.entireVillaSupported}>
                Entire villa
              </option>
            </select>
          </label>
          {bookingMode === "rooms" ? (
            <>
              <label className="admin-field-label">
                Room type
                <select className="admin-input" value={roomTypeId} onChange={(event) => setRoomTypeId(event.target.value)}>
                  {catalog.rooms.map((room) => (
                    <option key={room.id} value={room.id}>
                      {room.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="admin-field-label">
                Quantity
                <input
                  className="admin-input"
                  type="number"
                  min={1}
                  value={quantity}
                  disabled={!catalog.multiRoomSupported}
                  onChange={(event) => setQuantity(event.target.value)}
                />
              </label>
            </>
          ) : null}
        </div>
      </AdminCard>

      <AdminCard>
        <h2 className="admin-detail-section-title mb-3">Payment and notes</h2>
        <div className="grid gap-3 md:grid-cols-2">
          <label className="admin-field-label">
            Payment method
            <select className="admin-input" value={paymentMethod} onChange={(event) => setPaymentMethod(event.target.value)}>
              {catalog.paymentMethods.map((method) => (
                <option key={method} value={method}>
                  {method.replaceAll("_", " ")}
                </option>
              ))}
            </select>
          </label>
          <label className="admin-field-label md:col-span-2">
            Special requests
            <textarea className="admin-input" value={specialRequests} onChange={(event) => setSpecialRequests(event.target.value)} />
          </label>
          <label className="admin-field-label md:col-span-2">
            Internal notes
            <textarea className="admin-input" value={internalNotes} onChange={(event) => setInternalNotes(event.target.value)} />
          </label>
        </div>
      </AdminCard>

      <AdminCard>
        <h2 className="admin-detail-section-title mb-3">Availability and price</h2>
        <button type="button" className="admin-btn admin-btn-secondary" disabled={saving} onClick={() => void runPreview()}>
          Check availability and price
        </button>
        {preview ? (
          <div className="mt-4 space-y-2" data-testid="manual-booking-preview">
            <p className="text-sm">{preview.notice}</p>
            <p className="text-sm">Nights: {preview.stay.nights}</p>
            {preview.lines.map((line) => (
              <p key={`${line.roomTypeName}-${line.quantity}`} className="text-sm">
                {line.roomTypeName} × {line.quantity}: {line.available ? "Available" : "Unavailable"} · {preview.quote.currency}{" "}
                {line.lineTotal.toFixed(2)}
              </p>
            ))}
            <p className="font-medium">
              Quoted total {preview.quote.currency} {preview.quote.quotedTotal.toFixed(2)}
            </p>
            <p className="text-sm">
              Taxes: {preview.quote.taxes.state === "unconfigured" ? "Not recorded" : preview.quote.taxes.amount}
            </p>
            <p className="text-sm">Deposit: Not recorded</p>
            <p className="text-sm">Exchange rate: Not recorded</p>
          </div>
        ) : null}

        <div className="grid gap-3 md:grid-cols-2 mt-4">
          <label className="admin-field-label">
            Price decision
            <select
              className="admin-input"
              value={priceDecision}
              onChange={(event) => setPriceDecision(event.target.value as "use_quoted_price" | "record_staff_adjustment")}
            >
              <option value="use_quoted_price">Use quoted price</option>
              <option value="record_staff_adjustment">Record staff adjustment</option>
            </select>
          </label>
          {priceDecision === "record_staff_adjustment" ? (
            <>
              <label className="admin-field-label">
                Adjusted total
                <input className="admin-input" value={adjustedTotal} onChange={(event) => setAdjustedTotal(event.target.value)} />
              </label>
              <label className="admin-field-label md:col-span-2">
                Adjustment reason
                <input className="admin-input" value={adjustmentReason} onChange={(event) => setAdjustmentReason(event.target.value)} />
              </label>
            </>
          ) : null}
        </div>

        <button
          type="button"
          className="admin-btn admin-btn-primary mt-4"
          disabled={saving || !preview?.available}
          onClick={() => void submit()}
        >
          Create reservation
        </button>
      </AdminCard>
    </div>
  );
}
