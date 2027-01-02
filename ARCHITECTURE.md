# Architecture

Next.js (App Router), TypeScript, Tailwind, PostgreSQL through Prisma, Better Auth.

```
prisma/            schema, migrations, starter data (data/) and its loader (seed.ts)
public/sw.js       service worker: static files, the offline page and the empty workout page
scripts/           local database, icons, figures, muscle map, secret scan
src/app/           pages and routes; (app)/ holds everything behind sign-in
src/components/    shared interface parts
src/features/      one folder per feature: its form, actions and validation
src/lib/           database, sign-in, days, theme, settings
tests/unit, e2e    Vitest, and Playwright in Chromium and WebKit
design/            research and design studies, not part of the app
```

## Rules
- **Every private page, action and route calls `requireUser` or `getUser` itself** (`src/lib/session.ts`). A layout check alone is not protection. Queries always filter by the signed-in user's id.
- **Validate on the server** with the feature's Zod schema, whatever the form already checked.
- **Days are text** (`2026-12-30`) worked out in the person's time zone, never the server's (`src/lib/days.ts`). Moments in time are stored as timestamps.
- **Private data is never cached** by the service worker.
- `src/lib/auth.ts` and `db.ts` start on first use, so building needs no secrets.

- **Planned and completed training are separate.** A `PlanVersion` is never edited; any change saves a new version, and the highest number is current. `PlannedWorkout.key` stays the same through every version, so links and logs keep pointing at the right workout. Logs copy what they need, so plan and exercise changes cannot alter history.
- **Engines are pure functions** with no database or interface code: `features/plan/engine.ts`, `adjust.ts`, `insert.ts` and `swaps.ts`, `features/exercises/difficulty.ts` and `search.ts`, `features/workout/session.ts`, `features/onboarding/steps.ts`, for progress `progression.ts`, `offers.ts`, `typos.ts`, `records.ts`, `safeguard.ts`, `streak.ts`, `calendar.ts`, `volume.ts` and `trend.ts` in `features/progress`, `ranks.ts` and `strength.ts` in `features/ranks`, `pause.ts` in `features/pause`, `load-label.ts` in `features/exercises`, and for food `targets.ts`, `filter.ts`, `portion.ts`, `slots.ts`, `remaining.ts`, `rank.ts`, `review.ts`, `effective.ts` and `parse.ts` in `features/diet`.

## How plans are made
1. `templates.ts` turns days and goal into sessions, each a list of slots (a muscle group and preferred movements).
2. `engine.ts` spreads sessions so the same muscles rest between days, then fills each slot from the whole library. Equipment, sore joints, avoided exercises and the highest difficulty for the person's level are hard rules; everything else is scored.
3. Later phases step up to harder versions, add sets, and leave fewer reps in reserve. Weeks 4 and 8 are recovery weeks. Time and weekly limits are applied last.
4. The same answers always give the same plan. Raise `ENGINE_VERSION` when the rules change.

## How a plan changes
Every change goes through `revisePlan` in `save.ts`, which locks the person's row, copies the newest version and saves the result as the next one. Undo saves the version before as a new one.

When someone changes their answers (`features/onboarding/apply.ts`), nothing happens until they have seen the effect and applied it. `suggestMode` picks the smallest change that works:
- **none:** food and details that don't affect training.
- **adjust:** equipment, sore areas, avoided exercises, time or days. Only upcoming workouts that no longer fit are changed.
- **rebuild:** goal, level or priorities. Upcoming workouts are chosen again from the current week.
- **restart:** only when asked. A new plan from week 1.

Past and logged workouts are never touched by any of them.

