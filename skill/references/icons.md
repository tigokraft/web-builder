# Icons

The icons stage picks one icon library and style after the `fonts` gate, then adds each icon the kit and screens use. Icons come from seven libraries, each pinned to an npm package version and checked against its integrity hash on download. The kit gate reviews them inside the components.

## Libraries

| id | Library | Styles (line weight at 24px) | Free icons | License |
| --- | --- | --- | --- | --- |
| `neat` | Neat Icons | `rounded-stroke`, `rounded-solid`, `sharp-stroke`, `sharp-solid` (1.5) | 200 | Neat Icons Free |
| `lucide` | Lucide | `outline` (2) | 2296 | ISC |
| `phosphor` | Phosphor | `thin` (0.75), `light` (1.125), `regular` (1.5), `bold` (2.25), `fill`, `duotone` | 1512 | MIT |
| `hugeicons` | Hugeicons | `stroke-rounded` (1.5) | 6100 | MIT |
| `iconoir` | Iconoir | `regular` (1.5), `solid` (288 icons) | 1383 | MIT |
| `tabler` | Tabler Icons | `outline` (2), `filled` (1054 icons) | 5203 | MIT |
| `lineicons` | Lineicons | `stroke` (1.5), `outlined`, `solid`, `duotone`, `bulk` | 361 (855 outlined, with brand logos) | MIT |

- Neat Icons is the only set with sharp corners. Its free edition is small; run a coverage check before choosing it. Its license forbids redistributing the icons as a set, so ship only the icons the product uses.
- Lucide, Hugeicons, Iconoir `regular`, Tabler `outline`, Lineicons `stroke` and Neat stroke styles are real strokes: `strokeWidth` on `icons_set` redraws them at that weight.
- Phosphor weights and every fill, duotone and bulk style are outlined paths: pick the weight; `strokeWidth` is not applied.
- Hugeicons and Lineicons free sets have no Pro styles here.

## How a library is scored

`icons_libraries` scores each library from 0 to 100 (base 60), using its best default style:

- Corners: matching the brief +10, mismatched -25. Corners come from `corners`, else from `radiusPx`, else from guardrails `radius.maxPx`; 2px or less reads as sharp.
- Line weight: within 0.25px of `strokeWidth` +10; an adjustable stroke +4; within 0.5px +3; a fixed stroke further off -10.
- Active states: with `activeState`, a filled style for every icon +8, for only some icons 0 (check each active icon), none -15.
- Voice: +5 per shared tag, up to +15. Voice tags also come from the approved font classes (humanist sans adds `humanist`, `friendly`; geometric sans adds `geometric`, `neutral`). No overlap with explicit voice tags -5.
- Two-tone: with `duotone`, a duotone or bulk style +5, none -10.
- Framework: no package for the app framework -5 (the inline SVG still works).
- Coverage: under 300 icons -10, under 1000 -3, 4000 or more +5.

Verdicts: `accept` at 70 or above, `warn` 50 to 69 (say why in the rationale), `reject` below 50 (`icons_set` refuses it).

## Choosing

1. List the icons the product needs from the brief and screens: navigation destinations, primary actions, statuses, empty states. Ten to thirty concepts is typical.
2. Call `icons_libraries` with the brief's voice, `activeState` when tab bars, toggles or selected rows need filled icons, `strokeWidth` when the body text is light or heavy, and `framework`.
3. Call `icons_search` with `queries` (the concept list) and the top two or three `libraries`. Reject a library that misses concepts the product needs.
4. Match line weight to the body text: 1.5px suits 400-weight body text at 14 to 16px; 2px suits 500 to 600 weights and dense dashboards.
5. Call `icons_set` with the library, style, `activeStyle` if needed, `sizes` and a rationale naming what was compared and rejected.
6. Call `icons_add` with the exact names from `icons_search`. Pass `{"name": ..., "style": activeStyle}` for active versions.

On iOS-only native targets the platform default is SF Symbols (see `apple-hig.md`); use a library when the product ships on several platforms or the brand needs one look everywhere.

## Using icons

- Inline the `svg` that `icons_add` returns in component html. It carries `class="icon"`, `data-icon="library:name"`, `aria-hidden="true"` and `currentColor`, so the icon takes the text color of its container.
- Size icons with tokens (`size.icon.sm`, `size.icon.md`, `size.icon.lg`) set to the chosen `sizes`; never scale a 24px-grid icon to an off-grid size such as 18px.
- An icon-only button needs an accessible name on the button (`aria-label`), not on the SVG.
- Keep the icon-to-label gap constant and center icons on the label's cap height (see `layout-color-shape.md`).
- Use `activeStyle` only for selected or active states, never as decoration.
- SVGs that are not icons (charts, spinners, illustrations) carry `data-allow-svg`.
- `design/icons/sprite.svg` holds every added icon as `<symbol id="icon-NAME">` (`icon-NAME-STYLE` for the active style) for the build stage: `<svg class="icon"><use href="#icon-NAME"/></svg>`. Framework packages for each library are listed in the `icons_set` result.

## Validation

`validate` checks components and screens:

- `icon-mixed-library` (error): a `data-icon` from another library.
- `icon-unknown` (error): an icon that was not added with `icons_add`.
- `icons-not-set` (error): icons used before `icons_set`.
- `icon-unregistered` (warning): an inline `<svg>` without `data-icon` or `data-allow-svg`.

## Changing the choice

Calling `icons_set` again re-renders added icons that exist in the new style and lists the dropped ones; add replacements with `icons_add`. A new library drops every icon, since names differ between libraries (Lucide `house`, Phosphor `house`, Tabler `home`, Hugeicons `home-01`).
