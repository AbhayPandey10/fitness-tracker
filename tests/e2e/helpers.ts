import { randomInt, randomUUID } from "node:crypto";
import { test as base, expect, type Page } from "@playwright/test";
import type { Bundle, Session } from "@/features/workout/types";

/** Each test arrives from its own address, so the sign-in rate limit stays on without tests blocking each other. */
export const test = base.extend({
  extraHTTPHeaders: async ({}, provide) => {
    await provide({ "x-forwarded-for": `10.${randomInt(256)}.${randomInt(256)}.${randomInt(1, 255)}` });
  },
});
export { expect };

export const PASSWORD = "correct horse battery";
export const newEmail = () => `test-${randomUUID()}@example.com`;

export async function signUp(page: Page, email = newEmail()) {
  await page.goto("/sign-up");
  await page.getByLabel("Name").fill("Sam");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page).toHaveURL(/\/onboarding\/you$/);
  await page.goto("/today");
  return email;
}

const heading = (page: Page, name: string) => expect(page.getByRole("heading", { level: 1, name })).toBeVisible();

/** Answers every step as a made-up person called Sam. `look` runs on each step before moving on. */
export async function onboard(page: Page, look: (step: string) => Promise<void> = async () => {}) {
  const next = () => page.getByRole("button", { name: "Continue" }).tap();
  const pick = (name: string) => page.getByLabel(name, { exact: true }).check();
  await page.goto("/onboarding");
  await heading(page, "About you");
  await page.getByLabel("Age").fill("19");
  await page.locator("[name=heightCm]").fill("170");
  await page.locator("[name=weightKg]").fill("58");
  await pick("Male");
  await look("you");
  await next();
  await heading(page, "Where you are now");
  await pick("Slim with belly fat");
  await look("shape");
  await next();
  await heading(page, "Where you want to go");
  await page.getByRole("radio", { name: "Lean V-shape" }).check();
  await pick("Shoulders");
  await pick("Back");
  await look("goal");
  await next();
  await heading(page, "Your starting point");
  await page.getByRole("radio", { name: "New to it" }).check();
  await page.getByRole("radio", { name: "Lightly active" }).check();
  await look("level");
  await next();
  await heading(page, "Your training week");
  for (const day of ["Monday", "Tuesday", "Thursday", "Friday"]) await pick(day);
  await pick("45 min");
  await look("week");
  await next();
  await heading(page, "Where you train");
  await pick("At home");
  for (const item of ["Resistance band", "Door anchor", "Backpack to load", "Sturdy chair", "Heavy table"]) await page.locator("[name=home]").and(page.getByLabel(item, { exact: true })).check();
  await page.getByLabel("Band resistances in kg").fill("25");
  await look("place");
  await next();
  await heading(page, "Anything to work around?");
  await page.getByLabel("Search exercises to avoid").fill("burp");
  await page.getByRole("button", { name: "Burpee" }).tap();
  await look("limits");
  await next();
  await heading(page, "What you eat");
  await page.getByRole("radio", { name: "Vegetarian" }).check();
  await pick("No eggs");
  await look("food");
  await next();
  await heading(page, "How you like to eat");
  await pick("North Indian");
  await pick("20 min");
  await pick("Medium");
  await look("meals");
  await page.getByRole("button", { name: "Build my plan" }).tap();
  await expect(page).toHaveURL(/\/plan\/ready$/);
  await heading(page, "Sam, it’s ready.");
}

export async function signIn(page: Page, email: string, password = PASSWORD) {
  await page.goto("/sign-in");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
}

export const dayBefore = (days: number) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(Date.now() - days * 86_400_000);

/** The first planned workout, whatever day the tests run on. */
export async function firstWorkout(page: Page) {
  await page.goto("/today");
  await page.getByRole("link", { name: "See the exercises" }).tap();
  const path = (await page.getByRole("link", { name: /Start workout|Do it today/ }).getAttribute("href"))!;
  const bundle = (await (await page.request.get(`/api/workouts/plan/${path.split("=").at(-1)}`)).json()) as Bundle;
  return { path, bundle };
}

/** A weight the person has for it, because numbers for other equipment are changed to what is there. */
export const usualLoad = (item: Bundle["exercises"][number]) => item.owned[0] ?? 10;

/** Sends an earlier workout the way the phone does. Every exercise gets the lowest reps and a weight the person has. */
export async function trainedBefore(page: Page, bundle: Bundle, days: number, { top = false, loadKg }: { /** Every set at the top of its range */ top?: boolean; /** An odd weight for some exercises */ loadKg?: (index: number) => number | undefined } = {}) {
  const day = dayBefore(days), at = (minute: number) => new Date(Date.parse(`${day}T06:00:00Z`) + minute * 60_000).toISOString();
  const session: Session = {
    id: randomUUID(), plannedKey: null, day, title: bundle.title, location: bundle.location, status: "completed", notes: "", startedAt: at(0), finishedAt: at(40), editedAt: at(41),
    exercises: bundle.exercises.map((item, index) => ({
      exerciseId: item.exerciseId, name: item.name, loadType: item.loadType, timed: item.timed, perSide: item.perSide, targetSets: item.sets, low: item.low, high: item.high, restSec: item.restSec, inReserve: item.inReserve,
      sets: Array.from({ length: item.sets }, (_, set) => ({ amount: top ? item.high : item.low, loadKg: item.loadType === "bodyweight" ? null : loadKg?.(index) ?? usualLoad(item), inReserve: 2, doneAt: at(index * 5 + set) })),
    })),
  };
  const response = await page.request.put(`/api/workouts/${session.id}`, { data: session, headers: { "X-Owner": bundle.owner } });
  expect(response.ok(), await response.text()).toBe(true);
  return session;
}