## How workouts are logged
1. The player (`/workout?key=...`) is an empty static page. It reads the workout from the phone's own database (`features/workout/store.ts`), so it opens and works without a connection.
2. Every set is stored on the phone first, then the whole workout is sent to `/api/workouts/[id]`. Sending it twice is safe. The newest `editedAt` wins. An older copy gets the newer one back, and the phone puts both together (`mergeSessions`) and sends that, so no set is lost. That also means a set deleted on one device can come back from a copy another device hadn't sent yet. An open player takes the merged workout over (`MERGED`). Stamp changes with `stampAfter`, because a phone's clock may be slow.
3. Each request names the account that did the workout, so a phone shared by two people can't mix them up. Signing out sends what is waiting, then clears the phone.

## How the next workout gets its numbers
In `src/features/progress`. `progression.ts` reads the last eight workouts with an exercise in each place and returns a load and amount for every set, with one short reason that must be true. Nothing is stored: the same logs always give the same numbers, so correcting a log corrects them.

1. **Order of the rules:** a long break, a recovery week, numbers waiting for an answer, a weight that isn't in this place, a new range in the plan, two hard workouts, one hard or shortened workout, the way back after a break, the top of the range, and otherwise one more rep on the lowest sets.
2. **More load** needs the top of the range on every planned set, and no set rated as the most they could do. A missing rating counts as fine. Sets before a swap don't count as the whole exercise (`plannedSets`). The step is the smallest on the weight drum, or the next weight the person owns. If that step is large, more reps come first, up to 1.5 times the range. If even that isn't enough, the load never goes up by itself.
3. **Less** needs two hard workouts in a row with the same load. Hard means under the range while something lighter exists, or nothing left. A workout that beat the one before, or that ended early with plenty left, isn't hard.
4. **Breaks:** after 21, 35 and 70 days without an exercise it starts at 90, 80 and 70%, then goes halfway back each time. Training something else meanwhile doesn't change that. Only something the person usually does every few weeks, while training other things, keeps its numbers. Nothing ever goes up after three weeks away. Work at another range, at home or in a recovery week doesn't hide a break: the first time back at the same kind of workout is still eased, for up to six weeks. If the last eased start went well, a break no longer than that one starts there again, so break after break doesn't bring the load down to nothing. That only holds if nothing since then was under the range or had nothing left, and never for more reps than the newest workout shows.
5. **Whenever it gets lighter**, the load is worked out from the reps of last time and the reps asked for now, and stays clearly under what the person could do. In another place it uses the closest weight there that isn't harder. If everything there is harder, it starts carefully, as the first time. If it is far too heavy, `sets` is empty and the reason asks for a swap.
6. **Loads work in different directions.** For machines and bands that help (`isHelp`), less is harder. Steps for squats and similar count part of the body's weight. Where people type only the plates (T-bar row, landmine press) or only added weight (weighted pull-up, backpack push-up), `unlogged.ts` adds the bar or the body with the ranks' own numbers, so 0 kg is a real load.
7. **Another exercise is only offered** (`offers.ts`): after two workouts at the top with no load left to add, or two under the range with nothing lighter. It follows the ladder, equipment, injuries and level. Accepting goes through `swapPlanned`, so it is a new plan version that can be undone. "Not now" holds for four weeks.
8. **Home and gym:** an exercise with a load goes on from the last time in the same place, so light weights at home don't pull the gym down. Newer work in the other place only counts here when it was clearly more. Breaks count training in either place. The first time somewhere, it starts carefully from the other place. After three weeks without it there, the numbers stay the same once.
9. **Two ranges:** an exercise planned at 4 to 6 and at 8 to 12 goes on from the last time at the same range, for up to 20 days. Only without one are the numbers worked out from the other range.
10. **The last check** (`safeguard.ts`) looks at every suggestion and knows nothing about the rules above. Only weights in this place, no more than recent sets allow, one step at most, and nothing harder after a workout with nothing left in that place, at any range, or the first time back after three weeks away. That first time, only the newest normal workout says how much is possible. `progression-lives.test.ts` trains hundreds of made-up people for months, with breaks and bad spells. `progression-safe.test.ts` tests it with its own sums for random people. Keep both free of rules from `progression.ts`.
11. **Offline:** `getBundle` puts all of this on the phone, with lighter starts for later days (`later`) in case it stays offline through a break. Read it with `suggestionFor`.

