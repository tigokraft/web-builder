# Icons

The icons stage picks one icon library and style after the `fonts` gate, then adds each icon the kit and screens use, and draws the few the library lacks under strict style rules. Icons come from seven libraries, each pinned to an npm package version and checked against its integrity hash on download. The kit gate reviews them inside the components.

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

## Drawing custom icons

Draw an icon with `icons_create` only when the library has no icon for the concept. A custom icon must be indistinguishable in style from the library icons next to it: same grid, line, corners, size and level of detail. The server measures every rule below and refuses a drawing that breaks one, listing each issue with its fix.

### When to draw

1. Search first: call `icons_search` with the concept and at least one synonym or metaphor (`invoice overdue`, `late payment`, `bill clock`). Pass those terms as `queries`; fewer than 2 is refused, and a term that names a library icon exactly is refused with that icon's name.
2. Prefer a library icon with an adequate metaphor over a custom one. Draw only when no result reads as the concept at 16px.
3. Prefer extending a library icon over drawing from nothing: fetch it with `icons_search` and `includeSvg: true`, copy its geometry, add one modifier, and pass its name as `basedOn`.
4. Never draw a brand logo, a letterform or a library icon under a new name.

### Measured rules

| Rule | Requirement |
| --- | --- |
| `custom-icon-viewbox` | `viewBox="0 0 24 24"`. Draw on the 24 unit grid whatever the library's own grid. |
| `custom-icon-element` | Only `path`, `circle`, `ellipse`, `rect`, `line`, `polyline`, `polygon`, `g`. |
| `custom-icon-attribute` | Geometry attributes plus `fill`, `stroke`, `stroke-width`, `stroke-linecap`, `stroke-linejoin`, `stroke-miterlimit`, `fill-rule`, `clip-rule`. No `transform`, `style`, `class`, `id`, `opacity` or event handlers. |
| `custom-icon-color` | `fill` and `stroke` are `none` or `currentColor`. |
| `custom-icon-fill`, `custom-icon-stroke` | Stroke styles: `fill="none"` and `stroke="currentColor"` on every shape. Fill styles: `fill="currentColor"`, no stroke; cut holes with `fill-rule="evenodd"`. Duotone and bulk styles cannot be drawn. |
| `custom-icon-stroke-width` | The set's line weight: the `strokeWidth` in `design/icons.json` for the default style, the style's own weight otherwise. Set it once on the `<svg>`. |
| `custom-icon-linecap`, `custom-icon-linejoin` | Rounded sets: `round` caps and joins. Sharp sets: `butt` or `square` caps, `miter` joins. |
| `custom-icon-corners` | `rect` corners: `rx` 1 to 4 in rounded sets (2 matches most), none in sharp sets. |
| `custom-icon-bounds` | Ink (geometry plus half the stroke) stays inside 1 to 23 on both axes. |
| `custom-icon-centered` | The ink box center is within 1 unit of (12, 12). |
| `custom-icon-optical-size` | The ink box's largest side is between 3 under and 2 over the median of the library style, measured from the library's own icons (Lucide 22, Tabler 20, Hugeicons 21.5, Iconoir 21.4, Phosphor regular 19.5, Neat 18 to 19.5, Lineicons stroke 18.7). |
| `custom-icon-complexity` | At most 12 shapes, 48 path segments and 4 KB. Detail that will not read at 16px is removed. |
| `custom-icon-min-size` | `rect` sides at least 2; radii at least 0.5. |
| `custom-icon-decimals` | At most 3 decimals per number. |
| `custom-icon-grid` (warning) | Straight geometry (lines, rect edges, circle centers, points) on multiples of 0.25. |
| `custom-icon-structure` | One balanced `<svg>` with no text content. |

### Drawing rules the server cannot measure

- One metaphor per icon, front-facing and flat: no perspective, shadows or 3D.
- Build from the library's shapes: reuse its document, person, card and arrow silhouettes so related icons share a skeleton.
- A modifier (badge, clock, check, plus) sits at the lower right, about 8 units across, and is separated from the base shape by a gap of at least one stroke width. Cut the base shape around the modifier; never overlap strokes.
- Gaps between parallel strokes are at least one stroke width, so the icon stays legible at 16px.
- Keep the library's level of detail: if its icons use 2 to 4 shapes, so does the custom one.
- Write `description` as what it depicts and why: "Document with folded corner and a clock at the lower right: invoice past due".

### Review

Custom icons are saved to `design/icons/custom/<style>/<name>.svg` with `data-icon="custom:<name>"`, added to the sprite as `icon-<name>`, and listed in `design/icons.json` with their description, queries and `basedOn`. The canvas Icons board shows each one flagged for review: a keyline preview with the live area and center, every size in light and dark, and library icons beside it for comparison. The reviewer comments on an icon with target kind `icon` and the icon name. `validate` checks custom icon files again, so a file edited by hand that breaks a rule is an error. Changing the library, style or stroke width with `icons_set` re-checks custom icons against the new style and drops those that fail; redraw them.

## Validation

`validate` checks components and screens:

- `icon-mixed-library` (error): a `data-icon` from another library.
- `icon-unknown` (error): an icon that was not added with `icons_add`, or a `custom:` icon not created with `icons_create`.
- `custom-icon-*` (error): a custom icon file that breaks a drawing rule.
- `icons-not-set` (error): icons used before `icons_set`.
- `icon-unregistered` (warning): an inline `<svg>` without `data-icon` or `data-allow-svg`.

## Changing the choice

Calling `icons_set` again re-renders added icons that exist in the new style and lists the dropped ones; add replacements with `icons_add`. A new library drops every icon, since names differ between libraries (Lucide `house`, Phosphor `house`, Tabler `home`, Hugeicons `home-01`).
