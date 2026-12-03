# Deep research prompt: type design, icons and motion

Paste everything below the line into Gemini Deep Research. Save the report as `docs/research/type-icons-motion.md`.

---

# Research brief: letting an LLM design agent draw typefaces and icons, and create animation with a real grasp of easing curves

## Output format

Text only. No charts, graphs, curve plots, diagrams, images, infographics or generated visuals of any kind. Use headings, prose, bullet lists and plain markdown tables. Write formulas and curve definitions as plain text or inline code (for example `cubic-bezier(0.2, 0, 0, 1)`).

## Context

I build `design-agent`, an MCP server that has an LLM agent produce design systems: tokens, a component kit, screens and landing pages. Results are checked on the source files and on the rendered DOM in headless Chromium. Font files are parsed with fontTools-equivalent tooling, SVG is parsed into geometry, and CSS is parsed for transitions and keyframes.

What exists today:

- **Icons**: the agent draws static SVG icons itself, either to fill gaps in a chosen library or as a fully custom set. Each icon is checked on a 24-unit grid:
  - allowed SVG elements only; ink inside 1–23
  - bounding box centered within 1 unit; center of gravity within 2 units of (12, 12)
  - largest side and ink coverage within the library's measured percentile bands
  - minimum gap between shapes of 0.75 stroke widths
  - segment count under the 95th percentile; corner radius rules per style
  - at most 12 shapes

  Custom sets are checked against curated bands until 8 icons are approved, then against those icons.
- **Fonts**: the agent picks from a curated catalog of open-license fonts, pairs them, and customizes them: it instances variable axes, freezes OpenType features, subsets, and adjusts spacing. Users can upload fonts. It cannot draw glyphs.
- **Motion**: springs are authored as tokens (`duration` and `bounce`, unit mass, `k = (2π/T)²`, `ζ = 1 − bounce`) and compiled to CSS `linear()` with Ramer-Douglas-Peucker simplification. Checks reject:
  - overshooting curves on color and opacity
  - animating layout properties and `transition: all`
  - durations over 1000 ms, and interactive durations over 400 ms
  - exit/enter ratios outside 0.5–0.75
  - stagger steps outside 20–50 ms
  - expressive overshoot in dense or utilitarian contexts

  The agent cannot yet design or reason about a curve beyond these limits, and icons are static.

I want the agent to (a) design custom type, (b) draw better icons and animate them, and (c) create UI animation with a working understanding of Bézier curves and springs, at a quality a professional type designer, icon designer or motion designer would accept. I need to know what is feasible, what the craft rules are, and which of them can be checked automatically.

## Part A: type design

1. **Scope tiers.** Compare feasibility and risk for:
   - a wordmark or logotype (a few glyphs)
   - a display face for headlines (caps, lowercase, figures, basic punctuation)
   - a full text family (Latin Extended, several weights, kerning)

   Where does LLM-drawn output stop being credible?
2. **Generation approaches.** Compare:
   - drawing outlines directly as SVG or UFO glyphs
   - parametric or skeleton-based systems (Metafont/Metapost, Prototypo-style parametric fonts, stroke expansion around skeletons)
   - deriving from open-license masters (modifying or extending OFL fonts, adding alternates, interpolating masters)
   - recent ML font-generation research (DeepVecFont, DualVector, VecFusion, diffusion- and LLM-based glyph generation, 2023–2026)

   For each, cover quality ceiling, consistency across glyphs, tooling (fontTools, fontmake, UFO, glyphsLib, opentype.js) and licensing. That includes OFL Reserved Font Names and what derived fonts may be called.
3. **Craft rules a checker could measure.** Give formulas and tolerances:
   - stem and hairline consistency, and the contrast ratio
   - overshoot at round and pointed shapes (typical % of cap-height or x-height)
   - optical corrections: horizontal stems thinner than vertical stems, ink traps, tapering joins
   - x-height, cap-height and ascender/descender proportions
   - sidebearings and spacing methods (Tracy, Sousa, autospacing algorithms such as HT Letterspacer)
   - kerning-pair coverage
   - vertical metrics for the web (`hhea`, `typo`, `win` and their alignment)
   - point-structure hygiene: extremes, direction, no overlaps, smooth curve continuity
   - hinting, or the decision not to hint for the web
4. **Variable fonts.** Designing masters and axes (weight, width, optical size), interpolation compatibility (same point count, order and direction), and checking intermediate instances for kinks.
5. **Process.** How do professional type designers sequence the work? Start from control characters (n, o, H, O), then expand. Proof with spacing strings, waterfall and text proofs. Encode that sequence as agent stages with review gates, and say what a human reviewer should see at each gate.
6. **Evaluation.** Is there a measurable proxy for quality? Cover consistency metrics across glyphs, OCR or recognition legibility, and comparison against reference fonts by measured features.

## Part B: static icon craft

1. **Craft rules beyond the current checks.** Cover:
   - keyline shapes (circle, square, portrait and landscape rectangles) and how Material, Apple SF Symbols, Phosphor, Lucide and IBM size each one for equal optical weight
   - pixel-grid alignment at 16, 20 and 24 px
   - stroke terminals, corner treatment and angle conventions (for example 45° and 30°)
   - optical weight balance across a set
