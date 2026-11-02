# Fonts

The `fonts` gate picks the families before tokens exist. Fonts come only from the curated catalog (`fonts_search`, `fonts_pair`) and are saved with `fonts_set`.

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
