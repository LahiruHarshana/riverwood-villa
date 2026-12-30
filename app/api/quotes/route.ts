import { NextResponse } from "next/server";
import { isDomainError } from "@/lib/domain/errors";
import { getMongoDb } from "@/lib/mongodb";
import { createPublicQuote } from "@/lib/services/public-booking";
import { publicQuoteRequestSchema } from "@/lib/validation/public-booking";
import { z } from "zod";

export const runtime = "nodejs";

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const input = publicQuoteRequestSchema.parse(body);
    const db = await getMongoDb();
    const quote = await createPublicQuote(db, input);
    return NextResponse.json(quote, { status: 201 });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: error.issues, code: "VALIDATION_ERROR" }, { status: 400 });
    }
    if (isDomainError(error)) {
      return NextResponse.json(
        { error: error.message, code: error.code, details: error.details },
        { status: error.httpStatus }
      );
    }
    console.error("Public quote failed:", error);
    return NextResponse.json({ error: "Failed to create quote." }, { status: 500 });
  }
}
