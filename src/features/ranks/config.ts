import type { MuscleGroup } from "@/features/exercises/catalog";

/**
 * Every number behind "Your rank", in one place. Ranks are estimates for motivation, not medical or competition standards.
 * Approved by the owner as version 1. Raise RANKS_VERSION whenever a number, a rule or the shape of the result changes: everyone's ranks and
 * history are then worked out again from their logs. Ask the owner first if the levels themselves change.
 */
export const RANKS_VERSION = 1;

/** Where numbers come from. Only sources that were opened and read are listed. */
export const SOURCES = {
  opl: { title: "OpenPowerlifting data, file of 2026-12-26", url: "https://openpowerlifting.gitlab.io/opl-csv/", licence: "Public domain", use: "Our own percentiles: best lift of each person aged 18 to 39 in drug-tested meets without supportive equipment, scaled to one body weight. 151,653 to 188,995 men and 71,290 to 80,265 women for each lift" },
  scaling: { title: "Marković and Sekulić 2006, Modeling the influence of body size on weightlifting and powerlifting performance", url: "https://pubmed.ncbi.nlm.nih.gov/17058532/", licence: "Abstract read, fact cited", use: "Men's powerlifting results follow body weight to the power of about two thirds" },
  scalingLarge: { title: "Montenegro and others 2026, An allometric large-scale analysis of elite powerlifting", url: "https://pubmed.ncbi.nlm.nih.gov/42422363/", licence: "Abstract read, fact cited", use: "Found lower powers, 0.55 for men and 0.50 for women, so two thirds slightly favours lighter people" },
  reps: { title: "Nuzzo and others 2024, Maximal number of repetitions at percentages of the one repetition maximum", url: "https://pmc.ncbi.nlm.nih.gov/articles/PMC10933212/", licence: "CC BY 4.0", use: "People differ more as reps rise (spread of 2.5 reps at 80%, 4.4 at 60%), and the relation is similar for both sexes" },
  sexGap: { title: "Nuzzo and Pinto 2025, Sex differences in upper- and lower-limb muscle strength", url: "https://pmc.ncbi.nlm.nih.gov/articles/PMC11971925/", licence: "CC BY-NC-ND, facts cited", use: "Women have about 50 to 60% of men's upper-body strength and 60 to 70% of lower-body strength" },
  pull: { title: "Johnson and others 2009, Relationship of lat-pull repetitions and pull-ups", url: "https://pubmed.ncbi.nlm.nih.gov/19387371/", licence: "Abstract read, facts cited", use: "Best single pull-up with added weight: 1.16 times body weight in college men, 0.73 in women. Lat pulldown: 0.93 and 0.55" },
  pushUp: { title: "Wurm and others, Kinetic analysis of several variations of push-ups", url: "https://ojs.ub.uni-konstanz.de/cpa/article/view/4457/4146", licence: "Read, facts cited", use: "Share of body weight on the hands: 0.64 in a push-up, 0.49 on the knees, 0.41 to 0.55 with hands raised, 0.70 to 0.74 with feet raised" },
  pushSex: { title: "Mier and others 2014, Differences between men and women in percentage of body weight supported during push-up exercise", url: "https://digitalcommons.wku.edu/ijes/vol7/iss2/7", licence: "Abstract page read, facts cited", use: "Share of body weight on the hands, held still: 67.0% for men and 65.1% for women at the top, 74.6 and 70.3% at the bottom. Highest push while moving: 97.7 and 80.0%" },
  army: { title: "US Army, Army Fitness Test scoring scales, June 2025", url: "https://www.army.mil/e2/downloads/rv7/aft/AFT_Scoring_Scales_250601.pdf", licence: "US government work", use: "Hand-release push-ups for the same points at age 22 to 26: 61 and 50, 49 and 34 for men and women" },
  plank: { title: "Strand and others 2014, Norms for an isometric muscle endurance test", url: "https://pmc.ncbi.nlm.nih.gov/articles/PMC4096102/", licence: "CC BY 3.0", use: "Plank times of 471 students: 10th, 50th and 90th of 100 are 62, 110 and 201 s for men, and 35, 72 and 142 s for women" },
  heel: { title: "Hébert-Losier and others 2017, normative values for the standing heel-rise test", url: "https://pubmed.ncbi.nlm.nih.gov/28886865/", licence: "Abstract read, facts cited", use: "Single-leg heel raises: middle value 24 for men and 21 for women" },
  bands: { title: "Uchida and others 2016, Thera-Band elastic band tension", url: "https://pmc.ncbi.nlm.nih.gov/articles/PMC4868225/", licence: "CC BY-NC-ND, facts cited", use: "Measured tension at double length was 10 to 42% below the maker's numbers" },
  years: { title: "Steele and others 2023, Long-term time-course of strength adaptation", url: "https://pubmed.ncbi.nlm.nih.gov/35591809/", licence: "Abstract read, facts cited", use: "14,690 people training once a week gained about 30 to 50% in the first year and little after 1 to 2 years" },
  breaks: { title: "McMaster and others 2013, development, retention and decay rates of strength", url: "https://pubmed.ncbi.nlm.nih.gov/23529287/", licence: "Abstract read, facts cited", use: "In elite rugby and American football players, strength holds for about 3 weeks without training and falls faster after 5 to 16 weeks" },
} as const;
export type Source = keyof typeof SOURCES | "ours";

