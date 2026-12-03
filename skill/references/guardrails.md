# Design Guardrails

Guardrails define machine-enforced constraints in `design/guardrails.json`. They establish hard visual boundaries across typography, corner treatment, color limits, layout density, and prohibited styling patterns before tokens and components are authored.

## Schema

`design/guardrails.json` requires top-level `version: 1` and supports six optional sections:

- `version`: Literal `1` (required).
- `fonts`: `maxFamilies` (number), `allowedFamilies` (string array, normally unset), `severity` (`"error"` | `"warning"`).
- `radius`: `maxPx` (number), `allowedPx` (number array), `severity` (`"error"` | `"warning"`). Pill radii (>= 9999px) are exempt.
- `color`: `maxAccents` (number), `neutralChroma` (`[min, max]` OKLCH chroma tuple in `0..0.05` for neutral tokens; `guardrail-neutral-tint`), `neutralHueDeg` (number `0..360` target OKLCH hue for tinted neutrals when `C >= 0.004`, max `15°` drift; `guardrail-neutral-tint`), `forbidPureBlackWhite` (boolean forbidding `#000`, `#000000`, `#fff`, `#ffffff`, `black`, `white` on `surface`, `bg`, and `text` tokens; `guardrail-pure-black-white`), `maxVividAreaPct` (number `0..100` first-viewport vivid pixel cap; `color-vivid-area`), `maxColorfulness` (number `0..150` Hasler-Susstrunk `M` cap; `color-colorfulness`), `severity` (`"error"` | `"warning"`).
- `layout`: `profile` (`"marketing"` | `"dashboard"` | `"mobile"` as project default), optional `profiles` map (`marketing`, `dashboard`, `mobile`) for per-profile threshold overrides, `minWhitespaceRatio` (number 0 to 1), `maxDistinctFontSizes` (number), `maxAlignmentEdges` (number), `maxDistinctColors` (number), `maxSectionHeightRatio` (number), `minSectionHeightRatio` (number), `heroFoldRatio` (number), `maxEdgeImbalancePx` (number), `severity` (`"error"` | `"warning"`).
- `forbid`: Array of objects with `id` (string), `description` (string), optional `pattern` (regex source string), and optional `severity` (`"error"` | `"warning"`).
- `notes`: Array of plain-language strings.

Rules not modeled as explicit schema fields (such as font weight counts or banning pure black surfaces) belong in `notes` or rely on `validate`, which enforces core design rules like `font-weights`.

## Art direction

Pass `artDirection` to `guardrails_set` to store `design/art-direction.json`. Passing `artDirection` replaces the file; omitting it keeps the existing file. It is approved at the `guardrails` gate (the approval hash covers it), and `guardrails_set` returns `resolvedArtDirection`.

`design/art-direction.json` requires `version: 1` and `meta.posture`, with optional `meta.metaphor`, `meta.mayaNoveltyBudget` (`0.15` to `0.70`), `notes`, and optional override sections (`spatial`, `typography`, `color`, `surface`, `pacing`, `motion`, `antiDrift`) that override the posture preset field by field:

- `classical_swiss`: Single-family grotesk, achromatic neutrals, `0–4px` radii, flat hairlines, no gradients or drop shadows, productive motion.
- `editorial_print`: Serif display + sans UI, `3x` display-to-body ratio, brand-tinted neutrals, `0–2px` radii, spacious editorial pacing, committed longform scan.
- `expressive_consumer`: High-chroma tension (up to 3 accents), soft concentric pill radii (`8–24px`, `9999`), gradients and drop shadows allowed, expressive spring motion.
- `utilitarian_dense`: 16-column 4px grid, compact utility density, mono/technical + sans, `1.6x` type ratio, `2–6px` radii, zero expressive moments or exception budget.
- `controlled_antidesign`: 24-column condensed grid, low-key dark polarity, `4x` type ratio, contrasting `0px`/`9999px` shape tension, eyebrow numbers allowed, snappy spring motion.

