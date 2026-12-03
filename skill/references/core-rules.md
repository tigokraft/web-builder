# Core Design Rules

Cross-platform invariant design rules enforced by design tokens and component validators.

## Spacing

- Base unit is 4px with an 8px rhythm for layout (`spacing-grid`) [Material 3] [IBM Carbon] [Atlassian].
- Material 3 uses a 4dp baseline grid and 8dp layout grid (`spacing-grid`) [Material 3].
- IBM Carbon uses a 2x grid with an 8px base (`spacing-grid`) [IBM Carbon].
- Atlassian uses an 8px base grid with 4px half steps for tight spaces (`spacing-grid`) [Atlassian].
- Components and layouts must reference spacing tokens only, never hardcoded raw spacing values (`raw-spacing`) [Figma].
- Rendered spacing checks: see [craft-checks.md](craft-checks.md#spacing).

## Radius and corners

- Pick one corner radius scale and use only values from that scale (`radius-scale`) [Material 3].
- Material 3 shape scale: none 0, extra-small 4, small 8, medium 12, large 16, extra-large 28, full (`radius-scale`) [Material 3].
- Components must reference radius tokens only, never hardcoded raw radius values (`raw-radius`) [Figma].
- Concentric corners: inner radius equals outer radius minus padding between them ($R_{inner} = R_{outer} - P$) (`concentric`) [Apple HIG].
- Never put the same radius on a container and the element inside it (`concentric`) [Apple HIG].
- Rendered control and corner checks: see [craft-checks.md](craft-checks.md#controls-and-corners).

## Color

- Define primitives (palette) then semantic tokens with role names like `text.primary` and `surface.raised` [Figma] [Material 3].
- Components reference semantic tokens only, never primitive palette values or raw values [Figma] [Material 3].
- Components must not use raw color literals; reference `var(--color-...)` (`raw-color`) [Figma].
- Every color is `oklch(L C h)` or `oklch(L C h / a)`: tokens (light and dark), screen CSS, inline styles, SVG fills and strokes. Hex, `rgb()`, `hsl()`, `hwb()`, `lab()`, `lch()`, `oklab()`, `color()` and named colors fail `color-format` (error), as do gradients or `color-mix()` interpolated in anything but `oklch` or `oklab`. `transparent` and `currentColor` are allowed.
- Every foreground role has a paired on-role (e.g. `on-primary` on `primary`) (`contrast-on`) [Material 3].
- Light and dark modes are defined for every semantic token (`dark-mode`) [Material 3].
- One accent hue; a second accent hue is permitted only with a stated semantic role (`accent-count`) [Material 3].
- `color.border.*` is for borders that identify a control or its state (input outlines, checkbox boxes, selected state); 3:1 against adjacent surfaces (`contrast-ui`) [WCAG 2.2 SC 1.4.11].
- `color.divider.*` is for decorative separators and card outlines that are not the only way to identify a component; no contrast minimum, still needs a dark value (`dark-mode`) [Design system practice].
- Rule of thumb: if removing the line would hide what is clickable or its state, it is a border; otherwise it is a divider [Design system practice].
- Do not use pure black `#000` for dark backgrounds of large surfaces unless OLED is the intent [Material 3] [Apple HIG].
- Avoid pure gray text on colored backgrounds; tint neutral text toward the background hue [Material 3].
- Write palettes as OKLCH ramps (`oklch()`; exports write `oklch()` with no sRGB fallback, and only SwiftUI and Compose exports convert to sRGB numbers because those platforms have no OKLCH constructor), validated by `validate` and `tokens_set` (`color-ramp-lightness`, `color-ramp-hue`, `color-ramp-alignment`, `color-gamut`).
- Numeric color ramps (`>= 3` steps) must step lightness monotonically (`error`) with `>= 0.025 L` between adjacent steps (`warning`) (`color-ramp-lightness`).
- Chromatic ramp steps (`C >= 0.03`) stay within `5°` of the middle step (`15°` with `$extensions["design-agent"].hueShift`) (`color-ramp-hue`, warning).
- Matching step numbers across ramps stay within `0.04 L` (`color-ramp-alignment`, warning).
- Out-of-sRGB-gamut tokens suggest a gamut-mapped fallback (`color-gamut`, warning; `error` on `text`, `surface`, `bg`, `accent` when clipping shifts hue `> 4°`).
- When dark canvas `L < 0.25`, surface ladder (`sunken`, `canvas`, `base`, `default`, `raised`, `elevated`, `overlay`, `popover`, `modal`) must get lighter (`error`) by `<= 0.08 L` per step (`warning`) (`dark-elevation`).
- When dark canvas `L < 0.25`, dark `color.accent.*`, `primary`, and `brand` chroma stays `<= 0.85x` light chroma and `<= 0.200` (`dark-chroma`, warning).
- When dark canvas `L < 0.25`, `color.accent.*`, `primary`, `brand` and `link` reach APCA `|Lc| >= 60` against it as text, link or icon tokens and `>= 30` as fills; a light-mode accent with no dark value is checked as-is (`dark-accent-lightness`, warning).
- Solid status colors (danger/error, warning, success, info; tints, containers and foregrounds excluded) stay `>= 0.08` apart in OKLab under normal vision and simulated protanopia, deuteranopia and tritanopia [Machado 2009], in light and dark (`color-cvd`, warning). Separate them in lightness, not only hue, and pair every status color with an icon or label [WCAG 2.2 SC 1.4.1].
- Danger, warning and success hues stay `>= 30°` apart (`color-status-hue`, warning).
- Neutral tokens (`text`, `surface`, `bg`, `border`, `divider`, and gray-like ramps such as `gray`, `slate`, `zinc`) stay at chroma `<= 0.035`; tint toward the brand at `0.005–0.025` (`color-neutral-chroma`, warning).

## Contrast

- Text requires at least 4.5:1 contrast against its background (`contrast-text`) [WCAG 2.2 SC 1.4.3].
- APCA text contrast requires `|Lc| >= 75` for body (`color.text`, `primary`, `default`, `body`, `base`; `+10` to `85` for near-white `oklch(0.95 0 0)+` light-on-dark body copy) and `>= 60` for other `color.text.*` tokens (`apca-text`, error).
- `color.text.disabled` is exempt from `contrast-text` [WCAG 2.2 SC 1.4.3 (inactive components)] and `apca-text`; it should still read as dimmer than `color.text.secondary`.
- Large text (24px regular or 18.66px bold) requires at least 3:1 contrast against its background (`contrast-text`) [WCAG 2.2 SC 1.4.3].
- Non-text UI components and graphical objects require at least 3:1 contrast against adjacent colors (`contrast-ui`) [WCAG 2.2 SC 1.4.11].
- Control borders (`color.border.*`) must achieve 3:1 contrast against adjacent surfaces; decorative separators (`color.divider.*`) have no contrast minimum (`contrast-ui`) [WCAG 2.2 SC 1.4.11].
- APCA UI contrast requires `|Lc| >= 30` for interactive `color.border.*` and `color.focus.*` (`error`), and `|Lc| >= 15` for `color.divider.*` and `subtle` borders (`warning`) (`apca-ui`).
- Focus indicators require at least 3:1 contrast against adjacent colors (`contrast-ui`) [WCAG 2.2 SC 1.4.11].

## Typography

- Use one modular scale (e.g. 1.125 to 1.25 for UI, larger for editorial) across typography tokens (`type-scale`) [Typography practice].
- Limit typography to at most 3 font weights (`font-weights`) [Typography practice].
- Body text must be at least 16px on web, 17pt on iOS, and 16sp on Android (`body-size`) [Apple HIG] [Material 3] [W3C Web].
- Body text must be at least 16px for prose and inputs; non-prose UI text may go down to 12px but never below (`font-size-min`) [Typography practice].
- Body line height must be between 1.4 and 1.6 (`line-height`, error) [Typography practice].
- Layouts must survive user overrides of line height 1.5, paragraph spacing 2x, letter spacing 0.12em, word spacing 0.16em [WCAG 2.2 SC 1.4.12].
- Line length targets 45 to 75 characters and fails above 80 (`measure`, render rule) [Typography practice] [WCAG 2.2 SC 1.4.8, AAA: 80 characters max].
- Rendered typography checks: see [craft-checks.md](craft-checks.md#typography).

## Targets

- Minimum interactive target size is 24 by 24 CSS px for Level AA (`hit-target`) [WCAG 2.2 SC 2.5.8].
- Enhanced interactive target size is 44 by 44 CSS px for Level AAA (`hit-target`) [WCAG 2.2 SC 2.5.5].
- Apple iOS touch targets must measure at least 44 by 44 pt (`hit-target`) [Apple HIG].
- Material Android touch targets must measure at least 48 by 48 dp (`hit-target`) [Material 3].
- Rendered usability checks (labels, opt-ins, links, targets, dialogs, actions): see [craft-checks.md](craft-checks.md#usability).

## States

- Interactive components must define default, hover, pressed, focus-visible, and disabled states (`states`) [Material 3].
- Components with async data or collections must define loading, empty, and error states (`states`) [Material 3].
- Material 3 state layer opacities: hover 8%, focus 10%, pressed 10%, dragged 16% (`states`) [Material 3].

## Elevation

- Limit elevation to few levels (3 to 5) [Material 3].
- In dark mode, express elevation with lighter surfaces, not only shadows (`dark-mode`) [Material 3].
- Build each elevation level from 2–4 shadow layers (a tight contact layer plus wider, softer ones), not one large blur (`srf-shadow-single`) [Josh Comeau, Designing Beautiful Shadows].
- Rendered surface and shape checks: see [craft-checks.md](craft-checks.md#surface-and-shape).

## Motion

- UI transition durations must be roughly 100 to 300ms [Material 3] [Apple HIG].
- Respect reduced motion preferences by disabling or simplifying movement [WCAG 2.2 SC 2.3.3].
- Animate only compositor properties (`transform`, `opacity`), never layout properties (`mot-layout-property`) or `transition: all` (`mot-transition-all`), and never overshoot effect properties (`mot-effects-overshoot`).
- Keep interactive durations `<= 400ms` and all durations `<= 1000ms` (`mot-duration`), exits at `0.5–0.75x` enter (`mot-exit-ratio`), and stagger steps at `20–50ms` within `500ms` total (`mot-stagger`).
- Choose curves from published sets rather than inventing them: `motion_curve` maps words such as "snappy" or "calm" to Material 3, Carbon, Fluent 2 or Apple values and reads any curve back as words.
- Endless or `> 5s` autoplaying movement needs a pause control, and movement must stop under `prefers-reduced-motion: reduce` (`mot-loop`, `mot-reduced-motion-ignored`, checked in the rendered page) [WCAG 2.2 SC 2.2.2, 2.3.3].
- Author spring easings as `motion.easing.*` spring tokens compiled to `linear()`, and keep overshooting spatial motion out of `dashboard`/`utilitarian_dense`/`classical_swiss` contexts (`mot-expressive-leak`); see [craft-checks.md](craft-checks.md#motion-physics).

## Composition

- Align block edges to shared vertical grid rails (`cmp-rails`, `cmp-grid-snap`, `cmp-orphan-edge`) and avoid parallel `1–4px` double borders (`cmp-double-border`).
- Keep at most one primary filled CTA per viewport fold (`cmp-primary-cta`), `<= 5` cognitive chunks per fold (`cmp-chunks`), and a clear fold-0 focal element (`cmp-focal`).
- Balance visual weight (`cmp-balance`), fold-0 coverage (`cmp-coverage`), and section density variation (`cmp-density-cv`) per screen; see [craft-checks.md](craft-checks.md#composition).

## Consistency

- The same thing looks and behaves the same everywhere [Design system practice].
- Icon stroke weight matches adjacent text weight [Apple HIG] [Material 3].
- Use one icon set across the entire system [Design system practice].

## Token naming

- Separate tokens into primitive palette values and semantic tokens with role names [Figma] [Material 3].
- Semantic color groups: `color.text.*`, `color.surface.*`, `color.bg.*`, `color.border.*`, `color.divider.*`, `color.focus.*`, `color.accent.*`, `color.on.*` [Design system practice].
- Every token path a component lists must exist in tokens.json (`token-ref`) [Design system practice].
- Token paths use dot notation (e.g. `color.text.primary`, `surface.raised`) [W3C DTCG].
- Tokens use DTCG format with `$value` and `$type` properties [W3C DTCG].
- Dark values are declared in `$extensions` under `design-agent.modes.dark` (`dark-mode`) [W3C DTCG].