**Likely typing mistakes** (`typos.ts`) are compared with the person's own history, or with body weight when there is none. The phone asks at once. The server checks again when a workout is saved, and sets `SetLog.doubt`. Such a set stays out of records, suggestions and ranks until it is confirmed or corrected, so **every query that compares performance must use `COUNTED`**, or `counts` in pure code. Raise `TYPO_RULES` when the rules change, and every workout is checked again on the next visit. A workout is also checked again when `editedAt` is later than `checkedEdit`, because older versions of the app save without checking. An answer only checks the open questions about the same exercise again.

## How progress is counted
- **Records** are worked out from the logs each time, never stored. The first time with an exercise is a starting point, not a record. The one-rep maximum is always an estimate, from sets of 1 to 12.
- **Streak:** a week counts when something was done and no planned workout was left open. Done on another day, cut short and skipped are all fine. Recovery weeks, weeks that were only skipped, and a week or two without a plan or a workout don't end it. After three such weeks it starts again, and the best one stays. A missed workout can be caught up for four days first. Days in a pause are neutral (see below).
- **Weekly sets** count main muscles fully and helpers half, as the plan does.
- **Body weight** is smoothed over about a week. A weight more than 10% from its neighbours is shown but left out of the line. Food targets need at least one weight, so the last one can't be deleted.
- **Progress photos** (`photos.ts`, `ProgressPhoto`) are for people aged 18 or over, checked on every request. They are drawn again on arrival, which drops place, time and camera details, kept in the database and sent with `no-store`. Uploads and deletes from other websites are refused (`lib/same-origin.ts`).

## How ranks work
"Your rank" is for a muscle group and comes from logged workouts only. "Difficulty" belongs to an exercise. They share tier names and nothing else.
- **The levels and rules** are in `features/ranks/config.ts`, approved by the owner. Ask before changing them, and raise `RANKS_VERSION` with any change. The sources are in `SOURCES` there and in CREDITS.md.
- **One set** becomes kg on the group's reference lift (`RATINGS`), which becomes a level from 0 to 8 for the person's sex and the body weight of that day (`strength.ts`). Exercises no weight describes well use a ladder of reps or seconds. Bands, cables, machines and small raises stop at Gold I. Exercises people add don't count.
- **A rank** (`ranks.ts`) is the average of the three best days of the last 12 weeks. It needs three days with that muscle and a body weight. A current rank only falls after eight weeks without training the muscle. Recovery weeks and pauses never lower it. Each lost division is dated on the day it was lost.
- **Nothing is counted up as it happens.** `queries.ts` works everything out from all finished workouts, so an edited or deleted workout also corrects the history and the highest rank. The result is stored in `RankState` with a fingerprint of everything it came from. Each read compares it, so **no code has to report a change**: a saved, edited or deleted workout, an answer about a typing mistake, a weigh-in, a pause, the setup, the plan, a changed number in the config or a new day. Saving a workout does no rank work.
- **The next step is the workout advice**, word for word, from `suggest` through `loadCards`, for the next planned workout with that exercise. Ranks only choose the exercise and add which division it leads towards, or say why more of it won't (machines and bands stop at Gold I). Never work out weights or reps in `features/ranks`. Under 18 it never mentions more weight or offers a loaded exercise.
- **Ranks are an extra.** Pages and the export use `ranksOrNull` and work without them.
- **Only the server writes ranks.** `RankState` is written in one place, from the logs. No action or route accepts a rank, and the coach only reads them.
- **New rules** rewrite the history too. `rulesSince` is the day that happened, so the screen can say so.
- **What weight to type** (`features/exercises/load-label.ts`) must mean the same as `RATINGS`: one dumbbell, the total, the bar with its plates, only the plates for landmine and T-bar moves (the ranks add 10 kg for the lifted end of the bar), the number on the machine, only the added weight, the help, or the label of the band. Workouts logged before the labels existed are read the same way, because nothing shows how they were typed. `load-label.test.ts` checks that every shared exercise with a weight has a label.

