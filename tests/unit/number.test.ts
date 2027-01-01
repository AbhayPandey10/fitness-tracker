import { describe, expect, it } from "vitest";
import { readNumber } from "@/lib/number";

describe("reading a typed number", () => {
  it.each([
    ["1,200", 1200], ["12,000", 12000], ["1,234,567", 1234567], ["1,200.5", 1200.5],
    ["12,5", 12.5], ["0,25", 0.25], ["0,250", 0.25], ["58,25", 58.25], ["58.5", 58.5], ["1200", 1200], ["1,2000", 1.2], [" 310 ", 310], ["0", 0],
  ])("reads %s as %s", (text, value) => expect(readNumber(text)).toBe(value));
  it("knows nothing from nonsense", () => {
    expect(readNumber("  ")).toBeNull();
    expect(readNumber("about 200")).toBeNaN();
    expect(readNumber("1,2,3")).toBeNaN();
  });
});
