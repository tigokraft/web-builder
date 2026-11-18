# Icon unlock

Goal: no project is locked to one icon library. Decisions (user, 2026-11-18) are in KB entry `decision-icon-unlock-open-sources-custom-only-sets-style-matched-mixi`.

## Where the lock is today

| Lock | Code |
| --- | --- |
| Closed list of 7 library ids | `IconLibraryIdSchema` in `packages/rules/src/icons/schema.ts`; `ICON_ADAPTERS` in `packages/mcp/src/icons/adapters.ts` |
| Library metadata hand-written (styles, stroke, corners, voice, integrity) | `packages/rules/src/icons/catalog.ts` |
| Custom icons need a library | `customSpecFor` in `packages/rules/src/icons/custom.ts`; `icons_create` refuses "no icon library chosen yet" |
| One library per project | `IconsFileSchema.library`; validate rule `icon-mixed-library` |

Already generic, kept as is: `referenceStats` measures size, density and detail from any list of SVGs; `normalizeSvg` takes any library name; the 20 custom icon rules take a spec.

## Phases

Each phase is one PR, merged before the next starts: they all touch `tools.ts`, `server.ts` and `icons.md`.

### 1. Open catalog: any Iconify set, with the license policy (done 2026-11-18)

- Library ids are any lowercase slug: a curated id, else an Iconify prefix. `icons.json` stays version 1 with new optional fields: `origin`, `name`, `source.tarball` and `source.integrity` (the pin), `styles` (a snapshot of the chosen styles, so `customSpecFor` and `validate` work without the catalog), `licenseStatus`, `licenseUrl`, `obligations`. The `sets` array waits for phase 4, the first phase that needs more than one set.
- Index: `@iconify/collections` 1.0.766 pinned by integrity (about 280 sets). Multicolour and animated sets are refused.
- Download: `@iconify-json/<prefix>` resolved from the npm registry on first use and pinned in `icons.json` by `icons_set`.
- Styles: suffix words (and Google's prefix words) split names into styles; a suffix on under 10% of icons stays part of the name. Each style is measured (`measureIconStyle` in `packages/rules/src/icons/measure.ts`): real strokes from attributes; outline-drawn line weight from a distance transform of the ink raster; solid vs line from ink coverage (0.44) with style-name hints; corners from the share of line-sized curve segments (0.53) unless the name says `sharp` or `rounded`; in a set with an outline style, the other shape styles are filled. Calibrated on 13 sets; Lucide 2, Phosphor 0.75 to 2.25, Heroicons 1.5 and Tabler 2 measure exactly.
- `icons_libraries` takes `query`, measures and scores up to 5 matches, lists the rest.
- License policy (`iconLicensePolicy` in `packages/rules/src/icons/license.ts`); approval goes through review gate `icon-license`, whose subject is `design/icons/license-request.json`, shown on the Icons board. CC BY writes `design/icons/credits.json`.

### 2. Your own SVG sets (done 2026-11-18)

- `icons_upload` takes a folder, a `.zip` or one `.svg`; the Icons board takes files, folders or a zip as a drop (`POST /api/icons/uploads`). Ids are `upload-<name>`, so an upload never shadows a curated id or an Iconify prefix. Files land in `design/icons/sources/<id>/` (`<style>/<name>.svg`, `LICENSE.txt`, `source.json`); `icons_set` keeps `sources/` when it clears `design/icons/`.
- Clean (`prepareUploadedSvg` in `packages/rules/src/icons/upload.ts`): the one colour becomes `currentColor`; `style` attributes and simple class rules become attributes; metadata, classes and comments go. Skipped with a reason: more than one colour, not square, scripts, event handlers, outside links, raster images, text, gradients, animation. The viewBox is kept, not scaled: the set's grid is the size most files share, and files on another size are skipped (as in a Heroicons export with 16, 20 and 24 folders). Strokes on a grid other than 24 are scaled at render, as for Iconify sets.
- Styles: subfolders (noise folders such as `svg/`, `optimized/` dropped), else name suffixes; measured with `measureIconStyle`.
- License: `LICENSE*`/`COPYING` nearest the root, then `package.json`, then SPDX headers; `unknown` otherwise, which goes through the `icon-license` gate. Scoring no longer subtracts 50 for a non-commercial license on Iconify and uploaded sets, since the gate decides.
- Zip reading: `packages/mcp/src/icons/zip.ts` (stored and deflate; refuses `..` paths, encrypted entries, files over 1 MB and more than 64 MB in all).

### 3. Fully custom set (done 2026-11-18)

- `icons_set` with `library: "custom"` takes an optional `custom` spec: `kind` (stroke or fill), `strokeWidth`, `corners`, `caps` (butt or square, sharp sets only). Gaps come from the brief, then guardrails `radius.maxPx` for corners and the body font weight for the line (1.25px under 350, 1.5px at 400, 2px at 500 to 600, 2.5px above; `customSetSpec` in `packages/rules/src/icons/custom-set.ts`). `activeState` adds a filled `solid` style. `icons.json` gets `origin: "custom"` and the styles snapshot; caps live in the snapshot (`IconStyleSchema.caps`), so no new top-level field.
- Score (`scoreCustomSet`): base 60, plus or minus for corners, line and the active style against the brief; no coverage, voice or package parts.
- Reference: fixed bands measured once from the curated libraries (`customSetBands`): median size 20 for both kinds; stroke coverage 0.09 × line to 0.14 + 0.24 × line (it grows with the line, 0.75px to 2.25px measured); fill coverage 0.18 to 0.92; segments 40 (stroke), 48 (fill). Approved icons (`approvedCustomIcons`: drawn before the latest approved `kit` review) replace the size at 8 and coverage and detail at 20, the sample `referenceStats` needs for a band. Messages name the reference ("curated stroke icons", "your 9 approved icons"). Carrying icons over in `icons_set` uses the fixed bands.
- `icons_create` needs no queries in a custom set; `icons_search` lists drawn icons and `toDraw`; `icons_add` is refused.
- The Icons board shows the spec, the reference in use, and every icon side by side on the keyline grid, one row per style.

### 4. Style-matched secondary sets (done 2026-11-18)

- `icons_set` takes `secondary` sets. Each is accepted only when its measured style matches the primary: stroke width within 0.25, same corners, caps and joins, median optical size within 1.5, density bands overlapping. A refusal names each measurement and its gap.
- `data-icon` keeps `set:name`; sprite ids for secondary sets get the set id as a prefix.
- `icon-mixed-library` fires only for sets not listed in `icons.json`.
- Measured on the curated sets: Lucide (22 units) and Tabler or Hugeicons (20 and 22 against each other) are refused on optical size; Lucide with Iconoir regular and Phosphor with Lineicons match.

### 5. Brand and tool logos (done 2026-11-18)

- `logos_search` and `logos_add`: `gilbarbara/logos` pinned to a commit (colour) and `simple-icons` pinned on npm (one colour), both CC0. Saved to `design/icons/logos/` with `data-logo="name"`, never `data-icon`, so they never count as a mixed set.
- `credits.json` records source, commit or version and the trademark note; validate requires the trademark line where logos appear on a marketing screen.
- Use: integrations and tools the product really works with. A drawn look-alike of a logo stays forbidden.
- As built:
  - SVG Logos comes from `@iconify-json/logos` on npm (the same logos, pinned by version and integrity), not from a GitHub commit.
  - Files live in `design/logos/` with `design/logos.json`, so `icons_set` never clears them.
  - `data-logo` reads `source:name`.
  - Logos with their own non-permissive license (225 in Simple Icons carry one) go through the `icon-license` gate one at a time; the rest of a batch is still added.

### 6. Skill and an end-to-end run (done 2026-11-18)

- `skill/references/icons.md` and `tool-calls.md` updated in each phase; this phase rereads both end to end.
- Run 8, three briefs: an Iconify set outside the 7 (Material Symbols Rounded), a fully custom set, an uploaded set with a secondary set.
- As built:
  - Reread: `icons.md` now opens with every kind of set, Licenses is its own section, and the change-of-library rules live once under "Changing the choice". `tool-calls.md` documents `secondary` on `icons_set` and `held` on `logos_add`.
  - Run 8 (Sonnet, $5 cap each, run in parallel): Shiftly on Material Symbols outline-rounded with filled rounded for the active rail, plus three colour logos and a footer trademark line ($4.44, 20 min); Kiln on a custom sharp 1.5px set of 12 icons ($2.77, 12 min); Pawpoint on its uploaded set with Lucide as the secondary ($3.78, 16 min). All gates passed; Pawpoint needed one kit round.
  - Fixed from the run: simple glyphs (check, close, plus, arrows, chevrons, dots) were refused on size, density and balance that every library's own glyphs fail, so the custom set drew a boxed check and an oversized close; `icons_create` refusals returned an empty `issues` list; `icons_add` now names the primary's icon when a secondary icon with the same name is added.

## Risks

- Large Iconify sets (Material Symbols is about 15,000 icons) make big cache files and slow measurements. Measure a sample of 160 per style, which `referenceStats` already does.
- Sets marked "Mixed Grid" in the Iconify index draw icons on different grids. Measure per icon, and refuse a set whose optical sizes spread wider than the custom rules allow.
- Some Iconify sets turn strokes into fills, so a stroke width cannot be changed. Such a style is `strokeAdjustable: false`, the same as Phosphor today.