export type RankSex = "MALE" | "FEMALE";
/** Thresholds are written for these body weights and scaled to everyone else. */
export const REFERENCE_KG: Record<RankSex, number> = { MALE: 75, FEMALE: 60 };
/** Strength grows with muscle cross-section, about body weight to the power of two thirds. Our own fits of the public data gave 0.45 to 0.75. */
export const BODY_POWER = 2 / 3;

/**
 * Estimated one-rep max in kg needed to enter Bronze, Silver, Gold, Platinum, Diamond, Master and Legendary.
 * Iron starts at nothing. Body weight counts as part of the lift for back and calves.
 *
 * Chest, quads, glutes and hamstrings: Platinum, Diamond, Master and Legendary are the 10th, 30th, 60th and 90th of 100 lifters in the
 * public powerlifting data. Bronze, Silver and Gold are ours, at 50, 70 and 86% of Platinum.
 * Everything else is ours. Back and calves are set so the average student (pull-ups) and the middle adult (calf raises) in the studies
 * named land in Silver, for both sexes.
 */
type Row = readonly [number, number, number, number, number, number, number];
export const THRESHOLDS: Record<MuscleGroup, { lift: string; source: readonly Source[]; MALE: Row; FEMALE: Row }> = {
  chest: { lift: "barbell bench press", source: ["opl", "ours"], MALE: [46, 64.5, 79, 91.8, 108.5, 125.5, 149.3], FEMALE: [20.5, 29, 35.5, 41.3, 50.4, 61.2, 78.6] },
  quads: { lift: "barbell back squat", source: ["opl", "ours"], MALE: [68.5, 96, 118, 137.1, 162, 186.6, 220], FEMALE: [38, 53, 65, 75.6, 93.2, 111.7, 137.6] },
  glutes: { lift: "deadlift", source: ["opl", "ours"], MALE: [81, 113.5, 139.5, 162.4, 187.7, 213.1, 247.6], FEMALE: [47, 65.5, 80.5, 93.7, 111.9, 131.5, 159.1] },
  hamstrings: { lift: "deadlift", source: ["opl", "ours"], MALE: [81, 113.5, 139.5, 162.4, 187.7, 213.1, 247.6], FEMALE: [47, 65.5, 80.5, 93.7, 111.9, 131.5, 159.1] },
  back: { lift: "pull-up, body weight included", source: ["ours", "pull"], MALE: [62, 80, 92, 105, 119, 133, 150], FEMALE: [30, 39, 46, 55, 66, 79, 95] },
  shoulders: { lift: "standing barbell press", source: ["ours"], MALE: [28.5, 40, 49, 57, 67, 78, 92], FEMALE: [13, 18, 22, 25.5, 31, 38, 49] },
  triceps: { lift: "close-grip bench press", source: ["ours"], MALE: [41.5, 58, 71.5, 83, 97.5, 113, 134], FEMALE: [18.5, 26, 32, 37, 45.5, 55, 71] },
  biceps: { lift: "barbell curl", source: ["ours"], MALE: [19.5, 27.5, 33.5, 39, 47, 56, 68], FEMALE: [8.5, 12, 14.5, 17, 22, 27, 35] },
  forearms: { lift: "carry, both hands together", source: ["ours"], MALE: [61.5, 86, 106, 123, 148, 173, 205], FEMALE: [31, 43.5, 53.5, 62, 76, 92, 112] },
  core: { lift: "kneeling cable crunch", source: ["ours"], MALE: [40, 56, 69, 80, 95, 110, 130], FEMALE: [23.5, 33, 40.5, 47, 57, 68, 82] },
  calves: { lift: "standing calf raise on both feet, body weight included", source: ["ours", "heel"], MALE: [180, 225, 265, 300, 330, 360, 400], FEMALE: [139, 174, 205, 232, 256, 280, 310] },
};

