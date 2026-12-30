import { describe, expect, it } from "vitest";
import { addDays, allTimeZones, dayIn, formatDay, isTimeZone, weekOf } from "@/lib/days";

describe("calendar days", () => {
  it("uses the person's time zone, not the server's", () => {
    const lateEvening = new Date("2026-12-30T19:00:00Z");
    expect(dayIn("Asia/Kolkata", lateEvening)).toBe("2026-12-31");
    expect(dayIn("America/New_York", lateEvening)).toBe("2026-12-30");
  });
  it("changes day exactly at local midnight", () => {
    expect(dayIn("Asia/Kolkata", new Date("2026-12-30T18:29:59Z"))).toBe("2026-12-30");
    expect(dayIn("Asia/Kolkata", new Date("2026-12-30T18:30:00Z"))).toBe("2026-12-31");
  });
  it("crosses years, leap days and clock changes", () => {
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2028-02-28", 1)).toBe("2028-02-29");
    expect(addDays("2026-03-08", 1)).toBe("2026-03-09");
    expect(addDays("2027-01-01", -1)).toBe("2026-12-31");
  });
  it("starts weeks on Monday, including on a Sunday", () => {
    expect(weekOf("2026-12-30")).toEqual(["2026-12-28", "2026-12-29", "2026-12-30", "2026-12-31", "2027-01-01", "2027-01-02", "2027-01-03"]);
    expect(weekOf("2027-01-03")[0]).toBe("2026-12-28");
    expect(weekOf("2026-12-28")[0]).toBe("2026-12-28");
  });
  it("formats the day itself, whatever the server's zone", () => {
    expect(formatDay("2026-12-30", { weekday: "long" })).toBe("Wednesday");
  });
  it("lists each place once, by its current name", () => {
    const zones = allTimeZones();
    expect(zones).toContain("Asia/Kolkata");
    expect(zones).not.toContain("Asia/Calcutta");
    expect(new Set(zones).size).toBe(zones.length);
    expect(zones.every(isTimeZone)).toBe(true);
  });
  it("recognises real time zones only", () => {
    expect(isTimeZone("Asia/Kolkata")).toBe(true);
    expect(isTimeZone("Mars/Base")).toBe(false);
  });
});