## Pauses
A pause (`TrainingPause`, `features/pause`) is time off for being ill, hurt or away. It is neutral: a planned workout on such a day doesn't end a streak, full weeks off don't count as weeks without a plan, and ranks don't treat it as a break. Coming back still starts lighter. It ends the day before the next finished workout, also when its last day is later, and no pause counts for more than 180 days. For the streak it reaches back at most 14 days before the day it was added (`streakSpans`). Use `getPauses` or `pausedSpans`, not the stored row, because the row doesn't know it has ended.

## Exercises people add
Private rows in the same table (`ownerId`), checked by the same `exerciseSchema`, with the tier worked out by the same rubric. Plans, swaps and logs treat them like any other. Archiving hides one and swaps it out of upcoming workouts. Pictures and videos are kept in the database (`Upload`), so they are private and need no file storage. Pictures are redrawn on arrival, which removes hidden location data. Videos are stored as they are.

`ExerciseVisual` shows a live 3D figure, a strip, picture or video. Without any of these, or if a live figure can't be drawn and there is no strip, it shows a muscle map built from the exercise's muscles. The library's "No figure yet" filter lists what is missing.

## How food works
In `src/features/diet`. The engine files are pure; `server.ts`, `queries.ts` and `actions.ts` are the only ones that use the database. `queries.ts` reads rules, targets and logs once per page with React's `cache`; changes read inside their own transaction.

1. **Targets** (`targets.ts`): energy at rest by Mifflin-St Jeor, times daily activity and training days, plus or minus a change for the goal. `floorKcal` is the lower limit for everything, reviews included: no deficit under 18 or under a BMI of 20, never below energy at rest or 1,500 kcal (men) and 1,200 (women), at most 20% below what the person uses and 0.7% of body weight a week.
2. **History:** a `DailyTarget` counts from its day on, so new targets never change earlier days. They are made with the plan, when an answer that affects energy changes, or on the first visit for older accounts. The row also keeps the answers and the day it was decided from, inside `working`. Logs copy the name and exact numbers of what was eaten; they are rounded only when read.
   - **Fitted when read** (`effective.ts`): a row holds only what setup, answers or an accepted review decided. `effectiveTargets` takes that row and the weigh-ins since then, lifts the energy to `floorKcal` if the weight of that day needs it, and holds it at maintenance once the target weight is reached, until a weigh-in is more than 1.5 kg or 3% of body weight away from it, whichever is larger. Someone who drops below a BMI of 20 gets no deficit until they are above 20.7. A line in the working says why. None of this is stored, so correcting a weight corrects the targets, whatever happened in between.
   - **Corrected weights:** if the weight a setup or answers row was worked out from is corrected, the row is worked out again. The same happens when the weight has moved more than 10% from it, for a typing mistake or a real change. An accepted review keeps its number. An earlier day can change only when a weight of that day or before is added, corrected or removed. Rows from before the answers were kept use today's answers.
3. **What is left** (`remaining.ts`): anything over or under is shared by the meals still to come. Each stays between 60 and 150% of its normal size, however the day went. A skipped meal is only half made up for. The screens show the same number through `aim`, never one of their own. Missing protein is made up mostly at the next meal.
4. **Suggestions** (`rank.ts`): `filter.ts` removes what the person can't or won't eat, then the rest is scored by fit, variety over two weeks, favourites, cuisines, time and cost. Meals over twice the chosen cooking time, and `ahead` meals (hours of soaking or chilling) for the current day, are left out while at least four others remain. The same input always gives the same options. Reasons must be true, appear once on a page while another true one exists, and never mention "today" on other days.
5. **Review** (`review.ts`): after 14 days with at least four weigh-ins, a trend that differs from the plan suggests a change of up to 150 kcal, and never raises energy more than 25% above what the person uses or their planned energy, whichever is larger. Beyond that it suggests a doctor. Nothing changes until the person says yes. Saying no copies the same row to today, which starts another two weeks. Messages use the person's own units.

