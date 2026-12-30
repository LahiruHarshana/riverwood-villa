import { addDaysToDateKey } from "@/lib/ical/parser";

export type IcalDateSpan = {
  startDateKey: string;
  endDateKey: string; // Exclusive DTEND
};

export type ExportableNight = {
  dateKey: string;
  source?: string;
};

/**
 * Merges sorted or unsorted YYYY-MM-DD night keys into contiguous spans with exclusive DTEND.
 */
export function mergeConsecutiveNightKeys(dateKeys: string[]): IcalDateSpan[] {
  const uniqueSorted = [...new Set(dateKeys.filter((k) => /^\d{4}-\d{2}-\d{2}$/.test(k)))].sort();
  if (uniqueSorted.length === 0) return [];

  const spans: IcalDateSpan[] = [];
  let spanStart = uniqueSorted[0];
  let prev = uniqueSorted[0];

  for (let i = 1; i < uniqueSorted.length; i += 1) {
    const curr = uniqueSorted[i];
    if (addDaysToDateKey(prev, 1) === curr) {
      prev = curr;
      continue;
    }
    spans.push({
      startDateKey: spanStart,
      endDateKey: addDaysToDateKey(prev, 1),
    });
    spanStart = curr;
    prev = curr;
  }

  spans.push({
    startDateKey: spanStart,
    endDateKey: addDaysToDateKey(prev, 1),
  });

  return spans;
}

/**
 * Filters out external OTA nights (anti-echo loop) and merges remaining nights into contiguous spans.
 */
export function buildExportSpansFromNights(
  nights: ExportableNight[],
  options?: { excludeSources?: string[] }
): IcalDateSpan[] {
  const excluded = new Set(options?.excludeSources ?? ["ical_booking_com"]);
  const filteredKeys = nights
    .filter((n) => !n.source || !excluded.has(n.source))
    .map((n) => n.dateKey);
  return mergeConsecutiveNightKeys(filteredKeys);
}

export function escapeIcalText(value: string): string {
  return value
    .replace(/\\/g, "\\\\")
    .replace(/\r\n|\r|\n/g, "\\n")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,");
}

function formatIcalDate(dateKey: string): string {
  return dateKey.replace(/-/g, "");
}

function formatDtstamp(date: Date): string {
  return date.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");
}

/**
 * Folds an RFC 5545 content line at 75 octets using CRLF + single space.
 */
export function foldIcalLine(line: string): string {
  if (Buffer.byteLength(line, "utf8") <= 75) return line;
  const parts: string[] = [];
  let current = "";
  let currentBytes = 0;

  for (const ch of line) {
    const chBytes = Buffer.byteLength(ch, "utf8");
    const limit = parts.length === 0 ? 75 : 74; // continuation lines have leading space
    if (currentBytes + chBytes > limit && current.length > 0) {
      parts.push(current);
      current = ch;
      currentBytes = chBytes;
    } else {
      current += ch;
      currentBytes += chBytes;
    }
  }
  if (current.length > 0) parts.push(current);

  return parts.join("\r\n ");
}

/**
 * Generates an RFC 5545 VCALENDAR feed with zero guest PII.
 */
export function generateIcalFeed(options: {
  targetId: string;
  calendarName: string;
  spans: IcalDateSpan[];
  summary?: string;
  now?: Date;
}): string {
  const dtstamp = formatDtstamp(options.now ?? new Date());
  const safeTarget = options.targetId.replace(/[^a-zA-Z0-9_-]/g, "");
  const summary = escapeIcalText(options.summary || "Reserved");

  const lines: string[] = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Riverwood Villa//Inventory V2//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    `X-WR-CALNAME:${escapeIcalText(options.calendarName)}`,
  ];

  for (const span of options.spans) {
    const start = formatIcalDate(span.startDateKey);
    const end = formatIcalDate(span.endDateKey);
    const uid = `riverwood-${safeTarget}-${start}-${end}@riverwoodvilla.com`;
    lines.push(
      "BEGIN:VEVENT",
      `UID:${uid}`,
      `DTSTAMP:${dtstamp}`,
      `DTSTART;VALUE=DATE:${start}`,
      `DTEND;VALUE=DATE:${end}`,
      `SUMMARY:${summary}`,
      "STATUS:CONFIRMED",
      "TRANSP:OPAQUE",
      "END:VEVENT"
    );
  }

  lines.push("END:VCALENDAR");
  return `${lines.map(foldIcalLine).join("\r\n")}\r\n`;
}