2. **Multiple sizes and weights.** How do systems handle optical sizes (SF Symbols weights and scales, Material Symbols grade and optical size axes)? Can an agent derive the variants from one master, and what corrections does each size need?
3. **Styles beyond stroke and fill.** Cover duotone and two-tone icons: the rules for each and what goes wrong.
4. **Recognition.** What does the evidence (NN/g, ISO 9186, icon usability studies) say about labels, familiar metaphors and new metaphors? How should an agent decide when a new metaphor is acceptable?

## Part C: Bézier curves, springs and easing

1. **The math an agent needs.**
   - Cubic Bézier definition, De Casteljau evaluation, and how CSS `cubic-bezier(x1, y1, x2, y2)` maps time to progress: solving x(t) = time with Newton-Raphson plus a bisection fallback, as in WebKit's UnitBezier.
   - Velocity at the start and end of a curve from its control points; what makes a curve overshoot.
   - Joining curves smoothly (C1 and G1 continuity) when one animation hands off to another.
   - Converting between Bézier curves, springs and CSS `linear()`, and how much error each conversion introduces.
2. **Reading and writing curves in words.** How do motion designers describe a curve (snappy, soft landing, anticipation, settle), and how does each description map to control-point ranges? Give a table from intent to curve values that an agent can use in both directions: from a curve to its feel, and from a desired feel to a curve.
3. **Reference curve sets.** Give the exact published values and the reasoning behind them:
   - Material 3 standard and emphasized easing, and its duration tokens
   - IBM Carbon productive and expressive curves
   - Microsoft Fluent
   - Apple's springs (SwiftUI `response` / `dampingFraction`, and `duration` / `bounce`)
   - Framer Motion and Motion One defaults
4. **Duration rules.** How should duration scale with distance travelled, element size and screen size? Cover Material's guidance, Carbon's formula, and the evidence on perceived speed. Cover enter compared with exit, and mobile compared with desktop.
5. **Springs compared with curves.** When to prefer each: interruptible animation, preserving velocity when a gesture retargets mid-flight, and gesture-driven motion. How should damping and stiffness ranges map to UI contexts?

## Part D: animation design and choreography

1. **Principles.** Which of Disney's 12 principles transfer to UI (easing, anticipation, follow-through, staging, secondary action), and which hurt usability? Separate evidence from opinion.
2. **Choreography.** Cover:
   - sequencing and stagger
   - parent before child
   - shared-element and container transforms
   - the View Transitions API
   - how many things may move at once
   - directional consistency (motion that matches the spatial model)
3. **Function compared with decoration.** What does the evidence say about animation helping comprehension (change blindness, object constancy) compared with slowing people down? When is no animation the right answer?
4. **Accessibility.** Cover vestibular triggers and `prefers-reduced-motion` alternatives (crossfade compared with removal), flashing limits (WCAG 2.3.1), and pause controls for anything over 5 seconds (WCAG 2.2.2).
5. **Formats and runtimes.** Compare CSS transitions and keyframes, the Web Animations API, SVG SMIL, Lottie, Rive and GSAP. What should an agent emit for a design-system deliverable that developers can ship? Cover performance (compositor-only properties are already enforced) and hand-off (tokens, specs, code).
6. **Checking motion automatically.** How can a checker verify an animation from a headless render? Cover:
   - sampling computed styles over time
   - the Chrome DevTools Protocol Animation domain and `document.getAnimations()`
   - frame capture
   - comparing a measured progress curve against its spec
   - detecting jank, and content that jumps during the animation

## Part E: icon animation

1. **Patterns.** Cover:
   - state-change morphs (menu to close, play to pause)
   - feedback micro-animations (like, copy, success)
   - loading indicators
   - attention cues

   Use Apple SF Symbols effects (bounce, pulse, variable color, replace, wiggle, breathe, rotate) and Material's animated icons as references, with their timing values.
2. **Techniques.** Cover:
   - path morphing and its requirements: compatible command structure, matching point counts, point correspondence; tools like flubber
   - stroke drawing with `stroke-dasharray` and `pathLength`
   - transforms on groups, and transform origins
   - layered parts
   - how to keep a morph on the icon grid and at the set's stroke weight in every frame
3. **Timing.** Typical durations and curves for icon animations, and how they differ from layout motion.
4. **When it helps.** What is the evidence on animated icons for comprehension, delight and distraction? What limits apply to repetition and looping?

## Part F: what LLMs can and cannot do here

- Cover recent research on LLM and ML generation of SVG and vector graphics (StarVector, IconShop, OmniSVG, LLM4SVG and similar), of fonts, and of animation (Lottie or SVG animation generation, 2023–2026). Report each work's failure modes and how it was evaluated.
- Which representations do LLMs handle well (numeric parameters, skeletons, constraints) compared with poorly (raw path data, long point lists)?
- What tool design would let an agent work at the level it handles well? For example:
  - a parametric glyph builder
  - an icon primitive library
  - a curve API that takes intent words and returns control points

## Required output

For every rule, state the evidence class: empirical study, optical or mathematical fact, design-system convention (name the systems) or practitioner heuristic. Give a measurable form with thresholds where one exists, and mark guidance-only rules as such. Cite primary sources:
- type-design literature (Unger, Noordzij, Cheng's *Designing Type*, Tracy's *Letters of Credit*)
- motion literature (Thomas & Johnston, Material and Carbon motion docs, Apple WWDC sessions on springs and SF Symbols)
- design-system docs, papers and tool docs

End with a recommendation:
- which font scope tier is worth building first, and with which approach
- a staged plan for fonts, icons, icon animation and UI animation, with the tools and checks each stage needs
- the licensing constraints that shape the plan
