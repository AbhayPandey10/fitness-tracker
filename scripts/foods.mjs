// Fills in the numbers in prisma/data/foods.txt from USDA FoodData Central (public domain) and checks every row.
// Usage: node scripts/foods.mjs <folder>   the folder holds sr/ and foundation/, each with food.csv and food_nutrient.csv
//        node scripts/foods.mjs            only checks
// The list itself says which record each food uses ("fdc:<id>"), so a number is never typed by hand.
// Rows marked "est:" keep their own numbers.
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const FILE = "prisma/data/foods.txt";
const ORIGINS = ["plant", "dairy", "egg", "fish", "shellfish", "meat", "honey"];
const ALLERGENS = ["milk", "egg", "peanut", "tree_nut", "soy", "gluten", "sesame", "fish", "shellfish", "mustard"];
/** An origin always brings its allergen. */
const ORIGIN_ALLERGEN = { dairy: "milk", egg: "egg", fish: "fish", shellfish: "shellfish" };
// FoodData Central nutrient ids. Newer records give energy as 2047 (general factors) in place of 1008.
const IDS = { kcal: ["1008", "2047", "2048"], protein: ["1003"], carbs: ["1005"], fat: ["1004", "1085"], fibre: ["1079"] };
const NAMES = Object.keys(IDS);

/** Plant foods whose record leaves fibre out because there is none. In any other plant food a gap is a mistake, not a zero. */
const NO_FIBRE = ["balsamic-vinegar"];

const cells = (line) => line.slice(1, -1).split('","');
const lines = readFileSync(FILE, "utf8").split(/\r?\n/);
const isRow = (line) => line.trim() !== "" && !line.startsWith("#");
const fields = (line) => line.split("|").map((part) => part.trim());

function loadRecords(folder, wanted) {
  const records = new Map();
  for (const set of ["sr", "foundation"]) {
    for (const line of readFileSync(join(folder, set, "food.csv"), "utf8").split(/\r?\n/)) {
      const [id, , description] = cells(line);
      if (wanted.has(id)) records.set(id, { description, amounts: {} });
    }
    for (const line of readFileSync(join(folder, set, "food_nutrient.csv"), "utf8").split(/\r?\n/)) {
      const [, id, nutrient, amount] = cells(line);
      if (wanted.has(id)) records.get(id).amounts[nutrient] = Number(amount);
    }
  }
  return records;
}

const problems = [];
const folder = process.argv[2];
if (folder) {
  const idOf = (line) => /^fdc:(\d+)$/.exec(fields(line)[12] ?? "")?.[1];
  const wanted = new Set(lines.filter(isRow).map(idOf).filter(Boolean));
  const records = loadRecords(folder, wanted);
  const filled = lines.map((line) => {
    const id = isRow(line) && idOf(line);
    if (!id) return line;
    const row = fields(line);
    const record = records.get(id);
    if (!record) {
      problems.push(`${row[0]}: no record ${id}`);
      return line;
    }
    if (process.argv.includes("--names")) console.log(`${row[0]} | ${row[1]} | ${record.description}`);
    NAMES.forEach((name, i) => {
      const found = IDS[name].find((n) => record.amounts[n] !== undefined);
      const fine = name === "fibre" && (!row[7].includes("plant") || NO_FIBRE.includes(row[0]));
      if (found === undefined && !fine) problems.push(`${row[0]}: record ${id} has no ${name}`);
      // Carbohydrate worked out by difference can come out just below zero.
      const value = Math.max(0, found === undefined ? 0 : record.amounts[found]);
      row[2 + i] = String(name === "kcal" ? Math.round(value) : Math.round(value * 10) / 10);
    });
    return row.join(" | ");
  });
  writeFileSync(FILE, filled.join("\n"));
  lines.splice(0, lines.length, ...filled);
}

const seen = new Set();
let count = 0;
let estimates = 0;
const energyGaps = [];
const cautious = [];
for (const line of lines.filter(isRow)) {
  const row = fields(line);
  const [id, name, kcal, protein, carbs, fat, fibre, origins, allergens, cost, unit, , source] = row;
  const problem = (text) => problems.push(`${id}: ${text}`);
  count++;
  if (row.length !== 13) problem(`${row.length} fields, not 13`);
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(id)) problem("id is not kebab-case");
  if (seen.has(id)) problem("id used twice");
  seen.add(id);
  if (!name) problem("no name");
  const numbers = [kcal, protein, carbs, fat, fibre].map(Number);
  if (row.slice(2, 7).some((n) => n === "") || numbers.some((n) => !(n >= 0))) problem("a number is missing");
  const [k, p, c, f, fi] = numbers;
  if (p + c + f > 101) problem("more than 100 g of nutrients in 100 g");
  if (fi > c + 0.1) problem("more fibre than carbohydrate");
  const from = origins === "-" ? [] : origins.split(",").map((o) => o.trim());
  const has = allergens === "-" ? [] : allergens.split(",").map((a) => a.trim());
  if (k > 0 && !from.length) problem("has energy but no origin");
  for (const o of from) if (!ORIGINS.includes(o)) problem(`unknown origin ${o}`);
  for (const a of has) if (!ALLERGENS.includes(a)) problem(`unknown allergen ${a}`);
  for (const o of from) if (ORIGIN_ALLERGEN[o] && !has.includes(ORIGIN_ALLERGEN[o])) problem(`${o} without its allergen`);
  const extra = Object.entries(ORIGIN_ALLERGEN).filter(([o, a]) => has.includes(a) && !from.includes(o));
  if (extra.length) cautious.push(`${name}: ${extra.map(([, a]) => a).join(", ")}`);
  if (!["1", "2", "3"].includes(cost)) problem("cost must be 1 to 3");
  if (unit !== "-" && !/^[a-z]+=\d+(\.\d+)?$/.test(unit)) problem(`unit "${unit}"`);
  if (source?.startsWith("est: ")) estimates++;
  else if (!/^fdc:\d+$/.test(source ?? "")) problem("no source");
  // Fruit, leaves and spices differ from these general factors, so gaps are listed for a person to judge.
  const worked = 4 * p + 4 * (c - fi) + 2 * fi + 9 * f;
  if (Math.abs(k - worked) > Math.max(5, 0.12 * k)) energyGaps.push(`${id}: ${k} kcal, ${Math.round(worked)} from its nutrients (${row.slice(3, 7).join("/")})`);
}

console.log(`${count} foods, ${estimates} of them estimates`);
console.log(`Allergens listed as a precaution, with no matching origin:\n  ${cautious.join("\n  ")}`);
if (energyGaps.length) console.log(`Energy more than 12% from its nutrients:\n  ${energyGaps.join("\n  ")}`);
if (problems.length) {
  console.error(`Problems:\n  ${problems.join("\n  ")}`);
  process.exit(1);
}
