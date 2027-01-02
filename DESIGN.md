# Design

Light is the Porcelain direction: bright, soft, physical. Dark is the Studio direction: near-black with the figure lit from the side. They are one product with the same layout, type and spacing. The studies are in `design/directions`.

Tokens live in `src/app/globals.css`. Use them by name; never write a raw colour in a component.

## Principles
1. Phone first. Design at 390 px, check 320 and 430, then widen.
2. One main thing per screen, one filled button (`pill`) at most.
3. The anatomy figure is the visual identity. Do not decorate around it.
4. Red means a working muscle. It never means brand, progress or decoration. Errors use the separate `danger` colour with words beside it.
5. Depth comes from light: a bright top edge and layered soft shadows. No coloured glows, no glass, no gradient text.

## Colour
| Token | Use |
| --- | --- |
| `page`, `card`, `well`, `raised` | Background, main surface, sunken or quiet surface, chosen option on a `well` |
| `ink`, `mute` | Main and secondary text, both at least 4.5:1 on their surfaces |
| `hair`, `field-edge` | Row dividers, input borders |
| `action`, `on-action` | The one main button and the current day: graphite in light, bone in dark |
| `danger` | Errors and permanent deletion |

## Type
Instrument Sans, one variable file. Headings 600 with tight tracking; body 17 px. Sizes: `note` 15, `body` 17, `title` 21, `heading` 34, `display` 44 to 84. Legal credits may use 12 px. Inputs are never under 16 px, or iPhones zoom in. Numbers that change in place use tabular figures.

## Difficulty tiers
Eight metals, each with its own cut, so shape alone tells them apart: `TierMark`. The name is always written beside it. No tier colour may come near the working-muscle red.

## Charts
One series in `action`, unselected bars in `bar-rest`, only the selected value labelled, and a text version for screen readers. Bars start at zero.

## Progress
- Order: a question about a mistyped number, this week, the calendar, records, sets for each muscle, body weight, workouts. Muscle ranks sit between records and muscles and load by themselves, so the page never waits for them. Only records and body weight are cards, so the page is not a stack of equal boxes.
- A line chart has one axis, a few round labels and the chosen value written above it. Touch or arrow keys choose a day, and the words change with it. One entry shows its number and says the line starts with the second. A long gap breaks the line.
- Body weight draws the trend as the line and single days as pale dots. Say "up about 0.1 kg a week", never good or bad.
- The calendar marks each kind of day by shape, not colour, and lists only the kinds that are in that month. A missed workout is "still open".
- A record shows the earlier best as a pale bar and the gain as a dark one. The gain growing once is the whole celebration. An estimated maximum always says so.
- A number that looks mistyped is asked about before the set is logged, with the likely number one tap away. The person has the last word.
- A harder exercise is an offer: now, next, and why. It changes the plan only after Apply.
- Progress photos say who can see them next to the button that adds one.
- The history of an exercise belongs to the Progress tab. Opened from a record, Back returns to the records.

## Ranks
- A rank is about a muscle, and difficulty is about an exercise. Ranks always say "Your rank"; where both could be meant, difficulty is written "Silver difficulty".
- `RankMark` sets the tier's cut in a metal setting with the division as a Roman numeral below. `TierMark` is the bare stone. The name is always written beside either.
- `RankMap` paints the approved figure without changing it. Muscles without a rank are striped, never just pale, and a key names every colour. Iron and silver have their own map colours (`--map-iron`, `--map-silver`), because the normal greys look alike over a drawn body.
- Each muscle opens to one next step, where the rank comes from, what was left out and how it changed. Unranked says what is missing.
- Say once per screen that ranks are an estimate for motivation. Never compare with other people.
- A new rank is shown once, after saving the workout: the badge settles and light crosses it. No confetti, and nothing during a set. With reduced motion it is simply there.
- Time off is not failure. A pause is offered in plain words, and a lower rank is "down after a break".
- Next to a weight, say which weight to type (`loadLabel`): short under the drum, a full sentence in the set editors.

## Workout player
Everything needed for the next set sits in the lower half of one screen that never scrolls: figure, target, two drums, one button. The drums are read from arm's length, so their numbers are the largest thing on the page. They can be dragged, tapped or typed into. Rest takes the place of the button's label and never blocks the next set. On short and sideways screens the figure shrinks first.

## The figure
A lean, athletic man drawn like an anatomy plate: near-white muscle, darker towards each edge, a crisp dark line of uneven weight between muscles, and tapered pen strokes that follow the real fibres. Knees and tendons are plain and pale. Working muscles are deep red with dark strokes and lighter crests; helpers are a pale red. He wears no clothes, so every muscle shows, and the hips are smooth and plain. The face and hair stay as they are.

Lines are sized from the screen pixel, so they stay fine and steady. After a change to the model or its look, raise the version in `figure/live.ts`, then run `scripts/figure-stills.mts` and `scripts/figure-pictures.mts` and raise the `?v=` beside the pictures they draw. Time it on a slow graphics chip, not a gaming one.

Every exercise that had a picture strip now has a live figure. The strips only stand in when a phone can't draw the figure. Exercises without either show the muscle map.

## Muscle map
Front and back views drawn from the live figure. Main muscles in full red, helpers at 45%. Lists show a close-up of the muscle instead of the whole body.

