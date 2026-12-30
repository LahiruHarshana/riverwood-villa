export type ParsedIcalEvent = {
  uid: string;
  startDateKey: string;
  endDateKey: string;
  summary?: string;
  status?: string;
  nightKeys: string[];
};

export type ParsedIcalNight = {
  dateKey: string;
  externalUid: string;
};

export type ParsedIcalResult = {
  events: ParsedIcalEvent[];
  nights: ParsedIcalNight[];
  dateKeys: string[];
};

const DATE_KEY_RE = /^\d{4}-\d{2}-\d{2}$/;
const MAX_EVENT_NIGHTS = 730;

export function yesterdayUtcDateKey(now: Date = new Date()): string {
  const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}

export function addDaysToDateKey(dateKey: string, days: number): string {
  const [y, m, d] = dateKey.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  dt.setUTCDate(dt.getUTCDate() + days);
  return dt.toISOString().slice(0, 10);
}

/**
 * Unfolds RFC 5545 folded lines (CRLF or LF followed by a single SPACE or HTAB).
 */
export function unfoldIcalLines(raw: string): string[] {
  const normalized = raw.replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  const unfolded = normalized.replace(/\n[ \t]/g, "");
  return unfolded.split("\n").map((line) => line.trimEnd());
}

/**
 * Parses an iCalendar DATE (YYYYMMDD) or DATE-TIME (YYYYMMDDTHHMMSS[Z]) value into YYYY-MM-DD.
 */
export function parseIcalDateToDateKey(value: string): string | null {
  const trimmed = value.trim();
  const match = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})(Z)?)?$/.exec(trimmed);
  if (!match) return null;

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const dt = new Date(Date.UTC(year, month - 1, day));
  if (
    dt.getUTCFullYear() !== year ||
    dt.getUTCMonth() !== month - 1 ||
    dt.getUTCDate() !== day
  ) {
    return null;
  }

  return `${match[1]}-${match[2]}-${match[3]}`;
}

function enumerateExclusiveNightKeys(startDateKey: string, endDateKey: string): string[] {
  if (!DATE_KEY_RE.test(startDateKey) || !DATE_KEY_RE.test(endDateKey)) return [];
  if (endDateKey <= startDateKey) return [];

  const keys: string[] = [];
  let cursor = startDateKey;
  let count = 0;
  while (cursor < endDateKey && count < MAX_EVENT_NIGHTS) {
    keys.push(cursor);
    cursor = addDaysToDateKey(cursor, 1);
    count += 1;
  }
  return keys;
}

function unescapeIcalText(value: string): string {
  return value
    .replace(/\\n/gi, "\n")
    .replace(/\\,/g, ",")
    .replace(/\\;/g, ";")
    .replace(/\\\\/g, "\\");
}

function parsePropertyLine(line: string): { name: string; value: string } | null {
  const colonIdx = line.indexOf(":");
  if (colonIdx <= 0) return null;
  const left = line.slice(0, colonIdx);
  const value = line.slice(colonIdx + 1);
  const semiIdx = left.indexOf(";");
  const name = (semiIdx >= 0 ? left.slice(0, semiIdx) : left).trim().toUpperCase();
  return { name, value };
}

/**
 * Parses an RFC 5545 iCalendar feed into VEVENTs and deduplicated occupied night keys.
 * Throws if the payload is not a valid VCALENDAR document.
 */
export function parseIcalEvents(
  raw: string,
  options?: { minDateKey?: string }
): ParsedIcalResult {
  if (!raw || typeof raw !== "string") {
    throw new Error("Empty iCalendar feed.");
  }

  const lines = unfoldIcalLines(raw);
  const hasCalendarStart = lines.some((l) => l.trim().toUpperCase() === "BEGIN:VCALENDAR");
  const hasCalendarEnd = lines.some((l) => l.trim().toUpperCase() === "END:VCALENDAR");
  if (!hasCalendarStart || !hasCalendarEnd) {
    throw new Error("Invalid iCalendar feed: missing VCALENDAR wrapper.");
  }

  const minDateKey = options?.minDateKey ?? yesterdayUtcDateKey();
  const events: ParsedIcalEvent[] = [];
  const nightByDate = new Map<string, string>();

  let inEvent = false;
  let nestedDepth = 0;
  let current: Record<string, string> = {};

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    const upper = trimmed.toUpperCase();

    if (upper === "BEGIN:VEVENT") {
      inEvent = true;
      nestedDepth = 0;
      current = {};
      continue;
    }

    if (inEvent && upper.startsWith("BEGIN:")) {
      nestedDepth += 1;
      continue;
    }

    if (inEvent && upper.startsWith("END:") && upper !== "END:VEVENT") {
      if (nestedDepth > 0) nestedDepth -= 1;
      continue;
    }

    if (upper === "END:VEVENT") {
      if (inEvent) {
        inEvent = false;
        const status = current.STATUS?.trim().toUpperCase();
        if (status !== "CANCELLED") {
          const startDateKey = current.DTSTART ? parseIcalDateToDateKey(current.DTSTART) : null;
          if (startDateKey) {
            const parsedEnd = current.DTEND ? parseIcalDateToDateKey(current.DTEND) : null;
            const endDateKey =
              parsedEnd && parsedEnd > startDateKey
                ? parsedEnd
                : parsedEnd
                  ? parsedEnd
                  : addDaysToDateKey(startDateKey, 1);

            const nightKeys = enumerateExclusiveNightKeys(startDateKey, endDateKey).filter(
              (key) => key >= minDateKey
            );

            if (nightKeys.length > 0) {
              const uid = (current.UID || `${startDateKey}-${endDateKey}`).trim();
              events.push({
                uid,
                startDateKey,
                endDateKey,
                summary: current.SUMMARY ? unescapeIcalText(current.SUMMARY) : undefined,
                status,
                nightKeys,
              });
              for (const key of nightKeys) {
                if (!nightByDate.has(key)) {
                  nightByDate.set(key, uid);
                }
              }
            }
          }
        }
      }
      current = {};
      continue;
    }

    if (inEvent && nestedDepth === 0) {
      const prop = parsePropertyLine(trimmed);
      if (prop) {
        current[prop.name] = prop.value;
      }
    }
  }

  const dateKeys = [...nightByDate.keys()].sort();
  const nights = dateKeys.map((dateKey) => ({
    dateKey,
    externalUid: nightByDate.get(dateKey) || dateKey,
  }));

  return { events, nights, dateKeys };
}
