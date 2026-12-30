import { normalizeRoomNumber } from "@/lib/validation/inventory";

export type RoomNumberBatchInput = {
  quantity: number;
  prefix?: string;
  startNumber?: number;
  padding?: number;
  manualNumbers?: string[];
};

/** Generate display room numbers (leading zeros preserved in the padded segment). */
export function generateRoomNumbers(input: RoomNumberBatchInput): string[] {
  const manual = input.manualNumbers?.map((n) => n.trim()).filter(Boolean);
  if (manual?.length) {
    return manual;
  }

  const quantity = Math.max(0, Math.floor(input.quantity));
  const prefix = (input.prefix ?? "").trim();
  const start = Math.max(0, Math.floor(input.startNumber ?? 1));
  const padding = Math.max(0, Math.min(6, Math.floor(input.padding ?? 0)));

  const out: string[] = [];
  for (let i = 0; i < quantity; i++) {
    const num = start + i;
    const padded = padding > 0 ? String(num).padStart(padding, "0") : String(num);
    out.push(`${prefix}${padded}`);
  }
  return out;
}

export type RoomNumberConflictReport = {
  internalDuplicates: string[];
  externalDuplicates: string[];
};

export function detectRoomNumberConflicts(
  proposed: string[],
  existingNormalized: Set<string>
): RoomNumberConflictReport {
  const seen = new Set<string>();
  const internalDuplicates: string[] = [];
  const externalDuplicates: string[] = [];

  for (const raw of proposed) {
    const norm = normalizeRoomNumber(raw);
    if (!norm) continue;
    if (seen.has(norm)) {
      internalDuplicates.push(raw);
    } else {
      seen.add(norm);
    }
    if (existingNormalized.has(norm)) {
      externalDuplicates.push(raw);
    }
  }

  return { internalDuplicates, externalDuplicates };
}