`compileArtDirectionToGuardrails` fills only `guardrails` fields left unset; explicit `guardrails` values always win:
- `fonts.maxFamilies` <- `typography.maxTypeFamilies`
- `radius.allowedPx` <- `surface.radiusScalePx` excluding pill (`>= 9999`); `radius.maxPx` <- max of those non-pill values
- `color.maxAccents` <- `color.accentStrategy` (`monochrome_plus_one` = `1`, `analogous_pair` = `2`, `high_chroma_tension` = `3`)
- `color.neutralChroma` <- `color.neutralTint.chromaRange` when `color.neutralTint.mode` is `brand_tinted` or `complementary_tinted` (unset for `pure_achromatic`)
- `color.neutralHueDeg` <- `color.neutralTint.hueDeg` for `brand_tinted`, `(hueDeg + 180) % 360` for `complementary_tinted` (when `hueDeg` is set)
- `color.forbidPureBlackWhite` <- `true` when `color.neutralTint.mode` is `brand_tinted` or `complementary_tinted`
- `color.maxVividAreaPct` <- `color.accentAreaCapPct`
- `color.maxColorfulness` <- `color.colorfulnessMax`
- `forbid` <- adds `gradient` (`error`) when `surface.ornament.allowGradients` is `false`; adds `box-shadow` (`warning`) when `surface.ornament.allowDropShadows` is `false`
- `layout.minWhitespaceRatio` <- `pacing.densityProfile` (`compact_utility` = `0.3`, `balanced` = `0.4`, `spacious_editorial` = `0.5`)

`landing_deal` filters part options by `meta.posture` and `surface.shapePosture` (falling back to all options only if exclusions leave zero) and reports the active filter in its summary.

Art direction fields driving `cmp-*` and `mot-*` thresholds:
- `spatial.vmeBalanceRange` and `spatial.balanceStrategy`: set `cmp-balance` bounds and fallback threshold.
- `spatial.figureGround`: sets the `cmp-coverage` fold-0 area band.
- `pacing.maxPrimaryCtasPerViewport`: sets the per-fold limit for `cmp-primary-cta`.
- `pacing.densityProfile` and `pacing.densityAlternationMinCv`: drive `cmp-density-cv` mode and minimum CV.
- `meta.posture`: tightens `cmp-rails` (`classical_swiss`), `cmp-focal` (`expressive_consumer`, `editorial_print`), and forbids spatial overshoot in `mot-expressive-leak` (`utilitarian_dense`, `classical_swiss`).
- `motion.exitToEnterRatio`: sets the `mot-exit-ratio` range.
- `motion.expressiveMomentsMax`: caps overshooting spatial animations for `mot-expressive-leak`.

## Anti-drift checks

`render_check` evaluates slop and drift rules against rendered components and screens:

- **Slop rules** (default `warning`; promoted to `error` when the id is in `antiDrift.bannedPatterns` or listed as `<id>` or `slop-<id>` in any brief `antiReferences[].forbiddenTraits`):
  - `slop-side-tab-stripe`: Thick colored side-tab stripe on an element.
  - `slop-glow-shadow`: Chromatic glow shadow.
  - `slop-gradient-text`: Gradient-clipped text.
  - `slop-eyebrow-number`: Numbered eyebrows (e.g. `01 —`) or decorative trailing arrows; skipped when `surface.ornament.allowEyebrowNumbers` is `true`.
  - `slop-monotonous-spacing`: Screens only; 12 or more spaced elements using 3 or fewer distinct spacing values.
  - `slop-repeated-3col-cards`: Screens only; equal 3-column card rows in two consecutive sections.
- **Drift rules**:
  - `drift-spec` (`warning`): Rendered display-to-body font size ratio is below `typography.h1ToBodyMinRatio`.
  - `drift-exception-budget` (`error`): More elements carry `data-art-exception` than `antiDrift.exceptionBudget`.
  - `drift-exception-kind` (`warning`): `data-art-exception` uses a value other than `focal-bleed`, `scale-rupture`, or `asymmetric-overlap`.

Mark intentional rule-breaking focal moments with `data-art-exception="<kind>"` using `focal-bleed`, `scale-rupture`, or `asymmetric-overlap`, within `antiDrift.exceptionBudget`.

## Layout Measurement and Profiles

- Layout metrics are measured per viewport-height band; the worst band across the rendered document is reported.
- Baseline profile defaults:
  - `marketing`: `minWhitespaceRatio` 0.45 (first viewport 0.30), 6 font sizes, 10 alignment edges, 5 text colors.
  - `dashboard`: `minWhitespaceRatio` 0.35, 8 font sizes, 20 alignment edges, 7 text colors.
  - `mobile`: `minWhitespaceRatio` 0.40, 7 font sizes, 8 alignment edges, 6 text colors.
