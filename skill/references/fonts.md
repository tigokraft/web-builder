# Fonts

The `fonts` gate picks the families before tokens exist. Fonts come from the curated catalog (`fonts_search`, `fonts_pair`) or from the user's uploads (`fonts_upload`), are saved with `fonts_set`, and can be customized with `fonts_customize`.

## How a pair is scored

`fonts_pair` scores each heading/body pair from 0 to 100.

Basic checks first:
- The body is a `text` or `ui` face.
- The body covers every subset (language) in the brief.
- The body has italics and the 400 and 700 weights.

Then the score weighs:
- Class contrast: faces from clearly different classes (for example serif and sans) score higher than near-identical ones.
- X-height match: similar x-height ratios sit together at the same size.
- Role fit: each face suits its job (heading or body) by its catalog `roles`.
- Shared designer: families by one designer are drawn to fit together.
- Voice match: overlap with the voice tags passed in.
- Numeral penalty: with `dataHeavy`, a body without `tnum` loses points.

A single family used for heading and body is a valid choice and scores up to about 80.

## Reading the result

- `accept` (70 or above): usable.
- `warn` (50 to 69): usable if `reasons` is acceptable for the brief; say why in the rationale.
- `reject` (below 50): `fonts_set` refuses it.
- `sizeAdjust`: set when the x-heights differ a lot. It is a scale factor: apply it to the heading's `@font-face` as the `size-adjust` descriptor in percent (1.03 becomes `103%`) so both faces read at the same size. Do not use `font-size-adjust`.

## Specimen review

The canvas specimen board shows headings, body at the target measure, numerals in a table, labels, light and dark. Check:
- Body at a measure of 45 to 75 characters per line reads without strain.
- Numerals align in the table (`tabular-nums`).
- Labels stay legible at 12px, the smallest allowed size.
- Weights and contrast hold in dark mode.

Reviewer comments on a font use target kind `font` with id `heading`, `body`, or `mono`.

## Customizing a font

`fonts_customize` builds a modified copy of the `heading`, `body` or `mono` font and replaces it in every role that used it. Operations, each at most once, always run in this order:

1. `instance`: pin an axis (`"opsz": 14`) or narrow it (`"wght": {"min": 400, "max": 700}`). Pinning every axis gives a static font. The font's axes are listed by `fonts_search` (`axes`).
2. `freeze`: make OpenType features the default glyphs, so they apply without `font-feature-settings`. Works for single and alternate substitutions (`tnum`, `onum`, `zero`, `ss01`, `cv05`); a feature built from ligature or contextual lookups is refused, so use CSS for it. `script` and `language` narrow it to one script.
3. `subset`: keep named subsets (`latin`, `latin-ext`, `cyrillic`, `cyrillic-ext`, `greek`, `greek-ext`, `vietnamese`), CSS `unicodeRanges`, and `text`. Fonts are picked before screens exist, so `text` is for known strings; characters left out fall back to the next font.
4. `spacing`: `tracking` in thousandths of an em, split over both sidebearings of every spacing glyph (marks keep theirs), plus per-character `sidebearings` deltas. TrueType outlines only.

Prefer CSS when it is enough: `font-variation-settings`, `font-feature-settings` and `letter-spacing` leave the file untouched, so no rename applies.

The new family name must not contain any word of the original family name or of its Reserved Font Names (the OFL forbids a modified font to use them). The files go to `design/fonts/custom/<slug>/` with the license, `CHANGES.md` (what changed, from which source) and `provenance.json`. Catalog fonts are rebuilt from the full TTF in the google/fonts repository at the catalog's pinned commit. Calling `fonts_customize` again starts from the original, not from the last result. The `fonts` gate opens again; update `font.family` tokens to the new name.

