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

### 3. Fully custom set

- `icons_set` with `source: custom` takes a spec: stroke or fill, stroke width, corners, caps. Defaults come from guardrails: `radius.maxPx` gives corners, the body font weight gives stroke width (1.5 at 400, 2 at 500 to 600).
- Until enough icons are approved, `custom-icon-optical-size`, `-density` and `-complexity` use fixed bands taken from the curated libraries. Once at least 8 custom icons pass an icons review, those icons become the reference and later icons are measured against them.
- The `icons_search` coverage check and the "at least 2 queries" refusal do not apply to a custom set.
- The Icons board reviews the whole set side by side on the keyline grid.

### 4. Style-matched secondary sets

- `icons_set` takes `secondary` sets. Each is accepted only when its measured style matches the primary: stroke width within 0.25, same corners, caps and joins, median optical size within 1.5, density bands overlapping. A refusal names each measurement and its gap.
- `data-icon` keeps `set:name`; sprite ids for secondary sets get the set id as a prefix.
- `icon-mixed-library` fires only for sets not listed in `icons.json`.

### 5. Brand and tool logos

- `logos_search` and `logos_add`: `gilbarbara/logos` pinned to a commit (colour) and `simple-icons` pinned on npm (one colour), both CC0. Saved to `design/icons/logos/` with `data-logo="name"`, never `data-icon`, so they never count as a mixed set.
- `credits.json` records source, commit or version and the trademark note; validate requires the trademark line where logos appear on a marketing screen.
- Use: integrations and tools the product really works with. A drawn look-alike of a logo stays forbidden.

### 6. Skill and an end-to-end run

- `skill/references/icons.md` and `tool-calls.md` updated in each phase; this phase rereads both end to end.
- Run 8, three briefs: an Iconify set outside the 7 (Material Symbols Rounded), a fully custom set, an uploaded set with a secondary set.

## Risks

- Large Iconify sets (Material Symbols is about 15,000 icons) make big cache files and slow measurements. Measure a sample of 160 per style, which `referenceStats` already does.
- Sets marked "Mixed Grid" in the Iconify index draw icons on different grids. Measure per icon, and refuse a set whose optical sizes spread wider than the custom rules allow.
- Some Iconify sets turn strokes into fills, so a stroke width cannot be changed. Such a style is `strokeAdjustable: false`, the same as Phosphor today.