- Marketing section layout fields:
  - `heroFoldRatio`: default `0.9`; the section after the hero starts at or below 0.9 viewport heights (checked at desktop and mobile).
  - `maxSectionHeightRatio`: default `1.15`; a section other than the hero taller than 1.15 viewport heights (sections over 3 viewports are not flagged).
  - `minSectionHeightRatio`: default `0.6`; a section other than the hero and the last one shorter than 0.6 viewport heights.
  - `maxEdgeImbalancePx`: default `16`; the content column's left and right gaps differ by more than 16px (full-bleed media ignored; skipped when the dealt rhythm is editorial).
- Per-screen layout profile: `screen_upsert` takes `screen.profile` (`marketing`, `dashboard`, or `mobile`).
- `guardrails` `layout.profile` is the project default.
- `guardrails` `layout.profiles` holds per-profile threshold overrides, for example `profiles.marketing.minWhitespaceRatio`.
- Priority: `layout.profiles[screen.profile]` overrides top-level `layout` settings, which override baseline profile defaults.

## Severity Semantics

- Guardrails are evaluated during `validate` and `render_check`.
- Explicit guardrail rules default to `"error"` severity. Violations block review gates (`guardrails`, `fonts`, `tokens`, `kit`, `screens`).
- Sections or rules configured with `severity: "warning"` report issues without blocking gates.
- Layout metrics without explicit thresholds or profile defaults report as warnings. Defining thresholds escalates violations to that section's configured severity (default `"error"`).
- Plain-language `notes` cannot be checked automatically; verify them exclusively through the self-critique loop (`critique_submit`).

## Built-In Forbid IDs

When `pattern` is omitted in a `forbid` entry, `validateGuardrails` resolves these built-in patterns against component and screen HTML:

- `gradient`: Prohibits CSS linear, radial, and conic gradients (`(repeating-)?(linear|radial|conic)-gradient`).
- `text-shadow`: Prohibits `text-shadow`.
- `important`: Prohibits `!\s*important`.
- `emoji`: Prohibits emoji characters (`\p{Extended_Pictographic}`).
- `inline-font-family`: Prohibits inline `font-family\s*:`.

## Deriving Guardrails from Brief and Inspiration

- **Fonts**: Set `maxFamilies` to 1 or 2. Leave `allowedFamilies` unset unless the user named required families; the `fonts` gate decides the families, and `fonts_set` rejects families outside `allowedFamilies` when it is set. Put weight limits in `notes` or rely on `validate` (`font-weights`).
- **Radius**: Set `maxPx` and `allowedPx` matching reference traits (e.g., `maxPx: 0, allowedPx: [0]` for editorial; `maxPx: 4, allowedPx: [0, 2, 4]` for dense dashboards).
- **Color**: Set `maxAccents` (default 1). State dark background preferences (e.g. no pure black) in `notes`.
- **Layout**: Select `profile` (`marketing`, `dashboard`, `mobile`) and supply explicit thresholds where stricter density is needed.
- **Forbid**: Include pattern objects with `id` and `description` to suppress generic AI styling traits.
- **Notes**: Capture non-measurable qualitative invariants (column width limits, header behavior, status indicators).

## JSON Examples

### Multi-Profile Project (Marketing and Dashboard)

Project default layout profile is `dashboard`. Screens override profile via `screen.profile` in `screen_upsert`:
- Landing page (`screen.profile: "marketing"`): enforces `profiles.marketing` (`minWhitespaceRatio: 0.5`, 6 font sizes, 10 alignment edges).
- Dashboard overview (`screen.profile: "dashboard"`): enforces `profiles.dashboard` (`minWhitespaceRatio: 0.35`, 8 font sizes, 18 alignment edges).