- **Allergies use `allergens`, diets use `origins`.** Allergens include what shop versions often contain, so bread lists milk. Origins say what the usual version is made from. A food with energy but no origin is never suggested.
- `logMeal` checks the filter again on the server. Foods and quick entries can always be logged, because an honest log is safer than a missing one; the search says when something conflicts. The list of common foods (`common.ts`) is for browsing, so it leaves out everything that conflicts or is disliked, "You often have" included. Foods a person typed in aren't in it, because nobody has checked what they contain.
- Two identical logs within ten seconds count as one, so a double tap is harmless.
- `snack` is always the afternoon, `snack-2` the morning and `snack-3` the evening, so old logs keep their meaning when someone changes how many meals they eat.

## The live figure
In `src/features/exercises/figure`. One shared model, posed by short descriptions and drawn on the phone.

| File | What it does |
| --- | --- |
| `live.ts` | Which exercises are live, and the model's file names. The only part ordinary pages load. |
| `moves.ts`, `moves/` | The movements, in `legs`, `push`, `pull` and `core`. Loaded with the drawing code, only when a figure appears. |
| `rig.ts` | Turns a pose into the place of every bone. Pure maths, tested in `tests/unit/figure.test.ts`. |
| `props.ts`, `props/` | Equipment, described as data in each movement. Each piece is built once and used again; bands and cables only move their points. |
| `timing.ts` | How far along a movement is at a moment, and how strongly its muscles glow. |
| `body.ts`, `stage.ts` | The model and its full surface; the light, camera, timing and drawing. |
| `lean.ts` | The same surface for phones. **Change the look in both `body.ts` and `lean.ts`.** |
| `ahead.ts` | Guesses a few degrees ahead of a moving finger, to make up for the time a picture takes. The guess is always given back. |
| `../live-figure.tsx` | Loading, touch, and falling back. |

- **There is one stage for the whole app**, because phones allow few drawing surfaces. It moves to the newest figure, and any other figure shows its still until tapped.
- **Phones draw less.** A mid-range phone needed 64 ms a picture for the full surface and about 11 ms for this one. Touch screens get about 18,000 triangles instead of the full model's, with a third in the face and about 2,300 in the hands. A whole scene stays under 22,000, which the tests check. Light and colour are worked out once per point, and each pixel only draws the lines. No body part shades another, and the floor shadow is a 64 by 64 grid of blobs worked out from the bones.
- **At most two pictures wait for the graphics chip.** More would only show older ones, and the figure would trail the finger.
- **Test speed on a real phone.** A laptop hides the cost, even with its slow chip.
- **It draws only while seen**, and slow phones get less sharpness, then the strip. Slow computers lose the shadow in between. Nothing changes in the middle of a drag.
- **If the phone takes the drawing surface back**, a new stage is made. Three quick losses in a row bring the strip.
- **Offline:** the Today screen stores the model, code and stills for the next workout's live exercises and the swaps the player offers. Raise `MODEL` or `STILLS` in `live.ts` whenever those files change, or phones keep the old files.
- `scripts/figure-model.mjs` shrinks the full model, and `npx tsx scripts/figure-stills.mts` draws the stills that show while it loads.

