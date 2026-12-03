# Icons

The icons stage picks the project's icon set after the `fonts` gate: one of seven curated libraries, any of about 280 Iconify sets, a set the user uploads, or a fully custom set drawn with `icons_create`. A library can take style-matched secondary sets for the concepts it lacks. Downloaded sets are pinned to an npm package version and checked against its integrity hash. Icons are then added one at a time as the kit and screens need them; the few a library lacks are drawn under strict style rules. Brand and tool logos come from separate sources (see [Logos](#logos)). The kit gate reviews icons and logos inside the components.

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

## Iconify sets

Any single-colour Iconify set can be the library: Material Symbols (`material-symbols`), Material Design Icons (`mdi`), Fluent (`fluent`), Heroicons (`heroicons`), Carbon (`carbon`), Remix (`ri`), Solar (`solar`) and others. Find them with `icons_libraries` and `query` (a name, a category such as "material", or a license such as "CC-BY"). Multicolour sets (emoji, logos) and animated sets are refused; logos have their own tools (see [Logos](#logos)).

- The set id is its Iconify prefix. `data-icon` reads `prefix:name`, as Iconify writes it.
- Styles come from name suffixes (`home`, `home-outline`, `home-rounded`); the unsuffixed style is `default`. Google's `ic` set puts the style first (`outline-home`).
- Each style is measured from its icons on the 24 grid: `kind` (real strokes, outlines drawn as fills, solid fills, two-tone), line weight, and corners. Corners of outline-drawn sets are estimated from their line ends (`est.` in the style list); a `sharp` or `rounded` style name decides. In a set with an outline style, the other shape styles (`default`, `rounded`, `sharp`) are its filled versions.
- Only real strokes take a new `strokeWidth`. Most Iconify sets draw lines as filled outlines: pick the style whose measured weight fits.
- Sets carry no voice tags, so voice adds nothing to their score.
- `icons_set` pins the npm version and integrity in `icons.json`; later calls load that version.

## Your own sets

When the user has an icon set of their own (a brand set, a set exported from Figma), upload it with `icons_upload` and a folder, a `.zip` or one `.svg`; the user can also drop files, folders or a zip on the canvas Icons board. `icons_libraries` scores every uploaded set under `uploads`; prefer it when it covers the product.

- The id is `upload-<name>`; `data-icon` reads `upload-<name>:icon`. Files are stored cleaned in `design/icons/sources/<id>/` and outlast a change of library.
- Each file becomes a single-colour icon: its one colour turns into `currentColor`; classes, `<style>` blocks and editor metadata go. Skipped, with the reason: files in more than one colour, not square, drawn on another grid than most of the set, or carrying scripts, raster images, text, gradients or outside links.
- Styles come from subfolders (`outline/`, `solid/`; size folders join the name, `24/outline` is `24-outline`), else from name suffixes as in Iconify sets. Each style is measured the same way.
- The license comes from a `LICENSE` file, `package.json` or an SPDX header and follows the table below. None found is `unknown`: `icons_set` asks the user to approve it.
- Uploading again with the same id adds and replaces icons; `replace: true` starts over.

## Custom sets

When no library fits the product (a strong brand, an unusual domain, a look none of the sets has), draw the whole set: `icons_set` with `library: "custom"`. Every icon is then drawn with `icons_create` to the rules below.

- The spec: `kind` (`stroke` or `fill`), `strokeWidth`, `corners`, and for sharp sets `caps` (`butt` or `square`). Leave out what the brand does not dictate: corners follow guardrails `radius.maxPx` (2px or less is sharp), and the line follows the body font weight (1.25px under 350, 1.5px at 400, 2px at 500 to 600, 2.5px above).
- `activeState` in the brief adds a filled `solid` style for selected states, drawn to the same corners.
- Size, weight and detail are checked against fixed bands measured from the curated libraries (median size 20; stroke coverage from 0.09 × line to 0.14 + 0.24 × line; fill coverage 18% to 92%). Once 8 icons of a style were drawn before an approved `kit` review, those icons set the size; weight and detail follow them from 20 approved icons.
- `icons_search` lists the icons already drawn that match, and the concepts still to draw; no coverage check or second query is needed. `icons_add` is refused: there is no library.
- Draw the set together: the Icons board shows every icon side by side on the keyline grid. Hold one metaphor family and the same level of detail across the set.

## Licenses

| `licenseStatus` | Licenses | What happens |
| --- | --- | --- |
| `allowed` | MIT, ISC, Apache-2.0, CC0-1.0, BSD, 0BSD, Unlicense | Used; the notice is kept in `design/icons/LICENSE.txt`. |
| `attribution` | CC BY | Used; `design/icons/credits.json` names the set, license and author for the product's credits. |
| `approval` | GPL, CC BY-SA, non-commercial, any other or none | `icons_set` refuses and puts a request on the canvas Icons board. Call `await_review` with gate `icon-license`. Approved: call `icons_set` again. Changes requested: the user declined; pick another set. |

The curated libraries are already vetted; Neat Icons' terms still apply (ship only the icons used).

## Secondary sets

When the chosen library lacks several concepts the product needs, list a second set that draws the same way: `icons_set` with `secondary: ["tabler"]` (or `{"library": "mdi", "style": "outline"}`). Its icons fill the gaps; the primary stays the default for every concept it covers. For one or two missing concepts, drawing them with `icons_create` is still the better fit.

- A secondary set is accepted only when one of its styles of the same kind measures like the primary's default style: same corners, line ends (`stroke-linecap`) and joins, line within 0.25px, median optical size within 1.5 units, and density bands that overlap. Without `style`, the closest style of that kind is tried. A refusal names each measure and its gap, for example `line: lucide outline 2px, phosphor regular 1.5px, 0.5px apart (limit 0.25)`.
- An adjustable secondary stroke is drawn at the primary's line, and measured at that line.
- Each set passes the same license policy; `approval` sets go through the `icon-license` gate one at a time. Its notice is kept in `design/icons/<set>/LICENSE.txt` and credits join `credits.json`.
- `icons.json` lists each set under `secondary` with the measures it matched on; the Icons board shows them.
- Secondary sets give only their matched style: no active style. A custom set takes no secondary sets.
- `icons_search` searches the primary and its secondary sets by default. `icons_add` takes `"set:name"` (or `{"name": ..., "set": ...}`); a name the primary lacks lists the secondary sets that have it.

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
2. When the user has a set of their own, upload it first (see [Your own sets](#your-own-sets)). Call `icons_libraries` with the brief's voice (add `query` to look beyond the curated seven, for example when the brand needs Material, Fluent or Carbon icons), `activeState` when tab bars, toggles or selected rows need filled icons, `strokeWidth` when the body text is light or heavy, and `framework`.
3. Call `icons_search` with `queries` (the concept list) and the top two or three `libraries`. Reject a library that misses concepts the product needs.
4. Match line weight to the body text: 1.5px suits 400-weight body text at 14 to 16px; 2px suits 500 to 600 weights and dense dashboards.
5. Call `icons_set` with the library, style, `activeStyle` if needed, `sizes` and a rationale naming what was compared and rejected. When no set fits the brand, pass `library: "custom"` instead (see [Custom sets](#custom-sets)).
6. Call `icons_add` with the exact names from `icons_search`. Pass `{"name": ..., "style": activeStyle}` for active versions.
7. When several concepts are missing, list a secondary set that matches the style (see [Secondary sets](#secondary-sets)) and add those icons as `"set:name"`.

On iOS-only native targets the platform default is SF Symbols (see `apple-hig.md`); use a library when the product ships on several platforms or the brand needs one look everywhere.

## Changing the choice

Calling `icons_set` again re-renders added icons that exist in the new style and lists the dropped ones; add replacements with `icons_add`.

- A new library, including a switch to `custom`, drops every library icon, since names differ between libraries (Lucide `house`, Phosphor `house`, Tabler `home`, Hugeicons `home-01`).
- Custom icons are re-checked against the new library, style or stroke width; those that fail are dropped, so redraw them.
- Secondary icons stay while their set stays listed.
- Uploaded sets stay in `design/icons/sources/`, and logos in `design/logos/`.

## Using icons

- Inline the `svg` that `icons_add` returns in component html. It carries `class="icon"`, `data-icon="library:name"` (the secondary set's id for its icons), `aria-hidden="true"` and `currentColor`, so the icon takes the text color of its container.
- Size icons with tokens (`size.icon.sm`, `size.icon.md`, `size.icon.lg`) set to the chosen `sizes`; never scale a 24px-grid icon to an off-grid size such as 18px.
- An icon-only button needs an accessible name on the button (`aria-label`), not on the SVG.
- Keep the icon-to-label gap constant and center icons on the label's cap height (see `layout-color-shape.md`).
- Use `activeStyle` only for selected or active states, never as decoration.
- SVGs that are not icons (charts, spinners, illustrations) carry `data-allow-svg`.
- `design/icons/sprite.svg` holds every added icon as `<symbol id="icon-NAME">` (`icon-NAME-STYLE` for the active style, `icon-SET-NAME` for a secondary set) for the build stage: `<svg class="icon"><use href="#icon-NAME"/></svg>`. Framework packages for each library are listed in the `icons_set` result.

## Drawing custom icons

Draw an icon with `icons_create` only when the library has no icon for the concept. A custom icon must be indistinguishable in style from the library icons next to it: same grid, line, corners, size, weight and level of detail. The rules below come from published icon guidelines (Lucide, Tabler, Material, IBM Carbon, Microsoft Fluent, Apple, Font Awesome, Shopify Polaris, Nielsen Norman Group, WCAG; see Sources) and are calibrated against the libraries' own icons. The server measures each rule and refuses a drawing that breaks one, listing every issue with its fix.

### When to draw

In a custom set every icon is drawn, so steps 1, 2 and 5 do not apply.

1. Search first: call `icons_search` with the concept and at least one synonym or metaphor (`invoice overdue`, `late payment`, `bill clock`). Pass those terms as `queries`; fewer than 2 is refused, and a term that names a library icon exactly is refused with that icon's name.
2. Prefer a library icon with an adequate metaphor over a custom one. Draw only when no result reads as the concept at 16px.
3. If no concrete object comes to mind within a few seconds, an icon will not carry the meaning: use a text label instead [NN/g].
4. Depict a literal object and name the icon after the object or the concept it marks, not after the button's action [Fluent].
5. Prefer extending a library icon over drawing from nothing: fetch it with `icons_search` and `includeSvg: true`, copy its geometry, add one modifier, and pass its name as `basedOn`.
6. Never draw a brand logo, a letterform or a library icon under a new name.
7. Build from `shapes` (circle, rect, line, polyline, arc, polygon, chevron, plus, arrow, dot) rather than raw path data when the icon is made of simple forms: keylines, 45° arms and pixel snapping come out right by construction. Write `svg` only for curves the shapes cannot express.

### Measured rules

| Rule | Requirement | Source |
| --- | --- | --- |
| `custom-icon-viewbox` | `viewBox="0 0 24 24"`. Draw on the 24 unit grid whatever the library's own grid. | Lucide, Tabler, Material |
| `custom-icon-element` | Only `path`, `circle`, `ellipse`, `rect`, `line`, `polyline`, `polygon`, `g`. | |
| `custom-icon-attribute` | Geometry attributes plus `fill`, `stroke`, `stroke-width`, `stroke-linecap`, `stroke-linejoin`, `stroke-miterlimit`, `fill-rule`, `clip-rule`. No `transform`, `style`, `class`, `id`, `opacity` or event handlers. | |
| `custom-icon-color` | `fill` and `stroke` are `none` or `currentColor`. | |
| `custom-icon-fill`, `custom-icon-stroke` | Stroke styles: `fill="none"` and `stroke="currentColor"` on every shape. Fill styles: `fill="currentColor"`, no stroke; cut holes with `fill-rule="evenodd"`. Duotone and bulk styles cannot be drawn. | |
| `custom-icon-stroke-width` | One line weight: the `strokeWidth` in `design/icons.json` for the default style, the style's own weight otherwise. Set it once on the `<svg>`. | Carbon, Material, Lucide |
| `custom-icon-linecap`, `custom-icon-linejoin` | Rounded sets: `round` caps and joins. Sharp sets: `butt` or `square` caps, `miter` joins. | Lucide, Font Awesome |
| `custom-icon-corners` | Rounded sets: `rect` with a short side of 8 or more takes `rx` 2 to 4 (2 by default, 4 only when the object needs it); smaller rects take `rx` 0.5 to 1.5 (1 by default). Sharp sets: no `rx`. | Lucide, Carbon |
| `custom-icon-bounds` | Ink (geometry plus half the stroke) stays inside 1 to 23 on both axes. | Lucide, Tabler |
| `custom-icon-centered` | The ink box center is within 1 of (12, 12). | |
| `custom-icon-balance` | The center of gravity of the ink is within 2 of (12, 12), so the icon does not look off center. Measured by rasterizing the ink. | Lucide, Apple, Carbon |
| `custom-icon-optical-size` | The ink box's largest side is between 3 under and 2 over the library style's median (Lucide 22, Tabler 20, Hugeicons 21.5, Iconoir 20.7, Phosphor regular 19.5, Neat 18 to 19.5, Lineicons stroke 18.7). | Lucide |
| `custom-icon-density` | Ink area over the square of the largest side stays inside the library style's 5th to 95th percentile (Lucide 22% to 47%), so the icon is neither heavier nor lighter than the set. | Lucide |
| `custom-icon-spacing` | Separate shapes keep an edge-to-edge gap of at least 0.75 stroke widths and never under 1 (1.5 for a 2px line). Shapes whose lines meet or whose strokes overlap count as one shape. | Lucide, Tabler, Font Awesome, Polaris |
| Glyphs | A drawing of open strokes and dots with 4 segments or fewer (check, close, plus, minus, arrows, chevrons, an ellipsis) may be as small as 11, has no lower density bound and skips `custom-icon-balance`, as every library draws them. It stays centered. | Lucide, Iconoir |
| `custom-icon-complexity` | No more path segments than 95% of the library style's icons (Lucide 19, Tabler 26), at most 12 shapes, 48 segments and 4 KB. | Lucide |
| `custom-icon-min-size` | `rect` sides at least 2; radii at least 0.5. | |
| `custom-icon-decimals` | At most 3 decimals per number. | |
| `custom-icon-grid` (warning) | Straight geometry (lines, rect edges, circle centers, points) on multiples of 0.25. | Polaris |
| `custom-icon-pixel` (warning) | Straight horizontal and vertical strokes put one edge on a whole unit at 24px: center lines on whole units for 2px lines, on x.75 or x.25 for 1.5px lines. Fill styles put straight edges on whole units. Holds only at 1:1: at 20px or 1.5x density the grid no longer maps. Visual quality wins over pixel alignment. | Polaris, Lucide |
| `custom-icon-keyline` (warning, custom sets) | The base shape (the largest closed shape, covering at least half the ink box) sits on its keyline, ink edge to ink edge within 1: circle 20, square 18, portrait 16x20, landscape 20x16. A circle drawn at the square's size looks small. Libraries keep their own grids, so this applies to custom sets only. | Material |
| `custom-icon-angle` (warning, custom sets) | Straight diagonals of 2 units or longer run at multiples of 15° (within 1°), 45° by default, so the set shares one angle family. | Material, Carbon |
| `custom-icon-structure` | One balanced `<svg>` with no text content. | |
| `custom-icon-unlabeled` (validate) | A button or link that shows a custom icon also shows visible text. Universal icons are rare and a new metaphor is unlearned; an `aria-label` alone does not explain it. | NN/g |

### Drawing rules the server cannot measure

- Use the keyshapes for proportions so different silhouettes read at the same size: on the 24 grid, a circle about 20 across, a square about 18, a portrait rectangle about 16 by 20, a landscape rectangle about 20 by 16 (measured on the geometry) [Material].
- One metaphor per icon, front-facing and flat: no perspective, shadows or 3D.
- Build from the library's shapes: reuse its document, person, card and arrow silhouettes so related icons share a skeleton.
- The base shape fills the footprint; a modifier (badge, clock, check, plus) sits in the lower right [Fluent, Windows]. Make the modifier large enough to keep its own inner gaps (a clock badge needs a radius of about 6 at a 2px line), and cut the base shape around it with at least the spacing gap.
- Prefer square interior corners where lines meet at a junction; round only outer corners [Material].
- Keep the library's level of detail: drop anything not needed to recognize the icon at 16px [Lucide].
- Write `description` as what it depicts and why: "Document with folded corner and a clock at the lower right: invoice past due".

### Using custom icons

- Pair the icon with a visible label wherever it appears; test it with a reviewer out of context (what does it show?) and in context (what does it do?) [NN/g].
- An icon that carries meaning has a contrast of at least 3:1 against its background; take its color from a token that passes [WCAG 1.4.11].
- The SVG stays `aria-hidden`; the control carries the accessible name. Icon-only controls (library icons only) have a target of at least 24 by 24 [WCAG 2.5.8].

### Review

Custom icons are saved to `design/icons/custom/<style>/<name>.svg` with `data-icon="custom:<name>"`, added to the sprite as `icon-<name>`, and listed in `design/icons.json` with their description, queries and `basedOn`. The canvas Icons board shows each one flagged for review: a keyline preview with the live area and center, every size in light and dark, and library icons beside it for comparison. The reviewer comments on an icon with target kind `icon` and the icon name. `validate` checks custom icon files again, so a file edited by hand that breaks a rule is an error.

## Animating icons

Get icon animation CSS from `icons_animate` instead of writing keyframes: `draw` (stroke drawing to confirm), `pop` (press feedback), `spin` and `pulse` (loading or live), `bounce` and `wiggle` (attention cues), `toggle-rotate` (chevrons), `swap` (crossfade one icon into another) and `menu-close`. Animate separate shapes with transforms, strokes with `stroke-dashoffset`, or crossfade two icons; never morph path data.

| Rule | Requirement |
| --- | --- |
| `icon-anim-loop` (warning) | Only loading and live indicators loop (`spin`, `loading` or `live` in the name, or inside `role="progressbar"` or `aria-busy="true"`). Attention cues run 1 to 3 cycles and settle. Checked in CSS and in the rendered page. |
| `icon-anim-duration` (warning) | Icon animations run 100 to 400ms (feedback 150 to 250, state changes 200 to 300); loading loops cycle every 600 to 3000ms (1000 to 2000 by default). Cues named `wiggle`, `bounce`, `shake` or `ring` may run longer. |
| `icon-anim-morph` (warning) | No animated `d`: morphed paths lose their stroke weight and pixel alignment mid-way. |
| `icon-anim-origin` (warning, rendered) | A rotating or scaling shape inside an `<svg>` sets `transform-box: fill-box` and a `transform-origin`; the default pivot is the viewBox's top-left corner. |

## Logos

Brand and tool logos are not icons: they are added one at a time with `logos_search` and `logos_add`, never drawn with `icons_create` and never imitated. Use them only for integrations, tools, payment methods and partners the product really works with.

- Two CC0 sources, pinned on npm by version and integrity:
  - `simple-icons` (Simple Icons): one-colour marks on the 24 grid, with the brand color (returned as `oklch()`) and a link to the brand's guidelines.
  - `logos` (SVG Logos by Gil Barbara): full colour. Names ending in `-icon` are the mark alone; the rest include the wordmark.
- Refs read `source:name` (`simple-icons:stripe`, `logos:github-icon`). A plain name is looked up in `simple-icons`, then `logos`.
- A few Simple Icons marks carry a license of their own:
  - CC BY marks are credited.
  - GPL, share-alike, non-commercial and brand-specific terms go through `await_review` gate `icon-license`, one logo at a time.
- Files go to `design/logos/<source>/<name>.svg`, the list to `design/logos.json`, and `design/logos/credits.json` records each logo's source, version, license, guidelines and the trademark note.
- The returned `svg` carries `class="logo"`, `data-logo`, `role="img"` and `aria-label` with the brand name (pass `title` when the source spells it differently, for example `GitHub`).
- Mono logos take `currentColor` and sit square at 24px; set `color` to the brand color (`oklch()`) only where the brand's colour belongs.
- Colour logos are 24px high at their own proportions. Size them by height, never stretch or recolour them, and keep clear space around them as each brand's guidelines ask.
- Logos in a row share one height (marks) or one cap height (wordmarks), and one treatment: all mono or all colour.
- A marketing screen that shows logos carries a visible trademark line, for example "All product names, logos and brands are trademarks of their respective owners. Their use does not imply endorsement."
- `icons_set` refuses `simple-icons` and `logos` as icon libraries.

## Validation

`validate` checks components and screens:

- `icon-mixed-library` (error): a `data-icon` from a library that is neither the chosen one nor a listed secondary set.
- `icon-unknown` (error): an icon that was not added with `icons_add`, or a `custom:` icon not created with `icons_create`.
- `custom-icon-*` (error): a custom icon file that breaks a drawing rule.
- `custom-icon-unlabeled` (error): a button or link whose only content is a custom icon.
- `icons-not-set` (error): icons used before `icons_set`.
- `icon-unregistered` (warning): an inline `<svg>` without `data-icon`, `data-logo` or `data-allow-svg`.
- `logo-unknown` (error): a `data-logo` that was not added with `logos_add`.
- `logo-trademark` (error): a marketing screen (screen `profile`, else guardrails `layout.profile`) that shows logos without a visible line containing "trademark".

## Sources

- Lucide: [design language](https://lucide.dev/contribute/icon-design-guide), [specification](https://lucide.dev/contribute/icons/specification), [design principles](https://lucide.dev/contribute/icons/design-principles)
- Tabler: [icon design guide](https://docs.tabler.io/icons/design-guide)
- Material: [system icons](https://material.io/design/iconography/system-icons.html)
- IBM Carbon: [UI icon design](https://design-language-website-carbon-design-system.vercel.app/iconography/ui-icons/design)
- Microsoft: [Fluent 2 iconography](https://fluent2.microsoft.design/iconography), [Windows iconography](https://learn.microsoft.com/en-us/windows/apps/design/signature-experiences/iconography)
- Apple: [HIG icons](https://developer.apple.com/design/human-interface-guidelines/icons), [custom symbol images](https://developer.apple.com/documentation/uikit/creating-custom-symbol-images-for-your-app)
- Font Awesome: [icon design guidelines](https://docs.fontawesome.com/web/add-icons/upload-icons/icon-design)
- Shopify Polaris: [creating icons](https://polaris-react.shopify.com/design/icons/creating-icons)
- Nielsen Norman Group: [icon usability](https://www.nngroup.com/articles/how-to-test-digital-icons/), [icon usability tips](https://www.nngroup.com/videos/icon-usability/)
- W3C: [Understanding SC 1.4.11 Non-text Contrast](https://w3c.github.io/wcag21/understanding/non-text-contrast), [technique G207](https://w3c.github.io/wcag/techniques/general/G207)
