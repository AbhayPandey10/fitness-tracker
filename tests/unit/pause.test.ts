import { describe, expect, it } from "vitest";
import { isPaused, lastAllowed, overlaps, pausedSpans, pauseOn, settled, streakSpans, type Pause } from "@/features/pause/pause";
import { addDays } from "@/lib/days";

const DAY = "2030-03-04";
const after = (days: number) => addDays(DAY, days);
const open: Pause = { id: "a", reason: "ill", from: DAY, to: null, entered: DAY };

describe("a pause", () => {
  it("stays open until someone trains again, and then ends the day before", () => {
    expect(settled(open, [addDays(DAY, -3), DAY], after(5)).to).toBeNull();
    expect(settled(open, [after(9), after(6)], after(20)).to).toBe(after(5));
    // A workout on the first day came before it.
    expect(pausedSpans([open], [DAY], after(4))).toEqual([{ from: DAY, to: after(4) }]);
    expect(settled(open, [after(9)], after(4)).to).toBeNull();
  });
  it("with a last day ends then, or at the next workout if that comes first", () => {
    const trip = { ...open, to: after(10) };
    expect(settled(trip, [after(12)], after(20))).toEqual(trip);
    expect(settled(trip, [after(3)], after(20)).to).toBe(after(2));
    expect(settled(trip, [after(3)], after(2)).to).toBe(after(10));
    expect(pauseOn([trip], after(10))).toEqual(trip);
    expect(pauseOn([trip], after(11))).toBeNull();
  });
  it("can't be left open forever", () => {
    expect(settled(open, [], after(179)).to).toBeNull();
    expect(settled(open, [], after(400)).to).toBe(after(179));
    expect(settled(open, [after(300)], after(400)).to).toBe(lastAllowed(DAY));
  });
  it("covers its first and last day, and nothing before it starts", () => {
    const spans = [{ from: DAY, to: after(2) }];
    expect([-1, 0, 2, 3].map((days) => isPaused(spans, after(days)))).toEqual([false, true, true, false]);
    expect(pausedSpans([{ ...open, from: after(5) }], [], DAY)).toEqual([]);
  });
  it("counts for the streak from two weeks before it was added", () => {
    const late = { ...open, to: after(40), entered: after(50) };
    expect(streakSpans([late], [], after(60))).toEqual([{ from: after(36), to: after(40) }]);
    expect(streakSpans([{ ...late, entered: after(60) }], [], after(60))).toEqual([]);
    expect(streakSpans([{ ...late, entered: after(5) }], [], after(60))).toEqual([{ from: DAY, to: after(40) }]);
    expect(pausedSpans([late], [], after(60))).toEqual([{ from: DAY, to: after(40) }]);
  });
  it("notices shared days", () => {
    expect(overlaps({ from: DAY, to: after(3) }, { from: after(3), to: after(5) })).toBe(true);
    expect(overlaps({ from: DAY, to: after(3) }, { from: after(4), to: null })).toBe(false);
    expect(overlaps(open, { from: after(100), to: after(101) })).toBe(true);
  });
});
