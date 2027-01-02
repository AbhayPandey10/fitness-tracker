import { toShown, unitName, type Units } from "@/lib/units";
import type { ChartPoint } from "./line-chart";
import type { Body } from "./types";

/** Weight as points for the chart. The trend is the line, because single days jump around. */
export function weightPoints({ entries, trend }: Body, units: Units): ChartPoint[] {
  const smooth = new Map(trend.map(({ day, kg }) => [day, kg]));
  return entries.flatMap(({ day, weightKg }) => {
    if (weightKg === null) return [];
    const kg = smooth.get(day);
    return [{ day, value: toShown(weightKg, units), trend: kg === undefined ? null : toShown(kg, units), text: `${toShown(weightKg, units)} ${unitName(units)}`, ...(kg !== undefined && { more: `trend ${Math.round(toShown(kg, units) * 10) / 10}` }) }];
  }).sort((a, b) => a.day.localeCompare(b.day));
}

/** Plain words for the direction. Neither way is called good or bad. */
export function paceText({ perWeekKg }: Body, units: Units) {
  if (perWeekKg === null) return null;
  const change = Math.round(toShown(Math.abs(perWeekKg), units) * 10) / 10;
  return change < 0.1 ? "Steady over the last four weeks." : `${perWeekKg > 0 ? "Up" : "Down"} about ${change} ${unitName(units)} a week over the last four weeks.`;
}