/** Reps and holds on ladders are written for men. Women need this share, as in the published plank times (0.65 to 0.71). */
export const LADDER_SHARE: Record<RankSex, number> = { MALE: 1, FEMALE: 0.7 };

/**
 * Share of a bodyweight press that counts for women. Ours. The load on the hands is nearly the same share for both sexes (65 against 67%),
 * but with that alone 10 push-ups would already be Platinum, because bench press results of women who compete are low next to their push-ups.
 * This puts 10 push-ups at the start of Gold. In the US Army's 2025 test, women also need about 30% fewer push-ups than men for the same points.
 */
export const PUSH_WOMEN = 0.78;
/** The same for rows under a bar or table, so women and men reach a tier with about as much effort. Ours. */
export const ROW_WOMEN = 0.8;

/** Years of steady training, two to four times a week, until most people reach each tier. Our estimates; the simulation in the tests stays inside them. */
export const TIER_YEARS: readonly (readonly [number, number | null])[] = [[0, 0.1], [0, 0.25], [0.5, 1], [1, 2], [2, 4], [5, 8], [8, null], [10, null]];

export const RULES = {
  /** Workouts for a muscle before it gets a rank */
  sessions: 3,
  /** How many of the best recent results are averaged */
  results: 3,
  recentDays: 84,
  /** A result counts for at most this much more than the lowest of the three, so one lucky set moves a rank by a third of a division */
  mostAbove: 1 / 3,
  /** A helper muscle gets the exercise's level less this many tiers, for one of the three results at most */
  helperLoss: 2,
  /** The most a result from a band or a machine can show: Gold I. Another gym's machine or another band can feel very different. */
  lowSureMost: 3.99,
  /** Days without training a muscle before its current rank starts to fall */
  breakDays: 56,
  /** After that, one division is lost in this many days, up to `breakMost` tiers in one break */
  daysPerDivision: 28,
  breakMost: 2,
  /** Full credit up to 12 reps, and less for each one up to 30 */
  fullReps: 12,
  mostReps: 30,
  /** Each rep above 12 adds one part in this many. Moving your own body tells more at high reps than a light weight does. */
  highReps: { weight: 90, body: 50 },
  secondsPerRep: 3,
} as const;

/**
 * How well an exercise can be compared. Low: bands, cables and machines, which differ between makers and gyms, and raises and small
 * isolation moves, where a little swing changes a lot.
 */
export type Sure = "high" | "medium" | "low";
/**
 * Most exercises: kg = (body x body weight + load x (logged load + bar)) x reps factor - minus x body weight, then times the group's factor in `of`.
 * `load` is 2 or more when the weight of one dumbbell moves with one in each hand, or when one limb does the work of two.
 * Exercises no load describes well: a ladder of reps or seconds, and the level each one shows (1 is Bronze, 7 is Legendary).
 */
type Share = { body?: number; load?: number; minus?: number; /** Kg of the bar that is lifted but not typed */ bar?: number; /** Share of `body` that counts for women */ women?: number; steps?: undefined };
export type Rating = { sure: Sure; source: Source; of: Partial<Record<MuscleGroup, number>> } & (Share | { steps: readonly (readonly [number, number])[] });

