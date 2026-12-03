# Tool Calls

Minimal JSON examples for each tool registered in the design-agent MCP server. Use canonical parameter names.

## project_set

Configure project name and target platforms during stage 1 (Brief).

```json
{
  "name": "Acme App",
  "platforms": ["web", "ios"],
  "brief": {
    "kind": "place",
    "trade": "cafe",
    "audience": "Neighbourhood regulars and remote workers",
    "facts": ["Open 8-16 Tue-Sun", "Since 2019"],
    "people": ["Marta Silva"],
    "onlyness": "Roasts single-origin beans in-house every Tuesday for the neighborhood.",
    "thisNotThat": [
      { "trait": "tone", "isThis": "warm and unhurried", "notThat": "folksy or precious" }
    ],
    "antiReferences": [
      {
        "label": "Generic third-wave chain",
        "forbiddenTraits": ["gradient-text", "repeated-3col-cards"],
        "rationale": "Feels templated and impersonal."
      }
    ],
    "gutTest": {
      "items": [{ "refId": "ref-1", "score": 5, "traits": ["generous margins", "sharp corners"] }],
      "contradictions": []
    }
  }
}
```

## inspiration_add

Add an inspiration reference during stage 2 (Inspiration). Automated capture runs for URLs.

```json
{
  "kind": "url",
  "source": "https://example.com",
  "traits": ["4px radius", "single warm accent"]
}
```

## inspiration_get

List all items and marked regions on the canvas board (without an id), or check status, capture details, and region crops for an inspiration item by ID.

List mode:

```json
{}
```

ID mode:

```json
{
  "id": "e3b0c442-98fc-1c14-9afb-4c8996fb9242"
}
```

## guardrails_set

Save guardrails (and optional `artDirection`, stored in `design/art-direction.json`; omitted keeps the existing file) during stage 3 (Guardrails).

```json
{
  "guardrails": {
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
    }
  },
  "artDirection": {
    "version": 1,
    "meta": {
      "posture": "editorial_print",
      "metaphor": "Neighborhood broadsheet"
    },
    "pacing": {
      "densityProfile": "balanced"
    }
  }
}
```

## landing_deal

Deal landing parts during stage 3 (Guardrails) after `project_set` has a brief kind. Avoids options dealt to recent projects of the same kind, filters options by `meta.posture` and `surface.shapePosture` when `design/art-direction.json` exists, and stores the deal in `design/landing.json`. When an inspiration trait or guardrail rules a dealt option out, pass `veto` with `part` and `reason` to deal that part again.

```json
{}
```

Veto an option:

```json
{
  "veto": [
    {
      "part": "button",
      "reason": "Guardrails cap radius at 4px; solid-pill needs full rounding"
    }
  ]
}
```

## fonts_search

Search the curated catalog (about 100 open-licensed Google Fonts families) during stage 4 (Fonts). All parameters are optional. `class` is one of `humanist-sans`, `geometric-sans`, `neo-grotesque`, `grotesque`, `transitional-serif`, `old-style-serif`, `didone`, `slab-serif`, `glyphic`, `mono`, `display`, `script`. `role` is one of `text`, `ui`, `display`, `mono`, `data`. `voice` tags: `neutral`, `technical`, `friendly`, `editorial`, `elegant`, `warm`, `playful`, `authoritative`, `calm`, `bold`, `retro`, `literary`, `geometric`, `humanist`. Entries carry `id`, `family`, `class`, `roles`, `voice`, `weightRange`, `hasItalic`, `xHeightRatio`, `axes`, and `notes`.

```json
{
  "class": "humanist-sans",
  "role": "text",
  "voice": ["calm", "friendly"],
  "subsets": ["latin"],
  "limit": 10
}
```

## fonts_pair

Rank heading/body pairs. Each result has `score` (0 to 100), `verdict` (`accept` at 70 or above, `warn` at 50 to 69, `reject` below 50), `reasons`, and `sizeAdjust` (set when x-heights differ a lot). Same-family choices are valid and score up to about 80. Narrow the field with `headingIds` and `bodyIds`.

```json
{
  "voice": ["calm", "editorial"],
  "subsets": ["latin"],
  "dataHeavy": false,
  "limit": 5
}
```

## fonts_set

