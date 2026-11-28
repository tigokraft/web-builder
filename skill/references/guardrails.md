# Design Guardrails

Guardrails define machine-enforced constraints in `design/guardrails.json`. They establish hard visual boundaries across typography, corner treatment, color limits, layout density, and prohibited styling patterns before tokens and components are authored.

## Schema

`design/guardrails.json` requires top-level `version: 1` and supports six optional sections:

- `version`: Literal `1` (required).
- `fonts`: `maxFamilies` (number), `allowedFamilies` (string array, normally unset), `severity` (`"error"` | `"warning"`).
- `radius`: `maxPx` (number), `allowedPx` (number array), `severity` (`"error"` | `"warning"`). Pill radii (>= 9999px) are exempt.
- `color`: `maxAccents` (number), `severity` (`"error"` | `"warning"`).
- `layout`: `profile` (`"marketing"` | `"dashboard"` | `"mobile"` as project default), optional `profiles` map (`marketing`, `dashboard`, `mobile`) for per-profile threshold overrides, `minWhitespaceRatio` (number 0 to 1), `maxDistinctFontSizes` (number), `maxAlignmentEdges` (number), `maxDistinctColors` (number), `maxSectionHeightRatio` (number), `minSectionHeightRatio` (number), `heroFoldRatio` (number), `maxEdgeImbalancePx` (number), `severity` (`"error"` | `"warning"`).
- `forbid`: Array of objects with `id` (string), `description` (string), optional `pattern` (regex source string), and optional `severity` (`"error"` | `"warning"`).
- `notes`: Array of plain-language strings.

Rules not modeled as explicit schema fields (such as font weight counts or banning pure black surfaces) belong in `notes` or rely on `validate`, which enforces core design rules like `font-weights`.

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
    "No pure black #000000 background surfaces.",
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
    "No pure black #000000 background surfaces.",
    "Limit typography to at most 3 font weights."
  ]
}
```
