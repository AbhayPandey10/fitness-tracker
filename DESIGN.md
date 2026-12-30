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

## Workout player
Everything needed for the next set sits in the lower half of one screen that never scrolls: figure, target, two drums, one button. The drums are read from arm's length, so their numbers are the largest thing on the page. They can be dragged, tapped or typed into. Rest takes the place of the button's label and never blocks the next set. On short and sideways screens the figure shrinks first.

## Muscle map
Front and back views in the same style as the figures. Main muscles in full red, helpers at 45%. Lists show a close-up of the muscle instead of the whole body.

## Shape and space
Cards 32 px radius, controls 20 px, pills fully round. 16 px screen margin, 24 px inside cards, 16 px between cards. Touch targets at least 44 px, main buttons 60 px. Main actions sit in the lower half of the screen.

## Motion
`ease-settle`, 180 ms for presses and 320 ms for sheets. Motion explains a change and nothing moves by itself. Reduced motion is respected everywhere.

## Patterns
- Floating bottom tab bar on phones, a rail on the left from 1024 px.
- Short tasks open in a bottom `Sheet`; long ones get a page.
- Empty screens say what will appear and why it is empty. No fake data or dead buttons.
- Forms let the browser hold the values and use `SubmitButton`, so slow connections do not lose typing.
- Live figures lower slowly, hold, press up faster and rest, so the movement also teaches the tempo. The camera never follows them. Tap pauses, dragging sideways turns.
- Wherever a figure appears, show `AnatomyCredit`.

## Writing
Plain, short, specific. Say what happened and what to do next. No exclamation marks or slogans in the app.