### Making an exercise live
1. Add the movement to `moves/legs.ts`, `push.ts`, `pull.ts` or `core.ts`. It can be tested and drawn before it is live. Units are decimetres: x is the person's left, y up, z forward. Hands and feet given for the left are mirrored unless there is an `R` value. `Pose`, `Paths` and `Move` explain each field.
2. A movement has two poses and a `tempo`. A hold, such as a plank, has one pose and none, and only breathes. `swap` mirrors every second repetition, and its first pose must look the same both ways.
3. Name equipment in `props`, as listed in `props.ts`. Closed hands use `G`, the middle of the grip, and the fingers close to fit.
4. Run `npx vitest run tests/unit/figure.test.ts`. It checks every movement for reach, sliding feet, jumps, the floor, equipment going through the body, hands leaving what they hold, and the triangle limit. If a check is wrong for one movement, excuse only that one in `tests/unit/allow/`, with the reason.
5. Look at it from the front, both sides and the back, at the start, middle and end. Equipment must never hide the working muscle.
6. Add its id to `LIVE` in `live.ts`, then run `npx tsx scripts/figure-stills.mts <id>` and `npx tsx scripts/figure-pictures.mts --lists <id>`. If those pictures existed before, raise `STILLS` in `live.ts` and the `?v=` in `exercise-thumb.tsx`.

Not supported: turning the hips sideways apart from the chest.

### Removing old strips later
Each live exercise adds two stills of about 42 KB together. A strip is about 112 KB, and every built-in exercise with a strip is live now, but `keep-ready.tsx` still stores the strips of planned exercises because they are the fallback. Before a strip can go:
- `ExerciseThumb` and `ExerciseFigure` must stop finding the small and large pictures through the strip's address.
- `setup-card.tsx` must stop naming the pull-up strip.
- Its line in `prisma/data/media.json` and `CREDITS.md` must go, then seed again. `scripts/figures.mjs` reads the folder.
- A figure that can't be drawn will then show the muscle map, so decide whether a still should come first.

## How to add things
- **An exercise:** add a row to `prisma/data/exercises-upper.txt` or `-lower.txt`, run `npm run check`, then `npm run db:seed`. Difficulty, load type and tier are worked out from the row.
- **A food:** add a row to `prisma/data/foods.txt`, whose first lines explain the fields. Allergens are safety data: when unsure, include one. Run `npm run check`, then `npm run db:seed`.
- **A meal:** add a block to a file in `prisma/data/meals`, using ids from `foods.txt`. Nutrients, diet and allergy facts are worked out from the ingredients. Then check and seed. Removing a food or meal from the files archives it, and old logs keep it.
- **A live figure:** see "Making an exercise live".
- **A strip:** put an 8-frame strip in `public/figures/exercises/<exercise id>.webp`, list it in `prisma/data/media.json` and `CREDITS.md`, run `node scripts/figures.mjs`, then seed.
- **The muscle map:** run `node scripts/muscle-map.mjs <folder of front and back renders>`. `muscle-map.tsx` says which layer shows each muscle.
- **Equipment, a muscle or a joint:** edit `features/exercises/catalog.ts`. Forms and checks read from it.
- **A goal type:** add it to `GOALS` in `features/plan/options.ts`, then its sessions in `templates.ts` and its wording in `engine.ts`. For food, add its energy change to `goalChange` and its protein to `PROTEIN` in `features/diet/targets.ts`. Type checks list what is missing.
- **An onboarding question:** add it to `steps.ts` (rules) and `questions.tsx` (screen). Answers saved before the change are checked again and re-asked if they no longer fit.

## Decisions
- **Better Auth instead of Auth.js**: Auth.js is now looked after by the Better Auth team, and password sign-in, account deletion and database rate limits are built in.
- **Prisma 7 and TypeScript 6** are pinned because Better Auth and the Next.js lint rules do not support the next major versions yet.
- **Native `<dialog>`, radio buttons and selects** instead of a component library: less to download, and phones handle them well.
- **Page changes use a faded copy of the old page** (`components/page-change.tsx`) instead of React's `ViewTransition`, which crashed WebKit in our tests. Only the theme switch uses the browser's own view transition. Every `template.tsx` exists for this.
- **Rate limits are stored in the database**, so they survive restarts. They rely on the visitor's address, so a host must set `x-forwarded-for` itself and not trust the visitor's own value.
- `APP_HOSTS` lists the addresses allowed to serve the app. Session cookies are marked secure when `APP_PROTOCOL` is `https`.