## Food
The day is one bar cut into its meals. Eaten meals are filled with `action`, the meal being chosen shows its size in `bar-rest`, and later meals are the empty recess. `DayBar` is the only food chart; no ring, no colour per nutrient, no pictures of food. Every part is named: the whole name where it fits, otherwise its first letter. A skipped meal stays empty.

- Order of size: energy left, then the next meal's name, then its energy, protein and minutes. Carbs, fat and fibre stay quiet.
- The next meal is the only raised meal, and its best match is already open, so logging takes one tap for the first option and two for any other. Everything before it, logged or not, is one line of small buttons. Only the line that just changed is shown whole, with Undo.
- The button that logs the next meal is in view at 390 x 664 and 390 x 844, before and after a log. Up to 940 px high (`snug`) the day's summary is compact, and up to 700 px (`short`) more so. The layout tests check this.
- For 700 ms after a save, taps on the next meal are ignored, because its button can appear under the same thumb. For the same reason Add in the food sheet ignores taps for the first 500 ms of a step.
- After logging, the page returns to the top, where the numbers move, the meal is ticked with Undo beside it, and the next meal has new options. Undo stays until the next change; nothing times out.
- Being over is stated plainly in `ink`, never in `danger`, with one kind sentence and no advice to eat less or move more.
- After a change the focus goes to the line that changed or the next meal, and the result is announced. Errors sit beside the button that caused them and go when their cause does.
- With text twice as large, facts, segments and drums stack instead of colliding.
- Rough numbers say "about". Portions use `Portion`, in the same recess as the drums.
- Names of foods are never cut off, because words such as "without egg" matter for safety.
- "Show other options" opens the food sheet: search, kinds of food as chips, then everyday foods in groups. Each row has the name and usual serving, its energy and protein on the right, and carbs and fat on a quiet line. The search field is not focused, so the keyboard stays shut. Going back returns to the same place in the list.
- "Other meal ideas" is the quiet control under the suggestions. It swaps them in place. A hidden meal leaves a line with Undo in its own place.
- Nothing chosen inside a meal moves the page: opening the sheet, swapping ideas, hiding and undoing keep the scroll, and a meal that opens keeps the tapped row under the thumb. Only logging, undoing a log and removing one return to the top.

### How food moves
- `morph.ts` runs every change of size: heights go from where they are now to where they will be in 340 ms, the old words leave in the first 130 ms and the new ones come in after 70 ms, so two texts are never readable on top of each other. A second tap starts from the current height.
- Parts are marked with `data-part` (which one) and `data-look` (what it shows). The leaving copy is `inert` and hidden from screen readers.
- Numbers roll in the direction they changed. A tick draws itself. A bought item keeps its place for 700 ms, then moves to Bought.
- Nothing waits for a movement to end, and nothing moves on first load. With reduced motion every change is immediate.

## Shape and space
Cards 32 px radius, controls 20 px, pills fully round. 16 px screen margin, 24 px inside cards, 16 px between cards. Touch targets at least 44 px, main buttons 60 px. Main actions sit in the lower half of the screen.

## Motion
Motion explains a change: where something came from, or where it went. It is calm and short. Nothing bounces, nothing arrives one after another, and nothing moves by itself.

| Token | Length | For |
| --- | --- | --- |
| `--quick` | 180 ms | Presses, colours, small things that come and go |
| `--move` | 280 ms | What opens, slides or is replaced |
| `--sheet` | 340 ms | Sheets |
| `--page-change` | 200 ms | Between pages, and from the loading blocks to the page |

`ease-settle` is for arriving, `ease-move` for what stays in view, `ease-sheet` for sheets. Lengths used by scripts are in `collapse.tsx` and must match.

| Piece | Use |
| --- | --- |
| `Collapse`, `Details` | Opens and closes by height. At most two at once |
| `Message` | A result or an error that appears and leaves |
| `Swap` | New words or a new list where the old ones were |
| `Fade` | A small control that comes and goes |
| `Sheet`, `Segmented`, `Drum` | Slide by themselves. A sheet can be dragged down by its top |
| `PageChange` | The old page fades over the new one, a little to the left when going deeper and to the right when coming back |
| `press`, `shift`, `arrive` | Classes for a press, a choice that changes colour, and something new |

- Move `transform` and `opacity`. Change height only for one or two things at once. Never animate blur.
- A tap always works at once. What is leaving can't be tapped, focused or read aloud, and it never delays what comes next.
- What is there when the page loads does not move. Everything is complete before scripts run.
- Never move, fade or scale a box with a live figure in it.
- Every movement can be turned around in the middle, from where it is.
- Going back with the phone's own gesture has the phone's movement, so the app adds none.
- With reduced motion every change is immediate.

## Patterns
- Floating bottom tab bar on phones, a rail on the left from 1024 px.
- Short tasks open in a bottom `Sheet`; long ones get a page.
- Empty screens say what will appear and why it is empty. No fake data or dead buttons.
- Forms let the browser hold the values and use `SubmitButton`, so slow connections do not lose typing.
- Live figures lower slowly, hold, press up faster and rest, so the movement also teaches the tempo. The camera never follows them. Tap pauses, dragging sideways turns.
- On short screens the Today and setup cards shrink the figure first, so the main button stays above the tab bar.
- Pages opened from another page put the back button above the heading.
- A number never stands alone: "10, 10 reps", not "10, 10".
- Wherever a figure appears, show `AnatomyCredit`.

## Writing
Plain, short, specific. Say what happened and what to do next. No exclamation marks or slogans in the app.
