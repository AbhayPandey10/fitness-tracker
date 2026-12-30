import { describe, expect, it } from "vitest";
import { profileSchema } from "@/features/settings/schema";

const valid = { name: "Sam", units: "METRIC", timeZone: "Europe/London" };

describe("profile settings", () => {
  it("accepts valid details and trims the name", () => {
    expect(profileSchema.parse({ ...valid, name: "  Sam " }).name).toBe("Sam");
  });
  it.each([{ name: "   " }, { name: "x".repeat(61) }, { units: "STONES" }, { timeZone: "Mars/Base" }, { timeZone: "" }])("rejects %o", (change) => {
    expect(profileSchema.safeParse({ ...valid, ...change }).success).toBe(false);
  });
  it("stores the current name of a renamed time zone", () => {
    expect(profileSchema.parse({ ...valid, timeZone: "Asia/Calcutta" }).timeZone).toBe("Asia/Kolkata");
  });
  it("ignores fields a person must not set", () => {
    expect(profileSchema.parse({ ...valid, userId: "someone-else" })).not.toHaveProperty("userId");
  });
});