```json
{
  "role": "body",
  "family": "Ledger Text",
  "operations": [
    { "op": "instance", "axes": { "wght": { "min": 400, "max": 700 }, "opsz": 14 } },
    { "op": "freeze", "features": ["tnum", "ss01"] },
    { "op": "subset", "subsets": ["latin", "latin-ext"] },
    { "op": "spacing", "tracking": 10 }
  ]
}
```

On the specimen board a customized role shows a "Customized" badge, its steps, and a toggle between the customized and the original font.

### Headline face

A display cut of the heading font, for hero and section headings only, is the most common reason to customize:

1. `instance`: pin `opsz` at its maximum (the display design, with tighter spacing and finer details) and `wght` at the one headline weight, or narrow `wght` to the two the screens use.
2. `freeze`: bake the stylistic sets or character variants chosen as the brand's look (`ss01`, `cv05`), so every heading shows them without CSS.
3. `spacing`: tracking -10 to -25 for display sizes of 40px and up; large text looks loose at the spacing drawn for text sizes. Leave tracking at 0 when the font has an `opsz` axis already pinned at display.
4. `subset`: only the scripts the headings use.

Name it as a new family, such as "Ledger Display" from Inter, and keep the text font for everything under 24px.

```json
{
  "role": "heading",
  "family": "Ledger Display",
  "operations": [
    { "op": "instance", "axes": { "opsz": 32, "wght": 680 } },
    { "op": "freeze", "features": ["ss01"] },
    { "op": "subset", "subsets": ["latin"] },
    { "op": "spacing", "tracking": -20 }
  ]
}
```

## Wordmarks

`wordmark_create` draws the brand name as outlined SVG paths in a selected font. HarfBuzz shapes the text, so the font's own kerning and ligatures apply, plus any `features`. The SVG fills with `currentColor`, so the logo takes its color from the token the screen sets. It is saved as `design/brand/wordmark-<name>.svg`, with a JSON file next to it recording the text, font, license, axes, tracking, kerning and features.

Only OFL, Apache and UFL fonts can be outlined here. A logo made from outlines is artwork, not font software, so the font's Reserved Font Names do not restrict it; keep the provenance file with the brand assets.

Craft:

- Weight: one step heavier than the headings (for example `wght` 680 against 600), so the name holds at favicon and nav sizes.
- `opsz` at its maximum when the font has one.
- Lowercase and mixed case: tracking -10 to -30. Capitals: +30 to +80; set tight, capitals collide (`wordmark-caps-tracking`).
- Below -60 tracking letters touch at small sizes (`wordmark-tracking`).
- Kern the one or two pairs that still gap (`Te`, `Av`, `r.`), within ±120 thousandths (`wordmark-kerning`). A pair not in the text is refused.
- Check the mark at 16px and 24px high before approving it.

```json
{ "text": "Ledger", "axes": { "wght": 680, "opsz": 32 }, "tracking": -20, "kerning": { "Le": -10 }, "features": ["ss01"] }
```

## Uploaded fonts

The user can give font files (TTF, OTF, WOFF2) by path or drop them on the specimen board. `fonts_upload` stores one family per call in `design/fonts/uploads/<slug>/` (originals, a WOFF2 per face, license text) and reads the license from the name table:

- OFL, Apache or UFL: usable and customizable.
- Proprietary or unknown: usable as-is only after the user confirms a web-font license (`fonts_set` with `licenseConfirmed: true`); never customized.
- fsType "restricted" or "bitmap only" on a non-open font: cannot be used.

Uploads need `class`, `roles` and `voice` (judge them from the specimen) before `fonts_pair` and `fonts_set` can use them; then refer to them by id (`upload:<slug>`) or family. For a dropped file, pass its `id` instead of `paths`.

```json
{
  "paths": ["assets/fonts/AcmeSans-Regular.ttf", "assets/fonts/AcmeSans-Italic.ttf"],
  "class": "humanist-sans",
  "roles": ["text", "ui"],
  "voice": ["friendly", "calm"]
}
```