```json
{
  "version": 1,
  "fonts": {
    "maxFamilies": 2,
    "severity": "error"
  },
  "radius": {
    "maxPx": 8,
    "allowedPx": [0, 4, 8],
    "severity": "error"
  },
  "color": {
    "maxAccents": 1,
    "severity": "error"
  },
  "layout": {
    "profile": "dashboard",
    "profiles": {
      "marketing": {
        "minWhitespaceRatio": 0.5,
        "maxDistinctFontSizes": 6,
        "maxAlignmentEdges": 10
      },
      "dashboard": {
        "minWhitespaceRatio": 0.35,
        "maxDistinctFontSizes": 8,
        "maxAlignmentEdges": 18
      }
    },
    "severity": "error"
  },
  "forbid": [
    {
      "id": "gradient",
      "description": "Gradients prohibited on controls and surfaces."
    }
  ],
  "notes": [
    "Landing page uses marketing profile with high whitespace ratio.",
    "Dashboard screens use dashboard profile with dense layout thresholds."
  ]
}
```

### Calm Editorial Product

```json
{
  "version": 1,
  "fonts": {
    "maxFamilies": 2,
    "severity": "error"
  },
  "radius": {
    "maxPx": 0,
    "allowedPx": [0],
    "severity": "error"
  },
  "color": {
    "maxAccents": 1,
    "severity": "error"
  },
  "layout": {
    "profile": "marketing",
    "minWhitespaceRatio": 0.5,
    "maxDistinctFontSizes": 5,
    "maxAlignmentEdges": 8,
    "maxDistinctColors": 4,
    "severity": "error"
  },
  "forbid": [
    {
      "id": "gradient",
      "description": "Gradients prohibited in editorial layout."
    },
    {
      "id": "text-shadow",
      "description": "Text shadows prohibited in typography."
    },
    {
      "id": "important",
      "description": "!important declarations prohibited."
    },
    {
      "id": "emoji",
      "description": "Emoji prohibited in copy; use SVG icons."
    },
    {
      "id": "inline-font-family",
      "description": "Inline font-family styles prohibited; use tokens."
    }
  ],
  "notes": [
    "Articles use a single centered reading column capped at 65 characters.",
    "Blockquotes use italic serif with 24px left indent and no vertical border.",
    "Section breaks rely on 48px whitespace rhythm rather than divider lines.",
    "No pure black oklch(0 0 0) background surfaces.",
    "Limit typography to at most 2 font weights."
  ]
}
```

### Dense Dashboard

```json
{
  "version": 1,
  "fonts": {
    "maxFamilies": 1,
    "severity": "error"
  },
  "radius": {
    "maxPx": 4,
    "allowedPx": [0, 2, 4],
    "severity": "error"
  },
  "color": {
    "maxAccents": 1,
    "severity": "error"
  },
  "layout": {
    "profile": "dashboard",
    "minWhitespaceRatio": 0.35,
    "maxDistinctFontSizes": 8,
    "maxAlignmentEdges": 20,
    "maxDistinctColors": 7,
    "severity": "error"
  },
  "forbid": [
    {
      "id": "gradient",
      "description": "Gradients prohibited on controls and surfaces."
    },
    {
      "id": "text-shadow",
      "description": "Text shadows prohibited in data tables and metrics."
    },
    {
      "id": "important",
      "description": "!important declarations prohibited."
    },
    {
      "id": "emoji",
      "description": "Emoji prohibited in status badges; use icons or text."
    },
    {
      "id": "inline-font-family",
      "description": "Inline font-family styles prohibited; use tokens."
    }
  ],
  "notes": [
    "Data grid headers use sticky positioning with 1px divider border.",
    "Numeric metrics right-align and display tabular figures.",
    "Status indicators pair semantic color badges with explicit text labels.",
    "No pure black oklch(0 0 0) background surfaces.",
    "Limit typography to at most 3 font weights."
  ]
}
```

### `guardrails_set` Input (Editorial Posture with Override)

```json
{
  "guardrails": {
    "version": 1,
    "layout": {
      "profile": "marketing",
      "severity": "error"
    }
  },
  "artDirection": {
    "version": 1,
    "meta": {
      "posture": "editorial_print",
      "metaphor": "Architectural monograph",
      "mayaNoveltyBudget": 0.35
    },
    "typography": {
      "h1ToBodyMinRatio": 3.2
    },
    "antiDrift": {
      "bannedPatterns": ["side-tab-stripe", "glow-shadow", "gradient-text", "eyebrow-number"],
      "exceptionBudget": 1
    }
  }
}
```
