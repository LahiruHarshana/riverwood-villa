import { describe, expect, it } from "vitest";
import { parseIcalEvents, unfoldIcalLines } from "@/lib/ical/parser";

describe("RFC 5545 iCal parser", () => {
  it("unfolds CRLF+space and CRLF+tab folded lines", () => {
    const raw = "BEGIN:VCALENDAR\r\nSUMMARY:Booking.com\r\n  Reservation\r\n\tDetails\r\nEND:VCALENDAR\r\n";
    const lines = unfoldIcalLines(raw);
    expect(lines).toContain("SUMMARY:Booking.com ReservationDetails");
  });

  it("parses VALUE=DATE with exclusive DTEND and ignores STATUS:CANCELLED", () => {
    const raw = [
      "BEGIN:VCALENDAR",
      "VERSION:2.0",
      "BEGIN:VEVENT",
      "UID:booking-1@booking.com",
      "DTSTART;VALUE=DATE:20270110",
      "DTEND;VALUE=DATE:20270113",
      "SUMMARY:CLOSED - Not available",
      "STATUS:CONFIRMED",
      "END:VEVENT",
      "BEGIN:VEVENT",
      "UID:booking-cancelled@booking.com",
      "DTSTART;VALUE=DATE:20270120",
      "DTEND;VALUE=DATE:20270122",
      "STATUS:CANCELLED",
      "END:VEVENT",
      "END:VCALENDAR",
    ].join("\r\n");

    const parsed = parseIcalEvents(raw, { minDateKey: "2027-01-01" });
    expect(parsed.events).toHaveLength(1);
    expect(parsed.dateKeys).toEqual(["2027-01-10", "2027-01-11", "2027-01-12"]);
    expect(parsed.nights[0]).toEqual({ dateKey: "2027-01-10", externalUid: "booking-1@booking.com" });
  });

  it("parses DATE-TIME (YYYYMMDDTHHMMSSZ) and deduplicates overlapping events", () => {
    const raw = [
      "BEGIN:VCALENDAR",
      "BEGIN:VEVENT",
      "UID:ev-1",
      "DTSTART:20270201T140000Z",
      "DTEND:20270203T110000Z",
      "END:VEVENT",
      "BEGIN:VEVENT",
      "UID:ev-2",
      "DTSTART;TZID=Asia/Colombo:20270202T140000",
      "DTEND;TZID=Asia/Colombo:20270204T110000",
      "END:VEVENT",
      "END:VCALENDAR",
    ].join("\r\n");

    const parsed = parseIcalEvents(raw, { minDateKey: "2027-01-01" });
    expect(parsed.dateKeys).toEqual(["2027-02-01", "2027-02-02", "2027-02-03"]);
  });

  it("skips dates older than minDateKey and throws on non-VCALENDAR input", () => {
    const raw = [
      "BEGIN:VCALENDAR",
      "BEGIN:VEVENT",
      "UID:old-ev",
      "DTSTART;VALUE=DATE:20260101",
      "DTEND;VALUE=DATE:20260104",
      "END:VEVENT",
      "END:VCALENDAR",
    ].join("\r\n");

    const parsed = parseIcalEvents(raw, { minDateKey: "2027-01-01" });
    expect(parsed.dateKeys).toEqual([]);
    expect(() => parseIcalEvents("<html>502 Bad Gateway</html>")).toThrow(/VCALENDAR/i);
  });
});
