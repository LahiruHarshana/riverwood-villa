import { NextResponse } from "next/server";
import { MongoServerError, ObjectId } from "mongodb";
import { isInventoryV2Enabled } from "@/lib/config/inventory-mode";
import { isPublicBookingV2Enabled } from "@/lib/config/public-booking-mode";
import { isDomainError } from "@/lib/domain/errors";
import { ensureMongoIndexes, getMongoClient, getMongoDb } from "@/lib/mongodb";
import { getBookingSettings } from "@/lib/services/booking-settings";
import { createPublicBooking } from "@/lib/services/public-booking";
import { enqueueAndProcess } from "@/lib/services/notification-outbox";
import { effectivePublicBookingPolicy } from "@/lib/domain/settings/policy";
import { isLegacyPublicBookingBody, publicBookingCreateSchema } from "@/lib/validation/public-booking";
import { z } from "zod";

export const runtime = "nodejs";

const MAX_STAY_NIGHTS = 30;

const bookingSchema = z.object({
  roomId: z.string().min(1),
  guestName: z.string().min(1),
  guestEmail: z.string().email(),
  guestPhone: z.string().min(1),
  checkIn: z.string().refine((val) => !isNaN(Date.parse(val)), { message: "Invalid date" }),
  checkOut: z.string().refine((val) => !isNaN(Date.parse(val)), { message: "Invalid date" }),
  guests: z.number().min(1),
  specialRequests: z.string().optional(),
  paymentMethod: z.enum(["pay_at_hotel", "bank_transfer"]).optional().default("pay_at_hotel"),
}).refine((data) => {
  const checkIn = parseStayDate(data.checkIn);
  const checkOut = parseStayDate(data.checkOut);
  return Boolean(checkIn && checkOut && checkOut > checkIn);
}, {
  message: "Check-out must be after check-in.",
  path: ["checkOut"],
});

type BookingRequest = z.infer<typeof bookingSchema>;

type RoomDocument = {
  _id: ObjectId;
  name?: string;
  isAvailable?: boolean;
  status?: string;
  maxGuests?: number;
  pricePerNight?: number;
  currency?: string;
};

class ApiError extends Error {
  constructor(message: string, public status: number) {
    super(message);
  }
}

function parseStayDate(value: string) {
  const parsed = /^\d{4}-\d{2}-\d{2}$/.test(value)
    ? new Date(`${value}T00:00:00.000Z`)
    : new Date(value);

  if (Number.isNaN(parsed.getTime())) return null;

  return new Date(Date.UTC(parsed.getUTCFullYear(), parsed.getUTCMonth(), parsed.getUTCDate()));
}

function dateKey(date: Date) {
  return date.toISOString().slice(0, 10);
}

function enumerateNightKeys(checkIn: Date, checkOut: Date) {
  const keys: string[] = [];
  const cursor = new Date(checkIn);

  while (cursor < checkOut) {
    keys.push(dateKey(cursor));
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }

  return keys;
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const gate = isPublicBookingV2Enabled();
    const v2 = isInventoryV2Enabled();
    const legacy = isLegacyPublicBookingBody(body);

    if (!legacy && !gate && !v2) {
      return NextResponse.json(
        { error: "The upgraded public booking flow is not enabled.", code: "FEATURE_DISABLED" },
        { status: 503 }
      );
    }

    if ((gate && !legacy) || v2) {
      const input = publicBookingCreateSchema.parse(body);
      const client = await getMongoClient();
      const db = await getMongoDb();
      await ensureMongoIndexes();
      const created = await createPublicBooking(client, db, input, request.headers.get("Idempotency-Key"));
      if (!created.replayed) {
        await enqueueAndProcess(db, created.bookingId, "booking_request");
      }
      return NextResponse.json(
        { bookingId: created.bookingId, status: created.status, confirmationMode: created.confirmationMode },
        { status: created.replayed ? 200 : 201 }
      );
    }

    const validatedData = bookingSchema.parse(body);
    const checkIn = parseStayDate(validatedData.checkIn);
    const checkOut = parseStayDate(validatedData.checkOut);

    if (!checkIn || !checkOut) {
      return NextResponse.json({ error: "Invalid stay dates." }, { status: 400 });
    }

    const nightKeys = enumerateNightKeys(checkIn, checkOut);
    const settings = await getBookingSettings(await getMongoDb());
    const publicPolicy = effectivePublicBookingPolicy(settings);
    const maxStayNights = publicPolicy.maxStayNights || MAX_STAY_NIGHTS;

    if (nightKeys.length === 0 || nightKeys.length > maxStayNights) {
      return NextResponse.json(
        { error: `Stay length must be between 1 and ${maxStayNights} nights.` },
        { status: 400 }
      );
    }

    const bookingId = new ObjectId();
    await createBookingTransaction({
      bookingId,
      validatedData,
      checkIn,
      checkOut,
      nightKeys,
    });

    await enqueueAndProcess(await getMongoDb(), bookingId.toString(), "booking_request");

    return NextResponse.json({ bookingId: bookingId.toString(), status: "pending" }, { status: 201 });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: error.issues }, { status: 400 });
    }

    if (error instanceof ApiError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }

    if (isDomainError(error)) {
      return NextResponse.json(
        { error: error.message, code: error.code, details: error.details },
        { status: error.httpStatus }
      );
    }

    console.error("Booking creation error:", error);
    return NextResponse.json({ error: "Failed to create booking" }, { status: 500 });
  }
}

