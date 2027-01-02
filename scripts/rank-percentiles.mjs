// Works out the lifts behind the Platinum, Diamond, Master and Legendary thresholds in src/features/ranks/config.ts from OpenPowerlifting data.
// Download and unzip https://openpowerlifting.gitlab.io/opl-csv/files/openpowerlifting-latest.zip outside this repository, then run:
// node scripts/rank-percentiles.mjs <path to the .csv file>
import { createReadStream } from "node:fs";
import { createInterface } from "node:readline";

const LIFTS = { squat: "Best3SquatKg", bench: "Best3BenchKg", deadlift: "Best3DeadliftKg" };
const REFERENCE = { M: 75, F: 60 };
const PERCENTILES = [10, 30, 60, 90, 95];
const POWER = 2 / 3;

const file = process.argv[2];
if (!file) throw new Error("Give the path to the OpenPowerlifting .csv file.");

let at = null;
/** Each person's best lift for their body weight. People are told apart by name, as the data does. */
const best = new Map();
for await (const line of createInterface({ input: createReadStream(file), crlfDelay: Infinity })) {
  // The file has no quoted fields, so a comma always ends one.
  const cells = line.split(",");
  if (!at) {
    at = Object.fromEntries(cells.map((name, index) => [name, index]));
    continue;
  }
  const [sex, age, body] = [cells[at.Sex], Number(cells[at.Age]), Number(cells[at.BodyweightKg])];
  if (cells[at.Tested] !== "Yes" || cells[at.Equipment] !== "Raw" || !(sex in REFERENCE) || ["DQ", "DD"].includes(cells[at.Place])) continue;
  if (!(age >= 18 && age < 40 && body >= 40 && body <= 180)) continue;
  for (const [lift, column] of Object.entries(LIFTS)) {
    const kg = Number(cells[at[column]]);
    if (!(kg > 0)) continue;
    const key = `${sex} ${lift} ${cells[at.Name]}`;
    const scaled = kg * (REFERENCE[sex] / body) ** POWER;
    if (!(best.get(key) >= scaled)) best.set(key, scaled);
  }
}

const groups = new Map();
for (const [key, kg] of best) {
  const name = key.split(" ", 2).join(" ");
  if (!groups.has(name)) groups.set(name, []);
  groups.get(name).push(kg);
}
for (const [name, list] of [...groups].sort()) {
  list.sort((a, b) => a - b);
  console.log(`${name} at ${REFERENCE[name[0]]} kg, ${list.length} people:`, PERCENTILES.map((percent) => `${percent}th ${list[Math.floor((percent / 100) * list.length)].toFixed(1)}`).join(", "));
}