type Of = Rating["of"];
const lift = (load: number, of: Of, sure: Sure = "medium", source: Source = "ours", bar?: number): Rating => ({ load, of, sure, source, ...(bar && { bar }) });
const own = (body: number, of: Of, load = 0, minus = 0, sure: Sure = "medium", source: Source = "ours"): Rating => ({ body, load, minus, of, sure, source });
const ladder = (steps: readonly (readonly [number, number])[], of: Of, sure: Sure = "medium", source: Source = "ours"): Rating => ({ steps, of, sure, source });
/** Push-ups, dips and handstand push-ups */
const push = (body: number, of: Of, load = 0, sure: Sure = "medium", source: Source = "ours"): Rating => ({ body, load, women: PUSH_WOMEN, of, sure, source });
/** Rows under a table or bar, and lowering from a pull-up */
const row = (body: number): Rating => ({ body, women: ROW_WOMEN, of: BACK, sure: "medium", source: "ours" });
/** Bands pull about a quarter less than their label. */
const BAND = 0.75;
/** Half of a 20 kg bar is lifted when its other end stays on the floor. */
const BAR_END = 10;
/** A squat moves most of the body as well as the weight; thresholds count only the weight. */
const SQUAT = 0.88;
const PRESS = { chest: 1, triceps: 0.9 };
/** Push-ups give a little less than the same load on a bench, because 30 of them are far more common than the bench press they would equal. */
const FLOOR = { chest: 0.92, triceps: 0.83 };
const LEGS = { quads: 1, glutes: 1.1 };
const HIPS = { hamstrings: 1, glutes: 1 };
const CHEST = { chest: 1 }, SHOULDERS = { shoulders: 1 }, TRICEPS = { triceps: 1 }, BACK = { back: 1 }, BICEPS = { biceps: 1 }, FOREARMS = { forearms: 1 };
const CORE = { core: 1 }, QUADS = { quads: 1 }, GLUTES = { glutes: 1 }, HAMS = { hamstrings: 1 }, CALVES = { calves: 1 };