async function createBookingTransaction({
  bookingId,
  validatedData,
  checkIn,
  checkOut,
  nightKeys,
}: {
  bookingId: ObjectId;
  validatedData: BookingRequest;
  checkIn: Date;
  checkOut: Date;
  nightKeys: string[];
}) {
  if (!ObjectId.isValid(validatedData.roomId)) {
    throw new ApiError("Selected room was not found.", 404);
  }

  const client = await getMongoClient();
  const db = await getMongoDb();
  const roomsCollectionName = process.env.MONGODB_ROOMS_COLLECTION || "rooms";
  const roomsCollection = db.collection<RoomDocument>(roomsCollectionName);
  const bookingsCollection = db.collection("bookings");
  const roomBlocksCollection = db.collection("roomBlocks");
  const roomObjectId = new ObjectId(validatedData.roomId);

  await ensureMongoIndexes();

  const session = client.startSession();

  try {
    let result: { roomName: string; nights: number; total: number; currency: string } | undefined;

    await session.withTransaction(async () => {
      const room = await roomsCollection.findOne({ _id: roomObjectId }, { session });

      if (!room) {
        throw new ApiError("Selected room was not found.", 404);
      }

      const maxGuests = Number(room.maxGuests || 1);
      const roomStatus = room.status || "active";

      if (room.isAvailable === false || roomStatus !== "active") {
        throw new ApiError("Selected room is not available for booking.", 409);
      }

      if (validatedData.guests > maxGuests) {
        throw new ApiError(`Selected room allows a maximum of ${maxGuests} guests.`, 400);
      }

      const existingBlock = await roomBlocksCollection.findOne(
        { roomId: validatedData.roomId, dateKey: { $in: nightKeys }, active: { $ne: false } },
        { session }
      );

      if (existingBlock) {
        throw new ApiError("This room is no longer available for the selected dates.", 409);
      }

      const roomName = String(room.name || "Room");
      const nights = nightKeys.length;
      const pricePerNight = Number(room.pricePerNight || 0);
      const currency = String(room.currency || process.env.NEXT_PUBLIC_BOOKING_CURRENCY || "USD");
      const subtotal = pricePerNight * nights;
      const taxes = 0;
      const total = subtotal + taxes;
      const now = new Date();

      await bookingsCollection.insertOne(
        {
          _id: bookingId,
          roomId: validatedData.roomId,
          roomObjectId,
          roomName,
          guestName: validatedData.guestName,
          guestEmail: validatedData.guestEmail,
          guestPhone: validatedData.guestPhone,
          checkIn,
          checkOut,
          checkInKey: dateKey(checkIn),
          checkOutKey: dateKey(checkOut),
          nightKeys,
          guests: validatedData.guests,
          nights,
          pricePerNight,
          subtotal,
          taxes,
          total,
          currency,
          paymentMethod: validatedData.paymentMethod,
          paymentStatus: "unpaid",
          status: "pending",
          source: "website",
          specialRequests: validatedData.specialRequests || "",
          whatsappSent: false,
          version: 0,
          createdAt: now,
          updatedAt: now,
        },
        { session }
      );

      await roomBlocksCollection.insertMany(
        nightKeys.map((key) => ({
          roomId: validatedData.roomId,
          roomObjectId,
          roomName,
          bookingId: bookingId.toString(),
          bookingObjectId: bookingId,
          dateKey: key,
          type: "booking",
          status: "pending",
          active: true,
          source: "website",
          createdAt: now,
          updatedAt: now,
        })),
        { session }
      );

      result = { roomName, nights, total, currency };
    });

    if (!result) {
      throw new ApiError("Failed to create booking.", 500);
    }

    return result;
  } catch (error) {
    if (error instanceof MongoServerError && error.code === 11000) {
      throw new ApiError("This room is no longer available for the selected dates.", 409);
    }

    throw error;
  } finally {
    await session.endSession();
  }
}
