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
- **Engines are pure functions** with no database or interface code: `features/plan/engine.ts`, `adjust.ts`, `insert.ts` and `swaps.ts`, `features/exercises/difficulty.ts` and `search.ts`, `features/workout/session.ts`, `features/onboarding/steps.ts`.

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
2. Every set is stored on the phone first, then the whole workout is sent to `/api/workouts/[id]`. Sending it twice is safe. The newest `editedAt` wins.
3. Each request names the account that did the workout, so a phone shared by two people can't mix them up. Signing out sends what is waiting, then clears the phone.

## Exercises people add
Private rows in the same table (`ownerId`), checked by the same `exerciseSchema`, with the tier worked out by the same rubric. Plans, swaps and logs treat them like any other. Archiving hides one and swaps it out of upcoming workouts. Pictures and videos are kept in the database (`Upload`), so they are private and need no file storage. Pictures are redrawn on arrival, which removes hidden location data. Videos are stored as they are.

`ExerciseVisual` shows a live 3D figure, a strip, picture or video. Without any of these, or if a live figure can't be drawn and there is no strip, it shows a muscle map built from the exercise's muscles. The library's "No figure yet" filter lists what is missing.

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
- **A live figure:** see "Making an exercise live".
- **A strip:** put an 8-frame strip in `public/figures/exercises/<exercise id>.webp`, list it in `prisma/data/media.json` and `CREDITS.md`, run `node scripts/figures.mjs`, then seed.
- **The muscle map:** run `node scripts/muscle-map.mjs <folder of front and back renders>`. `muscle-map.tsx` says which layer shows each muscle.
- **Equipment, a muscle or a joint:** edit `features/exercises/catalog.ts`. Forms and checks read from it.
- **A goal type:** add it to `GOALS` in `features/plan/options.ts`, then its sessions in `templates.ts` and its wording in `engine.ts`. Type checks list what is missing.
- **An onboarding question:** add it to `steps.ts` (rules) and `questions.tsx` (screen). Answers saved before the change are checked again and re-asked if they no longer fit.

## Decisions
- **Better Auth instead of Auth.js**: Auth.js is now looked after by the Better Auth team, and password sign-in, account deletion and database rate limits are built in.
- **Prisma 7 and TypeScript 6** are pinned because Better Auth and the Next.js lint rules do not support the next major versions yet.
- **Native `<dialog>`, radio buttons and selects** instead of a component library: less to download, and phones handle them well.
- **Rate limits are stored in the database**, so they survive restarts. They rely on the visitor's address, so a host must set `x-forwarded-for` itself and not trust the visitor's own value.
- `APP_HOSTS` lists the addresses allowed to serve the app. Session cookies are marked secure when `APP_PROTOCOL` is `https`.