Save the font choice. `heading`, `body`, and optional `mono` take catalog ids, upload ids (`upload:<slug>`) or family names. Pass `licenseConfirmed: true` only after the user confirms a web-font license for a proprietary or unknown upload. Requires approved guardrails. Families must be in `guardrails.fonts.allowedFamilies` when that list is set. Pairs with a `reject` verdict are refused. Downloads WOFF2 files and the license into `design/fonts` and writes `design/fonts.json`. Call `await_review` with gate `fonts` afterwards.

```json
{
  "heading": "Newsreader",
  "body": "Inter",
  "rationale": "Compared Newsreader/Inter, Fraunces/Inter, and Inter alone. Fraunces rejected: too playful for a calm brief. Single-family Inter rejected: no contrast between headings and prose.",
  "voice": ["calm", "editorial"],
  "subsets": ["latin"],
  "dataHeavy": false
}
```

## fonts_customize

Build a renamed, modified copy of the `heading`, `body` or `mono` font. Operations (`instance`, `freeze`, `subset`, `spacing`, each at most once) run in that order. Only OFL, Apache and UFL fonts. See [fonts.md](fonts.md#customizing-a-font).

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

## wordmark_create

Outline the brand name in the selected heading (or `body`, `mono`) font as an SVG filled with `currentColor`. `tracking` and `kerning` are in thousandths of an em. Saves `design/brand/wordmark-<name>.svg` and its provenance JSON. See [fonts.md](fonts.md#wordmarks).

```json
{ "text": "Ledger", "axes": { "wght": 680, "opsz": 32 }, "tracking": -20, "kerning": { "Le": -10 }, "features": ["ss01"] }
```

## fonts_upload

Add the user's font files of one family by `paths`, or describe an upload by `id` (`upload:<slug>`). `class`, `roles` and `voice` go together. See [fonts.md](fonts.md#uploaded-fonts).

```json
{
  "paths": ["assets/fonts/AcmeSans-Regular.ttf", "assets/fonts/AcmeSans-Italic.ttf"],
  "class": "humanist-sans",
  "roles": ["text", "ui"],
  "voice": ["friendly", "calm"]
}
```

## icons_libraries

Rank icon libraries during stage 5 (Icons). Without `query`, ranks the seven curated libraries (`neat`, `lucide`, `phosphor`, `hugeicons`, `iconoir`, `tabler`, `lineicons`). With `query`, searches about 280 Iconify sets by id, name, category, author or license, measures and scores up to 5 of them, and lists the rest under `more`; uploaded sets are always scored under `uploads`. Iconify and uploaded results add `licenseStatus` (`allowed`, `attribution`, `approval`). All parameters are optional. `corners` (`rounded` or `sharp`) defaults from guardrails `radius.maxPx`; voice also comes from the approved font classes. `framework` is one of `react`, `vue`, `svelte`, `react-native`, `static`. Each result has `style`, `activeStyle`, `strokeWidth`, `score`, `verdict`, `reasons`, `styles`, `license`, `packages`. See [icons.md](icons.md#how-a-library-is-scored).

```json
{
  "voice": ["calm", "technical"],
  "activeState": true,
  "strokeWidth": 1.5,
  "framework": "react"
}
```

```json
{
  "query": "material",
  "strokeWidth": 2
}
```

## icons_upload

Add the user's own SVG set from `path`: a folder, a `.zip` or one `.svg`, relative to the project root. `name` gives the display name and the id (`upload-<name>`); `id` sets the id directly; `replace` removes the earlier upload with that id. Returns `library`, `grid`, `icons`, measured `styles`, `license` (`id`, `status`, `evidence`) and `skipped` files with reasons. Then call `icons_set` with the returned `library`. See [icons.md](icons.md#your-own-sets).

```json
{
  "path": "assets/acme-icons.zip",
  "name": "Acme"
}
```

## icons_search

Search the chosen library and its secondary sets, or the `libraries` passed, by name, tag and category. Several `queries` check coverage (3 results each). Results carry `name`, `styles`, `tags`, `category`; `noMatch` lists queries with no result. `includeSvg: true` adds each result's `svg` (at most 5 per query) as reference geometry for `icons_create`. In a custom set, results are the icons already drawn, and `toDraw` lists queries to draw with `icons_create`.

```json
{
  "queries": ["home", "search", "settings", "notification", "invoice"],
  "libraries": ["phosphor", "tabler"]
}
```

## icons_set

Save the icon choice to `design/icons.json`. Requires the approved `fonts` gate. `style` defaults to the best style for the brief; `activeStyle` is a filled style for selected states; `strokeWidth` applies only to real strokes; `sizes` default to 16, 20, 24. Takes the same brief parameters as `icons_libraries`. A `reject` score is refused. `library` is a curated id, an Iconify set id (`mdi`, `material-symbols`, `ph`), an uploaded set (`upload-acme`) or `custom` for a set drawn with `icons_create`, with an optional `custom` spec and `name`; an Iconify set is pinned to its npm version and integrity in `icons.json`. `secondary` lists style-matched sets for concepts the library lacks, as ids or `{"library", "style"}`. A set with `licenseStatus` `approval` is refused and a request is written to the canvas: call `await_review` with gate `icon-license`, then `icons_set` again.

```json
{
  "library": "phosphor",
  "style": "regular",
  "activeStyle": "fill",
  "sizes": [16, 20, 24],
  "rationale": "Compared Phosphor, Lucide and Tabler. Lucide rejected: no filled pair for the tab bar. Tabler rejected: 2px line is heavier than the 400-weight body text.",
  "activeState": true
}
```

A custom set, drawn entirely with `icons_create`. Leave out any part of `custom` to take it from guardrails and the body font:

```json
{
  "library": "custom",
  "name": "Acme",
  "custom": { "kind": "stroke", "corners": "sharp", "caps": "square" },
  "rationale": "No library has the square, technical line of the Acme brand. Compared Tabler and Carbon: both round their line ends.",
  "activeState": true
}
```

A library with a secondary set for the icons it lacks. The set must measure like the default style; a refusal names each gap:

```json
{
  "library": "lucide",
  "secondary": ["tabler"],
  "rationale": "Lucide covers 24 of 28 concepts and matches the 500-weight body text. Tabler outline draws the same 2px round line and has the four missing ones."
}
```

## icons_add

Add icons by exact name from `icons_search`. Plain names use the chosen style; objects take `style` (the chosen style or `activeStyle`) and `usage`. `"set:name"` or `set` takes the icon from a secondary set. Returns each icon's `svg` markup to inline, and `missing` names with `suggestions` (secondary sets that have a missing name come first). Writes `design/icons/<style>/<name>.svg` (`design/icons/<set>/<style>/<name>.svg` for a secondary set) and `design/icons/sprite.svg`.

```json
{
  "names": ["house", "magnifying-glass", { "name": "house", "style": "fill", "usage": "active tab" }, "tabler:rocket"]
}
```

## icons_create

Draw an icon the library lacks, after `icons_search` found no fit, or any icon of a custom set. `queries` lists at least 2 terms searched (not needed in a custom set); `style` defaults to the chosen style (or pass the active style); `basedOn` names the library icon the drawing extends. The SVG must pass every custom icon rule ([icons.md](icons.md#drawing-custom-icons)); a refusal lists each issue with its fix. Returns `svg` to inline, `measure` (ink box, extent, library median) and `searched` (top library results per query).

Instead of `svg`, pass `shapes`: `circle` (`r` omitted draws the 20 keyline), `rect` (`keyline` `square`, `portrait` or `landscape`, or `x`, `y`, `width`, `height`; `rx` defaults to the set's radius), `line` (`from`, `to`), `polyline` (`points`, `closed`), `arc` (`r`, `start`, `end` in degrees clockwise from 12 o'clock), `polygon` (`sides`, `r`, `rotation`), `chevron` (`direction`, `size`), `plus` (`size`), `arrow` (`from`, `to`, `head`) and `dot`; `cx` and `cy` default to 12. The server writes the SVG with the set's stroke width, caps and joins, runs chevron and arrow arms at 45° and moves straight strokes onto whole pixels; `built` lists each move. Fill styles take closed shapes only. A refusal includes the built SVG.

```json
{
  "name": "clock",
  "description": "A round clock face with hands at ten past twelve",
  "shapes": [{ "shape": "circle" }, { "shape": "polyline", "points": [[12, 7], [12, 12], [15, 15]] }]
}
```

```json
{
  "name": "invoice-overdue",
  "description": "Document with folded corner and a clock at the lower right: invoice past due",
  "queries": ["invoice overdue", "late payment", "bill clock"],
  "basedOn": "file",
  "usage": "overdue filter",
  "svg": "<svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M7.5 21H6a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h7l3 3v1.5\"/><circle cx=\"16\" cy=\"16\" r=\"6\"/><path d=\"M16 13.5V16l1.5 1.5\"/></svg>"
}
```

## icons_animate

CSS for an icon animation pattern: `draw`, `pop`, `spin`, `pulse`, `bounce`, `wiggle`, `toggle-rotate`, `swap` or `menu-close`. `selector` targets the icon's `<svg>` (the wrapper of both icons for `swap`) and defaults to `.icon-<pattern>`. Returns `css` (with its `prefers-reduced-motion` block), `markup` the CSS expects (such as `pathLength="1"` for `draw`), `trigger`, `durationMs`, `iterations` (`null` for loops) and the `curve` it uses. Rules: [icons.md](icons.md#animating-icons).

```json
{
  "pattern": "swap",
  "selector": ".copy-button .icon-swap"
}
```

## logos_search

Search brand and tool logos in `simple-icons` (one colour) and `logos` (full colour), or the `sources` passed, by name, title and alias. Results carry `ref` (`source:name`), `title`, `variant` (`mark` or `wordmark`), `width`, `height`, `color` (`oklch()`) and `license` with `licenseStatus`.

```json
{
  "queries": ["stripe", "github", "slack"]
}
```

## logos_add

Add logos by `ref` from `logos_search`; a plain name is looked up in `simple-icons`, then `logos`. Objects take `source`, `title` (the brand's spelling for `aria-label`) and `usage`. Returns each logo's `svg` to inline, with `color` (`oklch()`) and `guidelines` when the source has them. Writes `design/logos/<source>/<name>.svg`, `design/logos.json` and `design/logos/credits.json`. A logo whose own license needs approval is listed under `held` while the rest are added; call `await_review` with gate `icon-license`, then `logos_add` again with that logo.

```json
{
  "names": ["simple-icons:stripe", { "name": "logos:github-icon", "title": "GitHub", "usage": "integrations grid" }]
}
```

## motion_curve

Pick motion from words, or read a curve in words. `words` picks a published curve by feel (`snappy`, `smooth`, `bouncy`, `emphasized`, `productive`, `linear`), role (`enter`, `exit`, `move`) and size (`small`, `medium`, `large`) and returns `easing`, `durationMs` and `motion.*` entries to pass to `tokens_set`; an enter adds its exit curve at `0.7x` duration. Bouncy words return a spring token and its settle time. `role` and `size` override what the words say. `easing` returns start and end speed, overshoot, anticipation and the three nearest published curves. With neither, it lists the library: Material 3, Carbon, Fluent 2 (corrected Max/Mid/Min tokens) and Apple springs, plus Material 3, Carbon and Fluent duration tokens.

```json
{
  "words": "snappy dropdown open"
}
```

```json
{
  "easing": "cubic-bezier(0.34, 1.56, 0.64, 1)"
}
```

## tokens_set

Write design tokens during stage 6 (Tokens). Refused until the `fonts` gate is approved. Merges by default; pass `"replace": true` to overwrite the entire file. Result reports groups added, changed, and removed.
Refused (`locked-node`) when the change touches locked nodes or anything upstream of them; results list any nodes that became `stale_upstream_changed`.

```json
{
  "tokens": {
    "color": {
      "text": {
        "primary": {
          "$value": "oklch(0.2101 0.0318 264.66)",
          "$type": "color"
        }
      },
      "surface": {
        "base": {
          "$value": "oklch(1 0 0)",
          "$type": "color"
        }
      }
    },
    "font": {
      "family": {
        "base": {
          "$value": "Inter, sans-serif",
          "$type": "fontFamily"
        }
      },
      "size": {
        "base": {
          "$value": "16px",
          "$type": "dimension"
        }
      }
    },
    "space": {
      "4": {
        "$value": "16px",
        "$type": "dimension"
      }
    },
    "radius": {
      "sm": {
        "$value": "4px",
        "$type": "dimension"
      }
    },
    "motion": {
      "duration": {
        "fast": {
          "$value": "120ms",
          "$type": "duration"
        },
        "base": {
          "$value": "200ms",
          "$type": "duration"
        }
      },
      "easing": {
        "standard": {
          "$value": [0.2, 0, 0, 1],
          "$type": "cubicBezier"
        }
      }
    }
  }
}
```

## component_upsert

Create or update a kit component during stage 7 (Kit). Every declared state must look different from default. The component html is rendered once per state inside a wrapper div with class `state-NAME` and attribute `data-state="NAME"`.
Refused (`locked-node`) when the change touches locked nodes or anything upstream of them; results list any nodes that became `stale_upstream_changed`.

```json
{
  "component": {
    "id": "button",
    "name": "Button",
    "description": "Primary action button with interactive and loading states",
    "variants": ["primary"],
    "states": ["default", "hover", "pressed", "focus", "disabled", "loading"],
    "tokens": [
      "color.accent.base",
      "color.accent.hover",
      "color.accent.pressed",
      "color.accent.focus",
      "color.text.inverse"
    ],
    "html": "<style>.btn { display: inline-flex; align-items: center; gap: 8px; padding: 8px 16px; border: none; border-radius: 4px; background: var(--color-accent-base); color: var(--color-text-inverse); cursor: pointer; } [data-state=\"hover\"] .btn { background: var(--color-accent-hover); } [data-state=\"pressed\"] .btn { background: var(--color-accent-pressed); } [data-state=\"focus\"] .btn { outline: 2px solid var(--color-accent-focus); outline-offset: 2px; } [data-state=\"disabled\"] .btn { opacity: 0.5; cursor: not-allowed; } .btn .spinner { display: none; width: 12px; height: 12px; border: 2px solid currentColor; border-right-color: transparent; border-radius: 50%; } [data-state=\"loading\"] .btn .spinner { display: inline-block; }</style><button class=\"btn\"><span class=\"spinner\" aria-hidden=\"true\"></span><span>Submit</span></button>"
  }
}
```

## component_remove

Remove a component from the kit by ID.
Refused (`locked-node`) when the change touches locked nodes or anything upstream of them; results list any nodes that became `stale_upstream_changed`.

```json
{
  "id": "button"
}
```

## screen_upsert

Create or update a screen during stage 8 (Screens). Set `profile` to `marketing`, `dashboard`, or `mobile`.
Refused (`locked-node`) when the change touches locked nodes or anything upstream of them; results list any nodes that became `stale_upstream_changed`.

```json
{
  "screen": {
    "id": "overview",
    "name": "Overview",
    "profile": "dashboard",
    "components": ["button"],
    "html": "<main class=\"p-6\"><h1 class=\"text-xl\">Overview</h1><button class=\"btn\">Submit</button></main>"
  }
}
```

## screen_remove

Remove a screen and its critiques by ID. Refused while the screen has unresolved comments in an open `screens` review.
Refused (`locked-node`) when the change touches locked nodes or anything upstream of them; results list any nodes that became `stale_upstream_changed`.

```json
{
  "id": "probe"
}
```

## validate

Run deterministic validation across tokens, components, copy, and guardrails. Takes no parameters.

```json
{}
```

## canvas_open

Get the local canvas URL to share with the user. Takes no parameters.

```json
{}
```

## render_check

Render target documents headlessly and measure metrics. Results are compact by default; pass `detail: true` for full per-entry metrics. `target` is an object with `kind` (`"kit"`, `"component"`, or `"screen"`) and optional `id`. The rules `text-overlap`, `text-clipped`, and `horizontal-overflow` are errors that block kit and screens gates (intentional overlap is exempted by `data-allow-overlap`).

```json
{
  "target": {
    "kind": "kit"
  }
}
```

Kit render with desktop and mobile viewports:

```json
{
  "target": {
    "kind": "kit"
  },
  "viewports": ["desktop", "mobile"]
}
```

Screen render example:

```json
{
  "target": {
    "kind": "screen",
    "id": "overview"
  }
}
```

## critique_submit

Submit self-critique for kit or screen. Requires matching render hash. The hash is the value render_check returned for this target. Checklist requires at least 10 items each with `id`, `pass`, and `evidence` (2 shown below; minimum 10). Strengths and weaknesses hold at most 3 items each.

```json
{
  "target": {
    "kind": "kit",
    "id": "kit"
  },
  "hash": "a1b2c3d4e5f60718",
  "checklist": [
    {
      "id": "hierarchy-focal-point",
      "pass": true,
      "evidence": "Primary button in hero is dominant saliency peak under 8px blur."
    },
    {
      "id": "space-alignment-edges",
      "pass": true,
      "evidence": "2 left alignment edges measured across controls column; within 3-edge limit."
    }
  ],
  "strengths": [
    "Single accent hue focuses attention on main call to action."
  ],
  "weaknesses": [
    "Secondary button border contrast is near minimum threshold in dark mode."
  ],
  "fixes": [
    "Boosted dark mode border token contrast."
  ],
  "rationale": [
    {
      "decision": "Single accent palette",
      "why": "Restricts bright color to primary action for quick visual orientation.",
      "rejected": ["Multi-color scheme that diluted focal hierarchy."],
      "tradeoff": "Status tags rely on icons and text rather than distinct accents."
    }
  ]
}
```

## await_review

Request human review at a gate (`guardrails`, `fonts`, `tokens`, `kit`, or `screens`). Gate `icon-license` is not a stage: open it when `icons_set` or `logos_add` asks for license approval; a `changes` decision means the user declined the license, so pick another set. Refuses to open a gate while user comments are unanswered; reply to every open thread with `reply_comment` before retrying.

```json
{
  "gate": "guardrails"
}
```

## get_feedback

Check for open and unsent canvas review comments between gates. Takes no parameters. Comment targets include kind `"kit"` with id `"kit"` for kit-wide notes, kind `"font"` with id `heading`, `body`, or `mono` for font notes, and kind `"icon"` with the icon name for icon notes.
Returns comments sorted by triage (`do`, `try`, `consider`, then untriaged) with `triageCounts`.

```json
{}
```

## reply_comment

Reply to a pinned review comment thread on canvas. Use `parentId`, not `commentId`.

```json
{
  "parentId": "c-101",
  "body": "Updated button padding to 12px horizontal per feedback."
}
```

## checkpoint

Snapshot every design JSON file content-addressed under `design/.history` (fonts, icons, inspiration, and renders are referenced, not copied). Identical snapshots are not duplicated.

```json
{
  "label": "Before accent color change"
}
```

## rollback

Restore tracked design files from a checkpoint. Never restores `design/state.json` (locks and proposals survive), and takes a safety checkpoint first. Refuses (`locked-node`) if the restore touches locked nodes unless `unlockApproved: true` is passed after the user agrees to unlock the listed nodes.

```json
{
  "id": "20260601T120000000Z-abcdef12",
  "unlockApproved": false
}
```

## scope_lock

Lock, unlock, or list design state nodes (`direction`, `fonts`, `tokens:GROUP` using the first two path segments, `component:ID`, `screen:ID`, and `section:SCREEN#SECTION` for each `data-section` element). Locking `screen:ID` includes its sections. Only lock or unlock when the user asks.

```json
{
  "action": "lock",
  "ids": ["component:button"],
  "reason": "User approved button"
}
```

## diff_iterations

Compare two checkpoints, or a checkpoint against `"current"`, by file, token group, and design graph node.

```json
{
  "from": "20260601T120000000Z-abcdef12",
  "to": "current"
}
```

## feedback_propose

Propose 2 or 3 distinct falsifiable hypotheses before mutating approved work for client feedback. Each hypothesis includes `statement`, `predicts`, `evidence` (from `render_check` rules or metrics), and `targets` (node IDs), plus optional `commentIds`; the response computes `blastRadius` and `lockedImpact` for the user to choose from.

```json
{
  "feedback": "The hero feels cheap.",
  "commentIds": ["c-104"],
  "hypotheses": [
    {
      "statement": "Accent saturation is overpowering the hero surface.",
      "predicts": "Lower vivid area on the hero in render_check.",
      "evidence": ["render_check: color-vivid-area 14% on section:home#hero"],
      "targets": ["tokens:color.accent"]
    },
    {
      "statement": "Hero heading lacks scale contrast against body copy.",
      "predicts": "Larger type scale step between hero h1 and body.",
      "evidence": ["render_check: typ-hero-ratio warning"],
      "targets": ["section:home#hero"]
    }
  ]
}
```

## patch_scoped

Apply a user-confirmed hypothesis from `feedback_propose` to approved work, checkpointing automatically before writing. Refuses changes to approved nodes without a confirmed proposal (`confirm-before-mutate`), changes outside the chosen hypothesis's blast radius (`out-of-scope`), and locked nodes without `unlockApproved: true` (`locked-node`). Pass the user's own words as `confirmation`. `changes` accepts `tokens` (deep merged), `components`, `removeComponents`, `screens` and `removeScreens`; draft-only changes need no proposal.

```json
{
  "proposalId": "prop-20260601T120000Z-a1b2c3",
  "hypothesis": 0,
  "confirmation": "Go with option A, keep the button locked.",
  "unlockApproved": false,
  "changes": {
    "tokens": {
      "color": {
        "accent": {
          "500": {
            "$value": "oklch(0.55 0.12 250)",
            "$type": "color"
          }
        }
      }
    }
  }
}
```

## branch_fork

Fork 2 to 3 divergent design branches (full token files plus optional `artDirection`) under `design/branches/<id>/` for side-by-side comparison in the canvas Branches view without touching `tokens.json`. Enforces the Vendi diversity gate (`0.70 * N`; refuses with `branch-diversity` and `closestTraits` per pair whose kernel similarity exceeds `0.50`). Emits Verbalized Sampling warnings `branch-probability-sum` when probabilities sum above `1.01` and `branch-no-tail` when no branch has `probability <= 0.25`. Pass `replace: true` to overwrite existing branches (`branches-exist` otherwise).

```json
{
  "branches": [
    {
      "id": "editorial",
      "label": "Editorial",
      "rationale": "Warm serif direction",
      "probability": 0.6,
      "tokens": {
        "color": {
          "accent": {
            "$value": "oklch(0.5054 0.1905 27.52)",
            "$type": "color"
          }
        }
      }
    },
    {
      "id": "swiss",
      "label": "Swiss",
      "rationale": "Crisp high-contrast grid",
      "probability": 0.2,
      "tokens": {
        "color": {
          "accent": {
            "$value": "oklch(0.4882 0.2172 264.38)",
            "$type": "color"
          }
        }
      }
    }
  ]
}
```

## branch_merge

Pick trait sets (`color`, `typography`, `spacing_grid`, `surface_shape`, `motion`) from forked branches or `"base"` (plus optional `artDirectionFrom`), run post-merge recoupling (`baseline-snap`, `concentric-radius`, `apca-recheck`) when more than one source is used, write `tokens.json` (and optional `art-direction.json`), checkpoint, record a Design Decision Record (`ddr` with at least 2 distinct `alternatives`) in `design/decisions.json`, remove branches unless `keepBranches: true`, and sync design state. Refuses (`locked-node`) if the merge touches locked nodes unless `unlockApproved: true` is passed after the user agrees to unlock them.

```json
{
  "picks": {
    "color": "editorial",
    "typography": "swiss"
  },
  "ddr": {
    "title": "Hybrid token merge",
    "context": "Combined warm palette with crisp type",
    "decision": "Take color from editorial and typography from swiss",
    "alternatives": [
      {
        "option": "Pure editorial",
        "whyRejected": "Display scale too large for dense tables"
      },
      {
        "option": "Pure swiss",
        "whyRejected": "Cool blue palette felt too clinical"
      }
    ]
  }
}
```

## branch_discard

Discard forked branches under `design/branches/`. Pass `ids` to remove specific branches, or omit `ids` to remove all branches. Reports `removed` and `unknown` IDs.

```json
{
  "ids": ["editorial"]
}
```

## decision_record

Record a Design Decision Record (DDR) in `design/decisions.json` (listed in the canvas Decisions view) with at least 2 distinct rejected `alternatives` and why each lost. Optional `consequences`, `nodes`, `commentIds`, and `supersedes` (marks an earlier decision `superseded`; refuses unknown IDs with `unknown-decision`).

```json
{
  "title": "Primary CTA color",
  "context": "Need clear contrast on light cards",
  "decision": "Use deep cobalt oklch(0.4882 0.2172 264.38)",
  "alternatives": [
    {
      "option": "Amber gold",
      "whyRejected": "Low contrast on white"
    },
    {
      "option": "Emerald green",
      "whyRejected": "Reserved for success states"
    }
  ]
}
```

## export

Export design tokens to code formats (`css`, `tailwind`, `swift`, `compose`).

```json
{
  "format": "css"
}
```
