import { describe, expect, it } from "vitest";
import { amenityMatchesSearch } from "@/lib/admin/amenity-search";

const freeWifi = {
  id: "free_wifi",
  label: "Free Wi-Fi",
  category: "Internet",
  key: "free_wifi",
};

describe("amenityMatchesSearch", () => {
  it("matches wifi aliases", () => {
    expect(amenityMatchesSearch("wifi", freeWifi)).toBe(true);
    expect(amenityMatchesSearch("wi-fi", freeWifi)).toBe(true);
    expect(amenityMatchesSearch("wi fi", freeWifi)).toBe(true);
  });

  it("matches aircon and AC to air conditioning", () => {
    const ac = { id: "air_conditioning", label: "Air conditioning", category: "General" };
    expect(amenityMatchesSearch("aircon", ac)).toBe(true);
    expect(amenityMatchesSearch("AC", ac)).toBe(true);
  });

  it("does not over-match very short unrelated queries", () => {
    expect(amenityMatchesSearch("ac", { id: "safe", label: "In-room safe", category: "General" })).toBe(
      false
    );
  });
});