/** Factors are ours unless a source is named. */
export const RATINGS: Record<string, Rating> = {
  // Chest
  "wall-push-up": push(0.2, { chest: 0.92 }),
  "incline-push-up": push(0.48, FLOOR, 0, "medium", "pushUp"),
  "knee-push-up": push(0.49, FLOOR, 0, "medium", "pushUp"),
  "push-up": push(0.64, FLOOR, 0, "medium", "pushUp"),
  "band-push-up": push(0.64, FLOOR, 0.9 * BAND, "low"),
  "feet-raised-push-up": push(0.72, { chest: 0.92, shoulders: 0.55 }, 0, "medium", "pushUp"),
  "backpack-push-up": push(0.64, FLOOR, 0.85, "medium", "pushUp"),
  "archer-push-up": push(0.97, FLOOR),
  "one-arm-push-up": push(1.4, FLOOR),
  "deficit-push-up": push(0.68, { chest: 0.92 }),
  "dumbbell-floor-press": lift(2.2, PRESS),
  "dumbbell-bench-press": lift(2.3, CHEST),
  "incline-dumbbell-press": lift(2.6, CHEST),
  "barbell-bench-press": lift(1, CHEST, "high", "opl"),
  "incline-barbell-press": lift(1.2, CHEST),
  "machine-chest-press": lift(0.85, CHEST, "low"),
  "smith-incline-press": lift(1.15, CHEST, "low"),
  "cable-chest-press": lift(0.8, CHEST, "low"),
  "band-chest-press": lift(BAND, CHEST, "low", "bands"),
  "chest-dip": push(0.82, { chest: 1, triceps: 1 }),
  "dumbbell-fly": lift(3.4, CHEST, "low"),
  "cable-fly": lift(3.2, CHEST, "low"),
  "low-cable-fly": lift(3.9, CHEST, "low"),
  "pec-deck-fly": lift(0.9, CHEST, "low"),
  "band-fly": lift(3.2 * BAND, CHEST, "low", "bands"),
  // Triceps
  "close-grip-bench-press": lift(1, TRICEPS, "high"),
  "close-grip-push-up": push(0.6, { triceps: 0.9, chest: 0.92 }),
  "bench-dip": push(0.45, TRICEPS),
  "parallel-bar-dip": push(0.82, TRICEPS),
  "band-overhead-triceps": lift(1.6 * BAND, TRICEPS, "low", "bands"),
  "band-pushdown": lift(1.4 * BAND, TRICEPS, "low", "bands"),
  "cable-pushdown": lift(1.4, TRICEPS, "low"),
  "cable-overhead-triceps": lift(1.6, TRICEPS, "low"),
  "dumbbell-overhead-triceps": lift(2, TRICEPS),
  "skull-crusher": lift(1.55, TRICEPS),
  "dumbbell-skull-crusher": lift(3.3, TRICEPS),
  "dumbbell-kickback": lift(4.5, TRICEPS, "low"),
  "bodyweight-skull-crusher": push(0.65, TRICEPS),
  // Shoulders
  "pike-push-up": push(0.36, SHOULDERS),
  "raised-pike-push-up": push(0.52, SHOULDERS),
  "wall-handstand-hold": ladder([[15, 2], [40, 3.4], [60, 4], [90, 4.6]], SHOULDERS),
  "handstand-push-up": push(0.74, SHOULDERS),
  "band-overhead-press": lift(BAND, SHOULDERS, "low", "bands"),
  "dumbbell-shoulder-press": lift(2.2, SHOULDERS),
  "standing-dumbbell-press": lift(2.3, SHOULDERS),
  "arnold-press": lift(2.5, SHOULDERS),
  "barbell-overhead-press": lift(1, SHOULDERS, "high"),
  "machine-shoulder-press": lift(0.75, SHOULDERS, "low"),
  "landmine-press": lift(1.05, { shoulders: 1, chest: 1.3 }, "low", "ours", BAR_END),
  "kettlebell-press": lift(2.2, SHOULDERS),
  "band-lateral-raise": lift(2.7 * BAND, SHOULDERS, "low", "bands"),
  "dumbbell-lateral-raise": lift(2.7, SHOULDERS, "low"),
  "cable-lateral-raise": lift(3.1, SHOULDERS, "low"),
  "lying-side-raise": lift(3.8, SHOULDERS, "low"),
  "band-front-raise": lift(1.9 * BAND, SHOULDERS, "low", "bands"),
  "dumbbell-front-raise": lift(2.6, SHOULDERS, "low"),
  "band-face-pull": lift(1 * BAND, { shoulders: 1, back: 1.5 }, "low", "bands"),
  "band-pull-apart": lift(1.7 * BAND, { shoulders: 1, back: 1.5 }, "low", "bands"),
  "cable-face-pull": lift(1, { shoulders: 1, back: 1.5 }, "low"),
  "rear-delt-fly": lift(3, SHOULDERS, "low"),
  "reverse-pec-deck": lift(0.75, SHOULDERS, "low"),
  "prone-y-raise": ladder([[10, 0.5], [20, 1.3]], SHOULDERS),
  "reverse-snow-angel": ladder([[10, 0.6], [20, 1.4]], SHOULDERS),
  // Back
  "inverted-row-bent": row(0.42),
  "table-row": row(0.6),
  "feet-raised-table-row": row(0.68),
  "bar-inverted-row": row(0.6),
  "backpack-row": lift(1.8, BACK),
  "band-row": lift(1.2 * BAND, BACK, "low", "bands"),
  "standing-band-row": lift(1.2 * BAND, BACK, "low", "bands"),
  "dumbbell-row": lift(1.8, BACK),
  "chest-supported-row": lift(2.5, BACK),
  "barbell-row": lift(1.2, BACK, "high"),
  // Bars, handles and angles differ, and the chest and legs can help a lot.
  "t-bar-row": lift(1, BACK, "low", "ours", BAR_END),
  "cable-row": lift(1.2, BACK, "low"),
  "machine-row": lift(1.1, BACK, "low"),
  "kettlebell-row": lift(1.8, BACK),
  "renegade-row": lift(2, BACK, "low"),
  "towel-door-row": own(0.35, BACK, 0, 0, "low"),
  "superman-row": ladder([[12, 0.4], [30, 1]], BACK),
  "dead-hang": ladder([[30, 1], [60, 2], [90, 3], [120, 4]], FOREARMS),
  "kneeling-band-pulldown": lift(1.25 * BAND, BACK, "low", "bands"),
  // The full label counts as help, so a weak band never earns extra.
  "band-assisted-pull-up": own(1, BACK, -1, 0, "low"),
  "negative-pull-up": row(0.75),
  "pull-up": own(1, BACK, 0, 0, "high", "pull"),
  "chin-up": own(1, { back: 1, biceps: 0.38 }, 0, 0, "high"),
  "weighted-pull-up": own(1, BACK, 1, 0, "high", "pull"),
  "archer-pull-up": own(1.35, BACK),
  "muscle-up": own(1.4, { back: 1, triceps: 0.75 }),
  "one-arm-chin-up": own(1.75, { back: 1, biceps: 0.38 }),
  "lat-pulldown": lift(1.25, BACK, "low", "pull"),
  "close-grip-pulldown": lift(1.25, BACK, "low", "pull"),
  "single-arm-pulldown": lift(2.1, BACK, "low"),
  "machine-assisted-pull-up": own(1, BACK, -1, 0, "low"),
  "straight-arm-band-pulldown": lift(1.9 * BAND, BACK, "low", "bands"),
  "straight-arm-cable-pulldown": lift(1.9, BACK, "low"),
  "dumbbell-pullover": lift(2, BACK, "low"),
  "front-lever-tuck": ladder([[8, 3.5], [20, 4.8], [30, 5.3]], BACK),
  "front-lever": ladder([[3, 5.3], [10, 6.5], [15, 7], [20, 7.5]], BACK),
  "dumbbell-shrug": lift(1.4, BACK, "low"),
  "barbell-shrug": lift(0.7, BACK, "low"),
  "band-shrug": lift(0.7 * BAND, BACK, "low", "bands"),
  "back-extension": ladder([[10, 1], [20, 2], [30, 2.6]], { back: 1, glutes: 1 }),
  "superman-hold": ladder([[15, 0.4], [60, 1.2]], BACK),
  // Biceps and forearms
  "band-curl": lift(BAND, BICEPS, "low", "bands"),
  "backpack-curl": lift(1, BICEPS),
  "dumbbell-curl": lift(1.9, BICEPS),
  "hammer-curl": lift(1.75, { biceps: 1, forearms: 3 }),
  "incline-dumbbell-curl": lift(2.2, BICEPS),
  "concentration-curl": lift(2.1, BICEPS),
  "barbell-curl": lift(1, BICEPS, "high"),
  "cable-curl": lift(0.75, BICEPS, "low"),
  "preacher-curl": lift(2.1, BICEPS),
  "wrist-curl": lift(4, FOREARMS, "low"),
  "reverse-wrist-curl": lift(5.5, FOREARMS, "low"),
  "band-wrist-curl": lift(2.2 * BAND, FOREARMS, "low", "bands"),
  "towel-wring": ladder([[20, 0.3], [60, 1]], FOREARMS),
  "reverse-curl": lift(1.2, { biceps: 1, forearms: 3 }, "low"),
  "farmer-carry": lift(2, FOREARMS),
  // Quads, and squats that count for glutes too
  "chair-squat": own(0.8, LEGS, 0, SQUAT),
  "bodyweight-squat": own(SQUAT, LEGS, 0, SQUAT),
  "backpack-squat": own(SQUAT, LEGS, 1, SQUAT),
  "tempo-squat": own(0.95, LEGS, 0, SQUAT),
  "band-squat": own(SQUAT, LEGS, BAND, SQUAT, "low", "bands"),
  "goblet-squat": own(SQUAT, LEGS, 1, SQUAT),
  "pause-goblet-squat": own(SQUAT, LEGS, 1.1, SQUAT),
  "barbell-back-squat": lift(1, LEGS, "high", "opl"),
  "barbell-front-squat": lift(1.2, QUADS),
  "smith-squat": lift(1, LEGS, "low"),
  "hack-squat": lift(0.7, QUADS, "low"),
  "leg-press": lift(0.32, LEGS, "low"),
  "wall-sit": ladder([[30, 0.5], [60, 1], [120, 2], [180, 2.6]], QUADS),
  "sissy-squat": ladder([[6, 2], [15, 3.3], [25, 4]], QUADS),
  "shrimp-squat": own(2 * SQUAT, LEGS, 0, SQUAT),
  "assisted-pistol-squat": own(1.35, LEGS, 0, SQUAT),
  "pistol-squat": own(2 * SQUAT, LEGS, 0, SQUAT),
  "split-squat": own(0.92, LEGS, 0, SQUAT),
  "reverse-lunge": own(0.95, LEGS, 0, SQUAT),
  "backpack-reverse-lunge": own(0.95, LEGS, 1.5, SQUAT),
  "dumbbell-reverse-lunge": own(0.95, LEGS, 3, SQUAT),
  "walking-lunge": own(0.95, LEGS, 0, SQUAT),
  "bulgarian-split-squat": own(1, LEGS, 0, SQUAT),
  "weighted-bulgarian-split-squat": own(1, LEGS, 1.55, SQUAT),
  "step-up": own(0.95, LEGS, 0, SQUAT),
  "dumbbell-step-up": own(0.95, LEGS, 3, SQUAT),
  "lateral-lunge": own(0.95, QUADS, 0, SQUAT),
  "curtsy-lunge": own(0.95, { glutes: 1.1 }, 0, SQUAT),
  "smith-split-squat": own(0.95, LEGS, 1.5, SQUAT, "low"),
  "reverse-nordic": ladder([[6, 1.5], [15, 2.8], [25, 3.5]], QUADS),
  "leg-extension": lift(0.95, QUADS, "low"),
  "band-leg-extension": lift(1.9 * BAND, QUADS, "low", "bands"),
  "spanish-squat": ladder([[10, 0.8], [25, 1.7]], QUADS, "low"),
  "hip-adduction-machine": lift(0.9, QUADS, "low"),
  "side-lying-adduction": ladder([[15, 0.4], [30, 0.9]], QUADS),
  "copenhagen-plank": ladder([[10, 1.5], [30, 2.8], [60, 4]], QUADS),
  // Hamstrings and glutes
  "backpack-rdl": lift(1.2, HIPS),
  "band-rdl": lift(1.2 * BAND, HIPS, "low", "bands"),
  "good-morning": ladder([[20, 0.4], [40, 0.9]], HIPS),
  "single-leg-rdl": ladder([[10, 1], [20, 1.7]], HIPS),
  "dumbbell-rdl": lift(2.4, HIPS),
  // Balance stops people long before strength does, so it counts about as much as one dumbbell in each hand on two legs.
  "dumbbell-single-leg-rdl": own(0.6, HIPS, 0.9),
  "barbell-rdl": lift(1.2, HIPS, "high"),
  deadlift: lift(1, HIPS, "high", "opl"),
  "sumo-deadlift": lift(1, GLUTES, "high", "opl"),
  "kettlebell-deadlift": lift(1, HIPS),
  "kettlebell-swing": lift(2.2, HIPS, "low"),
  "cable-pull-through": lift(1.2, HIPS, "low"),
  "glute-bridge": ladder([[20, 0.5], [50, 1.2]], GLUTES),
  "single-leg-glute-bridge": ladder([[10, 1], [25, 2]], HIPS),
  "band-glute-bridge": own(0.5, GLUTES, 0.8 * BAND, 0, "low", "bands"),
  "backpack-hip-thrust": own(0.5, GLUTES, 0.8),
  "single-leg-hip-thrust": ladder([[8, 1.3], [20, 2.5], [30, 3]], GLUTES),
  "barbell-hip-thrust": lift(0.8, GLUTES, "high"),
  "smith-hip-thrust": lift(0.75, GLUTES, "low"),
  "cable-kickback": lift(3, GLUTES, "low"),
  "quadruped-kickback": ladder([[20, 0.4], [40, 0.8]], GLUTES),
  "frog-pump": ladder([[20, 0.4], [50, 0.9]], GLUTES),
  clamshell: ladder([[20, 0.3], [40, 0.6]], GLUTES),
  "side-lying-leg-raise": ladder([[20, 0.5], [40, 1]], GLUTES),
  "band-lateral-walk": lift(3.5 * BAND, GLUTES, "low", "bands"),
  "hip-abduction-machine": lift(1, GLUTES, "low"),
  "towel-slide-out": ladder([[8, 1], [15, 1.6]], HAMS),
  "towel-hamstring-curl": ladder([[6, 1.4], [12, 2.2], [20, 3]], HAMS),
  "single-leg-towel-curl": ladder([[4, 3], [10, 4], [20, 5.2]], HAMS),
  "nordic-curl": ladder([[1, 4], [3, 4.7], [6, 5.7], [10, 6.5], [14, 7], [17, 7.5]], HAMS),
  "nordic-negative": ladder([[3, 2.5], [6, 3.4], [12, 4]], HAMS),
  "lying-leg-curl": lift(1.75, HAMS, "low"),
  "seated-leg-curl": lift(1.55, HAMS, "low"),
  "band-leg-curl": lift(3.2 * BAND, HAMS, "low", "bands"),
  "dumbbell-leg-curl": lift(3.2, HAMS, "low"),
  // Calves
  "calf-raise": own(1, CALVES),
  "single-leg-calf-raise": own(2, CALVES, 0, 0, "high", "heel"),
  "backpack-calf-raise": own(2, CALVES, 2),
  "seated-calf-raise": lift(2.5, CALVES, "low"),
  "machine-calf-raise": own(1, CALVES, 1, 0, "low"),
  "leg-press-calf-raise": lift(1, CALVES, "low"),
  "tibialis-raise": ladder([[20, 0.4], [40, 0.9]], CALVES),
  // Core
  "dead-bug-legs": ladder([[10, 0.5], [20, 1]], CORE),
  "dead-bug": ladder([[10, 0.8], [20, 1.5]], CORE),
  "bird-dog": ladder([[10, 0.4], [20, 0.9]], { core: 1, back: 1 }),
  "knee-plank": ladder([[30, 0.4], [60, 1]], CORE),
  plank: ladder([[62, 1], [110, 2], [201, 3], [240, 3.3]], CORE, "high", "plank"),
  "plank-leg-lift": ladder([[20, 1], [60, 2.3], [120, 3.3]], CORE),
  "hollow-hold-tucked": ladder([[20, 0.8], [60, 2]], CORE),
  "hollow-hold": ladder([[20, 1.3], [45, 2.6], [90, 4]], CORE),
  "ab-wheel-kneeling": ladder([[5, 1.7], [12, 3], [25, 4.3]], CORE),
  "ab-wheel-standing": ladder([[3, 4.7], [8, 6], [12, 7], [15, 7.5]], CORE),
  "l-sit-tuck": ladder([[10, 1.5], [30, 2.8], [60, 3.8]], CORE),
  "l-sit": ladder([[10, 3], [20, 4], [30, 5], [45, 6], [60, 7], [75, 7.5]], CORE),
  crunch: ladder([[20, 0.6], [50, 1.5]], CORE),
  "reverse-crunch": ladder([[15, 0.8], [40, 2]], CORE),
  "bicycle-crunch": ladder([[15, 0.8], [40, 2]], CORE),
  "lying-leg-raise": ladder([[8, 1], [20, 2.2], [40, 3.2]], CORE),
  "v-up": ladder([[6, 1.5], [20, 3], [35, 4]], CORE),
  "hanging-knee-raise": ladder([[8, 1.5], [20, 3], [30, 3.7]], CORE),
  "hanging-leg-raise": ladder([[3, 2.3], [12, 4], [20, 5], [25, 5.5]], CORE),
  "toes-to-bar": ladder([[3, 3.5], [8, 4.5], [15, 5.5], [25, 6.5]], CORE),
  "cable-crunch": lift(1, CORE, "low"),
  "band-crunch": lift(BAND, CORE, "low", "bands"),
  "dragon-flag": ladder([[3, 5], [8, 6.3], [12, 7], [15, 7.5]], CORE),
  "side-plank-knee": ladder([[30, 0.7], [60, 1.4]], CORE),
  "side-plank": ladder([[30, 1], [60, 2], [120, 3.3]], CORE),
  "side-plank-leg-lift": ladder([[20, 2], [45, 3.2], [75, 4]], { core: 1, glutes: 1 }),
  "suitcase-hold": lift(1.3, CORE, "low"),
  "pallof-press-band": lift(1.6 * BAND, CORE, "low", "bands"),
  "pallof-press-cable": lift(1.6, CORE, "low"),
  "cable-woodchop": lift(1.5, CORE, "low"),
  "russian-twist": ladder([[20, 0.8], [40, 1.5]], CORE),
};

/** Logged and useful, but the numbers don't show strength. */
export const NOT_RATED: Record<string, string> = {
  "bottle-lateral-raise": "the weight of the bottles isn't logged",
  "towel-curl": "your own leg makes the resistance, so it can't be measured",
  "jump-squat": "it trains speed more than strength",
  "mountain-climber": "it trains fitness more than strength",
  "bear-crawl": "it trains fitness more than strength",
  burpee: "it trains fitness more than strength",
};
