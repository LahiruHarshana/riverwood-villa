import { describe, expect, it } from "vitest";
import {
  buildExportSpansFromNights,
  generateIcalFeed,
  mergeConsecutiveNightKeys,
} from "@/lib/ical/generator";

describe("RFC 5545 iCal generator", () => {
  it("merges consecutive nights into contiguous spans with exclusive DTEND", () => {
    const spans = mergeConsecutiveNightKeys([
      "2027-03-12",
      "2027-03-10",
      "2027-03-11",
      "2027-03-15",
    ]);
    expect(spans).toEqual([
      { startDateKey: "2027-03-10", endDateKey: "2027-03-13" },
      { startDateKey: "2027-03-15", endDateKey: "2027-03-16" },
    ]);
  });

  it("excludes ical_booking_com nights to prevent echo loops", () => {
    const spans = buildExportSpansFromNights([
      { dateKey: "2027-04-01", source: "public_booking" },
      { dateKey: "2027-04-02", source: "ical_booking_com" },
      { dateKey: "2027-04-03", source: "admin_manual" },
    ]);
    expect(spans).toEqual([
      { startDateKey: "2027-04-01", endDateKey: "2027-04-02" },
      { startDateKey: "2027-04-03", endDateKey: "2027-04-04" },
    ]);
  });

  it("generates valid CRLF RFC 5545 output with zero PII", () => {
    const feed = generateIcalFeed({
      targetId: "dlx-101",
      calendarName: "Riverwood Villa - DLX-101",
      spans: [{ startDateKey: "2027-05-10", endDateKey: "2027-05-13" }],
      now: new Date("2027-01-01T00:00:00.000Z"),
    });

    expect(feed).toContain("BEGIN:VCALENDAR\r\n");
    expect(feed).toContain("PRODID:-//Riverwood Villa//Inventory V2//EN\r\n");
    expect(feed).toContain("DTSTART;VALUE=DATE:20270510\r\n");
    expect(feed).toContain("DTEND;VALUE=DATE:20270513\r\n");
    expect(feed).toContain("SUMMARY:Reserved\r\n");
    expect(feed).toContain("END:VCALENDAR\r\n");
    expect(feed).not.toContain("@gmail.com");
  });
});
