# Type design, icons and motion

Gemini Deep Research report for [prompt-type-icons-motion.md](prompt-type-icons-motion.md), received 2026-12-03.

## Verification notes (2026-12-03)

Read these before taking any value below as settled.

- **Fluent 2 curves are mislabeled.** The values given as "Accelerate Max" `(1, 0, 1, 1)` and "Decelerate Max" `(0, 0, 0, 1)` are Fluent's `curveAccelerateMid` and `curveDecelerateMid`. The real Max tokens are `curveAccelerateMax: cubic-bezier(0.9, 0.1, 1, 0.2)` and `curveDecelerateMax: cubic-bezier(0.1, 0.9, 0.2, 1)`. Other tokens: `curveAccelerateMin (0.8, 0, 0.78, 1)`, `curveDecelerateMin (0.33, 0, 0.1, 1)`, `curveEasyEaseMax (0.8, 0, 0.2, 1)`, `curveEasyEase (0.33, 0, 0.67, 1)`. Source: `@fluentui/tokens` `lib/global/curves.js`.
- **Contour direction is reversed.** TrueType (`glyf`) outer contours run clockwise; CFF/PostScript outer contours run counter-clockwise. The report states the opposite.
- **Overshoot condition is imprecise.** When `y1` and `y2` both lie in [0, 1], the curve can never leave [0, 1] (convex hull property), so the "extreme cases" clause is wrong. Any `y1` or `y2` outside [0, 1] can leave it: `y1 > 1` can overshoot too, not only `y2 > 1`. The repo's `mot-effects-overshoot` already uses the [0, 1] test.
- **Material 3 emphasized easing is not the standard curve.** Emphasized decelerate is `cubic-bezier(0.05, 0.7, 0.1, 1)` and emphasized accelerate is `cubic-bezier(0.3, 0, 0.8, 0.15)`. Verify against the M3 tokens page before encoding.
- **The "Symmetrical / Smooth" example is not symmetric.** `(0.4, 0, 0.2, 1)` is Material's legacy standard curve; a symmetric curve mirrors its control points, for example `(0.4, 0, 0.6, 1)`.
- **The Carbon duration formula is not Carbon's.** Carbon publishes fixed duration tokens (fast-01 70 ms, fast-02 110 ms, moderate-01 150 ms, moderate-02 240 ms, slow-01 400 ms, slow-02 700 ms), not `Base + k·log(distance)`. Treat the log formula as a heuristic.
- **SVG SMIL is not deprecated.** Chrome withdrew its deprecation in 2016. Preferring CSS or WAAPI still stands, for compositor and tooling reasons.
- **Licensing examples.** Roboto is Apache 2.0, not OFL. RFN handling already exists in `packages/rules/src/fonts/license.ts` and `naming.ts`; extend it rather than building a new engine.
- **Icon keylines are Material's.** The 18 / 20 / 16×20 / 20×16 values are Material's 24 dp keylines. Lucide, Phosphor and Carbon (32 px artboard) use their own grids; measure them before applying one keyline set to all.
- **Pixel-grid rule holds only at 1:1.** Integer or half-pixel centerlines are crisp only when the 24-unit viewBox renders at 24 px. At 20 px or a 1.5x density the grid no longer maps.
- **Unsourced values:**
  - SF Symbols effect timings
  - the Motion One default easing
  - the stiffness/damping bands for UI contexts
  - kink angle 2°
  - stem variance ±1–2%
  - OCR as a legibility proxy

  Confirm them before they become checks.
- **Already built.** Spring tokens compile to `linear()` with RDP (0.002 tolerance, up to 40 points); exit ratio 0.5–0.75 and stagger 20–50 ms are enforced. Part C builds on these.

---

This research brief evaluates the technical feasibility, craft requirements, automated checking logic, and architectural pathways for enabling an LLM design agent to generate custom typefaces, static/animated icons, and mathematically sound UI choreography.

## Part A: Type design

### 1. Scope tiers: feasibility and risk

| Scope tier | Scope description | Feasibility | Primary risk | Recommended agent approach |
|---|---|---|---|---|
| Tier 1: Wordmark / logotype | 4–12 bespoke glyphs, display weights, unique ligatures, static kerning. | High | Low legibility at small sizes; poor point hygiene resulting in rasterization artifacts. | Direct vector modification of curated masters, or geometric/modular assembly with heavy programmatic point-validation. |
| Tier 2: Display face | Uppercase, lowercase, figures, basic punctuation (~100–250 glyphs), 1–2 weights. | Medium | Visual inconsistency across curves, irregular rhythm/spacing, bad diereses/accents positioning. | Deriving from open-license masters (OFL) via parameterization or programmatic interpolation, strictly gated by human visual proof. |
| Tier 3: Full text family | Latin Extended, 4–9 weights, italics, hundreds of kerning pairs, hinting, complex OpenType. | Low (currently unviable) | Accumulative optical inconsistencies, broken vertical rhythm, unreadable micro-typography, massive kerning failure. | Not viable for autonomous generation. Requires human-in-the-loop master drawing and automated interpolation/expansion only. |

### 2. Where LLM-drawn output stops being credible

LLM-drawn typography fails to achieve professional credibility precisely when the cognitive load shifts from macro-geometry (overall letter silhouette) to micro-optical balance (the interaction of negative and positive space at text sizes).

Specifically, LLMs fail at:

- **Inflection point and curve tension:** LLMs output raw SVG path strings (M, C, Q) linearly. They cannot calculate the precise handle lengths required to avoid flat spots, "pinched" inner bowls, or bone-like joins where curves meet stems.
- **Optical scaling:** Human vision compresses horizontal weights relative to vertical weights and perceives mathematical symmetry as bottom-heavy. LLMs default to mathematical symmetry rather than optical compensation.
- **Inter-glyph rhythm (spacing):** A font is defined by the white space between glyphs as much as the black space of the glyphs themselves. LLMs calculate coordinates locally per glyph and struggle to maintain consistent spatial volume across an entire character set without external algorithmic computation.

### 3. Generation approaches compared

#### Direct outline drawing (raw SVG / UFO glyphs)

The agent writes cubic or quadratic Bézier control points directly into SVG paths or Unified Font Object (.glif) XML files.

- **Quality ceiling:** Low for text; moderate for bespoke geometric display work.
- **Consistency:** Poor. Each glyph is generated in isolation; stem weights and curve tensions drift wildly.
- **Tooling:** Python fontTools.pens (to parse SVG paths to UFO), defcon or ufoLib2 (to build UFO), fontmake (to compile UFO to .ttf/.otf/.woff2).

#### Parametric and skeleton-based systems

The agent defines a skeletal centerline (center-line stroke path) and passes high-level parameters (stroke width, contrast angle, serif length, roundness) to a procedural compiler that expands the skeleton into outlines (e.g., Metafont, Metapost, or modern JS/Python stroke expanders).

- **Quality ceiling:** Moderate to high (especially for geometric, monolinear, or modular sans-serifs).
- **Consistency:** Extremely high. Stem widths and heights are mathematically locked across the entire glyph set.
- **Tooling:** Metapost/Metafont, custom Python geometry pipelines (using shapely or booleanOperations / pathops for stroke expansion and boolean unioning), or OpenType variable master generation.

#### Deriving from open-license masters

The agent modifies an existing OFL font—adjusting variable axes (weight, width), applying algorithmic transformations (ink traps, rounding corners, slicing/stenciling), extending the glyph set (e.g., adding custom ligatures or icons), or interpolating two disparate OFL fonts.

- **Quality ceiling:** High. Inherits the baseline optical correctness, hinting, and baseline spacing of human-crafted designs.
- **Consistency:** High, provided the agent does not heavily deform the outline math.
- **Tooling:** fontTools.varLib (instancing and interpolation), fontTools.subset, glyphsLib (converting .glyphs sources to UFO), ufo2ft.

#### Recent ML font-generation research (2023–2026)

Research focuses on dual-modality learning (combining raster images of glyphs with vector sequence generation).

- **DeepVecFont / DualVector:** Uses dual-branch networks (CNN for visual rendering + Transformer for vector command sequences) to synthesize and interpolate glyphs. Limitation: Prone to self-intersecting loops and messy topology at high resolutions.
- **VecFusion / vector diffusion models:** Uses diffusion processes in a vector latent space or raster-to-vector cascaded diffusion. Limitation: Output still requires heavy post-processing (curve fitting, point merging) to meet font foundry point-hygiene standards.
- **LLM-based glyph generation:** Fine-tuned LLMs predicting SVG/UFO tokens. Limitation: High computational cost; struggles with long context dependencies across 200+ glyphs, resulting in uncoordinated spacing and point bloat.

### 4. Licensing constraints (SIL Open Font License 1.1)

If an agent builds upon or derives from existing open-license fonts, it must legally navigate the SIL Open Font License (OFL) 1.1 (design-system legal constraint):

- **Modification allowed:** The agent can freely modify, extend, subset, and instance OFL fonts.
- **Reserved Font Names (RFN):** Many OFL fonts declare a Reserved Font Name (e.g., "Inter", "Roboto", "Source Sans"). If the agent modifies the font mathematically (even slightly, like changing spacing or adding glyphs), the agent cannot legally use the Reserved Font Name in the resulting font's name table (nameID 1, nameID 4, nameID 6), unless explicit permission is obtained.
- **Automated naming rule:** The agent's compiler must parse the original OFL.txt or name table for RFNs, and strip/rename the font (e.g., renaming derived "Inter" to "AgentSystem Sans" and citing "Based on Inter" in the copyright/license metadata).
- **No bundling restriction:** You cannot sell the font by itself, though it can be bundled with software/websites.

### 5. Craft rules and automated checkers

#### Stem and hairline consistency

- **Rule (optical fact / design-system convention):** Vertical stems within a single weight must not vary by more than ±1–2% (typically ±1 to 2 UPM units on a 1000 UPM grid). Contrast ratio (vertical stem / horizontal hairline) defines style: monolinear (~1.0 to 1.15), humanist sans (~1.2 to 1.5), high-contrast Didone (> 4.0).
- **Check:** Raycast horizontally across straight verticals (H, I, n, l) and vertically across horizontals (E, F, H, T). Assert variance stays within threshold.

#### Overshoot at round and pointed shapes

- **Rule (optical fact — Cheng, Designing Type):** Round glyphs (O, C, G, e, o) and pointed glyphs (A, V, W, v, w) appear smaller than flat glyphs (H, E, Z) if placed on the exact same baseline/cap-height. They must overshoot past the baseline and cap-height/x-height lines.
- **Threshold:** Round overshoots should be 1.5% to 3.0% of the cap-height (or x-height). Pointed overshoots (sharp apexes) typically require 2.0% to 4.0%.
- **Check:** Measure yMin and yMax of O vs H. Assert yMax(O) > yMax(H) by 0.015 × capHeight to 0.03 × capHeight.

#### Optical corrections

- **Horizontal vs vertical (optical fact):** Horizontal bars look heavier than vertical stems of identical mathematical thickness. Horizontals (H crossbar, E bars) must be 10% to 15% thinner than verticals in sans-serifs.
- **Ink traps and tapering joins (practitioner heuristic):** Where a diagonal meets a vertical (v, w, M, A) or a bowl meets a stem (n, b, d, p), an obtuse dark spot forms. In sans-serifs, the stroke joining the stem should taper by 15% to 30% before making contact, or utilize an explicit cutout (ink trap) if designed for small sizes.

#### Proportions

- **Rule (practitioner heuristic / Tracy):** A typical text face has an x-height to cap-height ratio between 0.65 and 0.78 (modern UI sans-serifs favor 0.72–0.76 for legibility). Ascenders often slightly exceed cap-height (e.g., +2% to +5% above cap-height) to prevent lowercase h and k from looking stubby next to capitals.

#### Sidebearings and spacing methods

- **Tracy method (Letters of Credit):** Manually set sidebearings for H and O first. Round glyphs (O) get tighter sidebearings than flat (H) because their curves fall away from adjacent characters, creating visual space. Straight-sided glyphs (I, M) get similar sidebearings to H.
- **Sousa / autospacing (HT Letterspacer):** Uses an algorithmic model that calculates the area of whitespace enclosed between the glyph contour and a vertical bounding line.
- **Check:** Automated validation can run HT Letterspacer logic across the font: assert that the calculated optical whitespace area on the left of n, o, and H deviates by less than 10% from established spacing targets.

#### Kerning-pair coverage

- **Rule (design-system convention):** Even well-spaced fonts require kerning for diagonal/overhang clashes.
- **Threshold:** A display face requires a minimum of ~100–250 critical pairs (grouped by class, e.g., AV, AW, AT, AY, LT, LV, LW, LY, PA, TA, VA, WA, YA, To, Tr, Tu, Ty, Va, Ve, Vo, Wa, We, Wo, Ya, Ye, Yo, f", f), r., r,). Check the GPOS table kern feature for presence of these critical class pairs.

#### Vertical metrics for the web

- **Rule (engineering/system standard):** Legacy browsers and different OSs (Windows vs macOS) read different metrics (OS/2.sTypoAscender, OS/2.usWinAscent, hhea.ascent).
- **Check (Google Fonts alignment standard):** Enforce the "Use Typo Metrics" bit (fsSelection bit 7 = 1). Set hhea.ascent == OS/2.sTypoAscender and hhea.descent == OS/2.sTypoDescender. Ensure usWinAscent and usWinDescent encapsulate the absolute highest and lowest bounding boxes of the entire font (including tall diacritics) to prevent clipping on Windows, while keeping lineGap = 0.

#### Point-structure hygiene

- **Rule (mathematical fact for rasterizers):**
  1. Extrema: Every extreme X and Y coordinate of a curve must have an explicit on-curve node (fontTools CheckExtrema).
  2. Direction: Outer contours must be clockwise for CFF/PostScript (.otf) and counter-clockwise for TrueType (.ttf). Inner counters must be the opposite. *(Reversed — see verification notes.)*
  3. No overlaps: Contours must not self-intersect or overlap (can be resolved automatically at compile time via pathops remove-overlap).
  4. Smooth continuity: Tangent handles at smooth curve transitions must be collinear (angle difference ≈ 180° ± 1°).

#### Hinting

- **Decision (practitioner heuristic):** Do not manually hint for modern web. High-DPI (Retina) screens and modern browser sub-pixel renderers (CoreText, Skia, DirectWrite) rely primarily on anti-aliasing rather than grid-fitting. Rely on ttfautohint only if targeting legacy Windows/Linux environments; otherwise, omit manual hinting to prevent distorted shapes.

### 6. Variable fonts

To create a variable font, the agent generates discrete master UFOs (e.g., Thin, Regular, Black) and compiles them via fontTools.varLib.

- **Interpolation compatibility (mathematical requirement):** Every master must possess the exact same number of contours, in the exact same winding order, with the exact same starting point index, and the exact same number/type of points (on-curve vs off-curve).
- **Intermediate kink checking:** When interpolating two masters, if an off-curve handle rotates past 180° relative to its counterpart in the other master, or scales non-proportionally, intermediate weights develop "kinks" (sharp angles on supposedly smooth curves).
- **Check:** Before compiling .ttf, run a script that evaluates point vectors at 50% interpolation (t = 0.5). Measure the cross-product or angle difference between incoming and outgoing handles at every smooth node; reject if angle variance exceeds 2°.

### 7. Process: encoding professional sequencing

Type designers do not draw A-to-Z. They establish the "DNA" via control characters, derive proportions, and expand outwards.

1. **Stage 1: The DNA (control characters)**
   - Agent task: Generate n, o, H, O.
   - Automated gate: Check stem widths, overshoot percentages, point extrema, and contour directions.
   - Human review gate: Human views HHHOOO, nnnooo, HnOnHo at 72pt and 14pt to approve weight, contrast, and basic rhythm.
2. **Stage 2: Core alphabet expansion**
   - Agent task: Derive straight letters (I, E, F, L, T, i, l, u), mixed round/straight (B, D, P, R, b, d, p, q, h, m), and diagonals (A, V, W, v, w, x, y, z).
   - Automated gate: HT Letterspacer verification; point hygiene; optical horizontal thinning check.
   - Human review gate: Waterfall proof (8px to 72px) and spacing strings (HHOOHH, nnnooonnn).
3. **Stage 3: Punctuation, figures and diacritics**
   - Agent task: Generate 0-9, basic punctuation, and composite glyphs (using anchor attachment).
   - Automated gate: Verify winAscent/winDescent limits against tallest accented capitals (Á, Ñ); verify tabular vs proportional widths for numerals.
   - Human review gate: Text proof (e.g., Adhesiontext generator) containing rich combinations of uppercase, lowercase, figures, and punctuation in paragraphs.
4. **Stage 4: Kerning and mastering**
   - Agent task: Generate kerning classes and values (automated algorithmic kerning via area-matching), build final .woff2.
   - Automated gate: FontBakery comprehensive check suite; license RFN verification.

### 8. Evaluation: measurable proxies for quality

- **Consistency metrics:** Standard deviation of vertical stem widths across the alphabet (must be < 3% of mean stem). Standard deviation of internal counter brightness (measured via rasterizing glyphs at 100px and counting dark-to-light pixel ratios).
- **Legibility/recognition proxy:** Run rendered paragraphs (at 10px, 12px, 16px) through an open-source OCR model (e.g., Tesseract or Vision-Transformer OCR). High Character Error Rate (CER) or confusion between structurally close pairs (I/l/1, c/e, a/o) quantitatively indicates bad structural differentiation or poor spacing.
- **Feature comparison:** Extract geometric embeddings (e.g., contour curvature histograms) and compare against top-tier open-source baselines (e.g., Inter, IBM Plex) to detect anomalous spikes, jagged curves, or out-of-distribution proportions.

## Part B: Static icon craft

### 1. Craft rules beyond current checks

#### Keyline shapes and optical weight equalization

Icons occupying the exact same bounding box (e.g., 20×20 inside a 24×24 canvas) will have vastly different visual weights. Systems standardize optical volume via keyline templates (design-system convention):

- **24×24 grid standard (Material, Lucide, Phosphor, IBM):**
  - Square: 18×18 px (area = 324 sq px).
  - Circle: 20 px diameter (area ≈ 314 sq px).
  - Portrait rectangle: 16×20 px (area = 320 sq px).
  - Landscape rectangle: 20×16 px (area = 320 sq px).
- **Apple SF Symbols:** Uses explicit optical alignment margins rather than strict geometric bounding boxes, centering by optical mass rather than bounding box edges (e.g., pushing a play triangle rightward).
- **Automated check:** Classify the icon's primary geometric hull (circle, square, wide, tall) and assert its outer dimensions sit within ±0.5 px of the corresponding keyline dimension.

#### Pixel-grid alignment

To prevent blurry, anti-aliased rendering on non-Retina displays, straight vertical and horizontal strokes must align precisely to the pixel grid (optical/engineering fact).

- **24×24 grid (even strokes, e.g., 2px):** Stroke centerlines must fall on integers (e.g., x = 4.0, x = 20.0).
- **24×24 grid (odd strokes, e.g., 1.5px or 1px) or 16×16 / 20×20 grids (1px or 1.5px):** A 1px stroke centered on an integer splits 0.5px into each adjacent pixel, turning a sharp black line into a 2px blurry gray line. Centerlines for 1px strokes must fall on half-pixels (e.g., x = 4.5).
- **Automated check:** Parse SVG coordinates for horizontal and vertical segments. If stroke-width is an integer w, assert `coord % 1 == 0` when w is even, and `coord % 1 == 0.5` when w is odd.

#### Stroke terminals, corners and angles

- **Terminals and joins:** Consistency across the set is absolute (e.g., Lucide uses stroke-linecap="round" and stroke-linejoin="round"; Carbon uses sharp/square butt/miter terminals).
- **Angle discipline:** Professional icon sets lock diagonal strokes to discrete standard angles (typically 45°, 30°, 60°, or 15° increments) to prevent visual discord and jagged raster aliasing.
- **Automated check:** Extract vector angles of all straight line segments. Reject angles not within ±1.5° of 0°, 15°, 30°, 45°, 60°, 75°, 90°, etc. (except when forming organic curves or explicit triangles).

#### Optical weight balance

Ink coverage percentage alone is deceptive; an icon made of tight cross-hatched lines feels denser than a bold solid shape of equal ink area.

- **Automated check (perceptual blur proxy):** Rasterize the icon to an internal grayscale array (e.g., 48×48), apply a subtle Gaussian blur (σ = 1.5), and measure the maximum pixel darkness and total luminance. Compare this distribution against the baseline distribution of the approved icon set.

### 2. Multiple sizes and weights

- **Material Symbols:** Uses a variable font architecture with opsz (optical size: 20, 24, 40, 48) and GRAD (grade: -50 to 200) axes. Smaller optical sizes (20px) receive simplified details (fewer lines, wider gaps) and relatively thicker strokes.
- **Apple SF Symbols:** Provides 9 weights (Ultralight to Black) across 3 scales (Small, Medium, Large) designed to harmonize alongside the San Francisco font at various weights.
- **Agent capabilities:** An agent can programmatically scale weights (by dynamically adjusting stroke-width in SVG before expanding outlines) and simplify down for smaller sizes, provided it enforces a strict detail-culling rule: at 16px, any gap smaller than 1.5px must be widened or merged, and micro-details (< 2px) removed.

### 3. Styles beyond stroke and fill

- **Duotone (e.g., Phosphor Duotone):** Features a primary stroke structure combined with a secondary semi-transparent fill layer (typically 20% opacity).
  - Rules: The fill must stay cleanly bounded inside the stroke path (never bleeding outside). Opacity must be uniform across the set.
  - Common error: Overlapping transparent fills resulting in muddy triple-density dark spots. Check: Boolean-union all fill shapes before applying transparency.
- **Two-tone (e.g., Material Two-Tone):** Uses two distinct solid colors or opaque luminance levels (e.g., dark primary shape + light secondary accent).
  - Rules: Must maintain sufficient contrast (> 3:1 per WCAG 1.4.11) between primary interactive parts and background, while secondary shapes can act purely decoratively.

### 4. Recognition and metaphor evidence

- **Empirical evidence (Nielsen Norman Group / ISO 9186):**
  - Icons without text labels have significantly slower recognition times and higher error rates. A famous NN/g summary highlights that only a tiny fraction of icons are universally understood without labels (e.g., Home, Print, Search, Close/X, Trash, Play/Pause).
  - ISO 9186 (comprehension testing standard) dictates that a graphical symbol must achieve at least 67% comprehension (or 85% in safety-critical contexts) in user testing to be accepted as standalone.
- **Agent policy for new metaphors:** The agent should never invent an abstract or novel metaphor for standard UI actions (e.g., using a lightning bolt for "Settings"). If a concept is genuinely novel or specific to a user's business domain, the agent must:
  1. Rely on literal object depiction rather than abstract shapes.
  2. Output metadata requiring a visible text label alongside the icon in the UI component kit.
  3. Reject standalone, unlabelled icon-only buttons for abstract concepts.

## Part C: Bézier curves, springs and easing

### 1. The math an agent needs

#### Cubic Bézier and CSS mapping

A CSS `cubic-bezier(x1, y1, x2, y2)` defines a 2D curve from P0 = (0, 0) to P3 = (1, 1) via control points P1 = (x1, y1) and P2 = (x2, y2). The parametric equations for t ∈ [0, 1] are:

```
x(t) = 3(1-t)^2 t x1 + 3(1-t) t^2 x2 + t^3
y(t) = 3(1-t)^2 t y1 + 3(1-t) t^2 y2 + t^3
```

- **De Casteljau's algorithm:** Evaluates (x(t), y(t)) by recursively linearly interpolating (lerp) between adjacent control points. It is numerically stable and used when subdividing curves.
- **CSS execution (time to progress):** CSS needs progress y as a function of normalized elapsed time x. Because x(t) is a cubic polynomial, the browser solves x(t) − time = 0 for t, then plugs t into y(t).
  - Implementation (WebKit UnitBezier): Uses Newton-Raphson iteration `t[n+1] = t[n] - (x(t[n]) - time) / x'(t[n])`, where `x'(t) = 3(1-t)^2 x1 + 6(1-t)t(x2 - x1) + 3t^2(1 - x2)`. If Newton-Raphson fails to converge within ~8 steps or hits a zero slope (x'(t) ≈ 0), it falls back to bisection over [0, 1] until precision ε < 10^-6 is reached.

#### Velocity and overshoot

- **Initial velocity (at t = 0):** Proportional to the slope dy/dx = y1 / x1. (If x1 = 0 and y1 > 0, initial velocity is functionally infinite/instantaneous acceleration.)
- **Final velocity (at t = 1):** Proportional to (1 − y2) / (1 − x2). (If x2 = 1 and y2 < 1, the animation slams to a halt at high speed.)
- **Overshoot conditions:** A curve overshoots 1.0 (or drops below 0.0 for anticipation) if y1 < 0 (anticipation), y2 > 1 (overshoot), or in extreme cases where intermediate curve tangents push the polynomial past [0, 1] bounds. Note: CSS strictly forces x1, x2 ∈ [0, 1] so time cannot run backwards, while y1, y2 are unbounded. *(See verification notes.)*

#### Continuity (C1 and G1)

When chaining two CSS animations (e.g., an object sliding up, then rotating smoothly):

- **G1 continuity (geometric):** The outgoing tangent vector of curve A aligns in direction with the incoming tangent vector of curve B: `(1 - y2A) / (1 - x2A) = y1B / x1B`.
- **C1 continuity (parametric):** Both the direction and magnitude (speed) match across the boundary, preventing any perceived hitch or sudden acceleration.

#### Converting between representations

- **Springs to CSS linear():** A damped harmonic oscillator (spring) cannot be represented identically by a single cubic Bézier because a spring can oscillate multiple times and has an exponential decay tail. It can be compiled accurately into CSS `linear(0, 0.23, ..., 1)` by sampling the spring ODE over time and reducing points via Ramer-Douglas-Peucker (RDP).
  - Error bound: With RDP tolerance ε = 0.002 (0.2% of progress), a spring typically compiles to 15–35 linear() stops with negligible visual error (< 0.5 px on a 250px move).
- **Springs to cubic-bezier():** High error if the spring bounces (ζ < 1). A critically damped or overdamped spring can be approximated by a cubic Bézier (e.g., `cubic-bezier(0.2, 0.9, 0.3, 1)`), with an RMS error around 3–6%.

### 2. Reading and writing curves in words

An LLM agent can reason effectively by translating semantic intent into exact numerical parameter boundaries:

| Designer intent / word | Control point characteristics | cubic-bezier(x1, y1, x2, y2) range | Physical/visual feel |
|---|---|---|---|
| Snappy / responsive | Fast initial velocity (x1 very low, y1 high), long settle tail. | x1: 0.0–0.2, y1: 0.8–1.0, x2: 0.2–0.4, y2: 1.0 (e.g., (0.1, 0.9, 0.2, 1.0)) | Instantaneous reaction to user touch/click; zero lag. |
| Soft landing / deceleration | Moderate start, extremely gentle, prolonged deceleration into rest. | x1: 0.0–0.15, y1: 0.0–0.3, x2: 0.1–0.3, y2: 1.0 (e.g., (0.0, 0.0, 0.2, 1.0)) | Material entering the viewport; glides naturally to a gentle stop. |
| Sharp exit / acceleration | Zero/slow initial speed, accelerates out of frame at peak velocity. | x1: 0.4–0.6, y1: 0.0, x2: 1.0, y2: 0.5–1.0 (e.g., (0.4, 0.0, 1.0, 1.0)) | Element dismissing; leaves quickly without distracting the eye. |
| Anticipation / wind-up | Pulls slightly backward before surging forward. | y1 < 0 (typically -0.2 to -0.5) (e.g., (0.6, -0.28, 0.735, 0.045)) | Playful, elastic pull-back before launch (use sparingly in UI). |
| Overshoot / settle | Travels past target (1.0) and drops back smoothly. | y2 > 1.0 (typically 1.15 to 1.4) (e.g., (0.34, 1.56, 0.64, 1.0)) | Energetic, organic spring-like snap; grabs attention. |
| Symmetrical / smooth | Slow start, smooth peak in the middle, slow end. | x1: 0.4–0.5, y1: 0.0, x2: 0.5–0.6, y2: 1.0 (e.g., (0.4, 0.0, 0.2, 1.0)) | Elements changing state on-screen without entering or leaving. |

### 3. Reference curve sets

#### Material Design 3 (Google)

- **Standard (general UI):** `cubic-bezier(0.2, 0.0, 0.0, 1.0)` — Asymmetric curve. Fast acceleration out of rest, long smooth settle. Used for utility transitions.
- **Standard decelerate (enter):** `cubic-bezier(0.0, 0.0, 0.0, 1.0)` — Starts at maximum velocity, eases gently into position.
- **Standard accelerate (exit):** `cubic-bezier(0.3, 0.0, 1.0, 1.0)` — Starts smoothly, accelerates away cleanly.
- **Emphasized (expressive/large moves):** Uses a two-segment path in M3, approximated closely by `cubic-bezier(0.2, 0.0, 0.0, 1.0)` or represented directly via CSS linear(). Used for hero transitions and spatial shifts. *(See verification notes.)*
- **Duration tokens:** Short (50–200ms), Medium (250–400ms), Long (450–600ms), Extra Long (700–1000ms).

#### IBM Carbon Design System

- **Productive (utility, data-dense UIs):**
  - Standard: `cubic-bezier(0.2, 0.0, 0.38, 0.9)`
  - Entrance: `cubic-bezier(0.0, 0.0, 0.38, 0.9)`
  - Exit: `cubic-bezier(0.2, 0.0, 1.0, 0.9)`
  - Reasoning: Keeps motion brisk, controlled, and invisible so it never impedes workflows.
- **Expressive (marketing, hero moments, modals):**
  - Standard: `cubic-bezier(0.4, 0.14, 0.3, 1.0)`
  - Entrance: `cubic-bezier(0.0, 0.0, 0.3, 1.0)`
  - Exit: `cubic-bezier(0.4, 0.14, 1.0, 1.0)`

#### Microsoft Fluent 2

*(Labels are wrong — see verification notes.)*

- Accelerate Max: `cubic-bezier(1, 0, 1, 1)`
- Decelerate Max: `cubic-bezier(0, 0, 0, 1)`
- Easy Ease: `cubic-bezier(0.33, 0, 0.67, 1)`

#### Apple SwiftUI / UIKit springs (WWDC guidelines)

Apple moves away from fixed durations/curves toward perceptual spring parameters:

- **Modern SwiftUI (duration and bounce):**
  - `.smooth`: duration 0.5, bounce 0.0 (critically damped, zero overshoot—equivalent to dampingFraction 1.0).
  - `.snappy`: duration 0.5, bounce 0.15 (slight settle—equivalent to dampingFraction 0.85).
  - `.bouncy`: duration 0.5, bounce 0.3 (noticeable playful overshoot—equivalent to dampingFraction 0.70).
- **Legacy parameters:** response (approx. duration), dampingFraction (ζ = 1 − bounce).

#### Framer Motion / Motion One defaults

- **Framer Motion default spring:** stiffness 100, damping 10, mass 1 (produces a lightly damped, noticeably bouncy feel unless overridden; UI-safe defaults usually set stiffness 300–500, damping 25–35).
- **Motion One default easing:** `cubic-bezier(0.17, 0.55, 0.55, 1.0)`.

### 4. Duration rules

- **Scaling with distance and size (Material and Carbon rules):**
  - Small elements / short distances (switches, checkboxes, hover states): 100ms – 150ms.
  - Medium elements / moderate travel (cards, dropdowns, modals): 200ms – 300ms.
  - Large elements / full-screen transitions (drawers, page routes): 300ms – 500ms.
  - Carbon formula heuristic: Duration = Base + k × log(Distance), capping utility transitions near 300ms regardless of huge screen sizes so high-res monitors don't induce sluggishness. *(Not Carbon's — see verification notes.)*
- **Enter vs exit (design-system convention):** Exits should always be faster than entrances (typically 70% to 75% of enter duration, e.g., 250ms in, 180ms out). Users are waiting to interact with entering elements; they want exiting elements gone immediately.
- **Mobile vs desktop:** Mobile interfaces (smaller physical screen, shorter physical travel distances for the eye, direct touch manipulation) feel naturally snappy around 200–300ms. Desktop monitors have larger travel distances; however, mouse-driven precision expects faster initial responses (100–200ms for micro-interactions) to avoid feeling disconnected from the cursor.

### 5. Springs vs curves

- **When to prefer springs:**
  1. Gesture-driven motion: Dragging a bottom sheet or swiping a card. The user imparts physical velocity (px/s) when releasing the pointer. A Bézier curve ignores release velocity; a spring seamlessly accepts initial velocity to continue the trajectory naturally.
  2. Interruptible animation: If a user opens a modal and immediately clicks to dismiss it mid-flight, a Bézier curve either snaps abruptly or reverses awkwardly. A spring maintains its current position and velocity, smoothly curving back toward the new target.
- **When to prefer curves:** Color transitions, opacity fades, linear progress bars, or micro-interactions where zero overshoot is legally or stylistically mandated.
- **Mapping stiffness and damping to UI contexts:**
  - High stiffness (400–600), high damping (30–40): Tactile buttons, toggles, crisp tooltips.
  - Medium stiffness (250–350), critical damping (25–30): Standard navigation drawers, modal overlays.
  - Lower stiffness (150–250), light damping (12–18): Playful cards, consumer onboarding illustrations.

## Part D: Animation design and choreography

### 1. Principles: Disney's 12 principles in UI

Evaluating Thomas & Johnston's classic principles against empirical UX usability:

| Principle | Transfers to UI? | Evidence / reasoning |
|---|---|---|
| Slow in / slow out (easing) | Yes (essential) | Mirrors physical inertia; avoids jarring instantaneous velocity changes (optical/empirical). |
| Anticipation | Rarely / caution | Hurts usability in standard UI. Pulling a button backward before moving adds latency and delays the user's primary goal. Limit to playful onboarding or drag-affordances. |
| Follow-through and overlapping | Yes (subtle) | Slight secondary movement of content inside a moving card creates cohesion, provided total duration isn't prolonged. |
| Staging | Yes (essential) | Directs eye focus to the changed region, mitigating change blindness (empirical UX study). |
| Secondary action | Caution | Too many competing elements split attention and break cognitive focus. |
| Squash and stretch | No (avoid) | Distorts text, icons, and rectangular grids, reducing legibility and looking cartoonish in professional tools. |
| Exaggeration | No (avoid) | Violates dense UI trust and professionalism. |

### 2. Choreography

- **Sequencing and stagger:** Sequential entrances (e.g., list items appearing one by one) should use tight stagger delays (20ms to 50ms per item), never exceeding a total stagger cascade of ~300–400ms. If a list has 20 items, stagger only the first 5–6 visible items, or group them to appear together.
- **Parent before child:** Container transforms must animate the parent wrapper first (or simultaneously with content scaling), fading in child content slightly delayed (~50ms) so text doesn't clip awkwardly inside a tiny box.
- **Shared-element and container transforms:** Morphing an element (e.g., a small thumbnail card expanding into a full-screen detail view) preserves spatial context. Modern web apps implement this via the View Transitions API (`document.startViewTransition()`), which captures snapshot bitmaps of the old and new DOM states and interpolates their geometry and crossfade on the compositor.
- **How many things may move at once:** Practitioner limit: max 2–3 distinct focal groups. If more than 3 independent elements move on unrelated trajectories simultaneously, the screen feels chaotic.
- **Directional consistency:** Motion must reinforce the spatial mental model (e.g., if a user clicks "Next" in a horizontal stepper, old content exits left, new content enters from right).

### 3. Function vs decoration

- **Comprehension (empirical evidence):** Animation objectively improves task performance when used to maintain object constancy (tracking where an item went when a list re-sorts) and preventing change blindness (highlighting a newly inserted row).
- **Slowing people down:** Decorative entrances on frequent, repetitive tasks (e.g., a 400ms bounce every time a data table row is expanded) measurably decrease user efficiency and induce frustration.
- **When no animation is right:** Real-time typing/filtering updates, instantaneous keyboard shortcuts (Cmd+K palette opening should ideally be 0–100ms), and high-frequency data-entry forms.

### 4. Accessibility

- **Vestibular triggers and prefers-reduced-motion:** Large-scale spatial movement, parallax scrolling, and zooming transforms can trigger nausea, vertigo, and migraines in users with vestibular disorders.
  - Correct alternative: Do not just set all durations to 0ms (which can make UI state changes confusing). Instead, replace spatial translations (transform: translate/scale) with gentle opacity crossfades (150ms–200ms) inside `@media (prefers-reduced-motion: reduce)`.
- **WCAG 2.3.1 (Three Flashes or Below Threshold):** No element may flash more than 3 times in any 1-second period.
- **WCAG 2.2.2 (Pause, Stop, Hide):** Any auto-playing animation, movement, or scrolling that lasts longer than 5 seconds and starts automatically must provide a user mechanism to pause, stop, or hide it.

### 5. Formats and runtimes

For a design-system deliverable shipped by developers:

- **CSS transitions and keyframes:** Primary target. Zero runtime dependency, hardware-accelerated on compositor thread (transform, opacity, clip-path, filter), natively supports linear() springs.
- **Web Animations API (WAAPI):** Secondary target. Ideal when the agent needs JS-driven dynamic parameters (e.g., interrupting animations, setting start velocity, or coordinating complex View Transitions).
- **GSAP / Framer Motion:** Useful if outputting React/framework-specific component kits that need layout animations (layoutId) or interruptible physics loops that pure CSS cannot dynamically interrupt.
- **Lottie / Rive:** Appropriate only for complex, illustrative multi-part vector animations (e.g., onboarding illustrations, intricate animated mascots), not standard UI layout transitions. Rive excels over Lottie for interactive state-machines.
- **SVG SMIL:** Deprecated / avoid. Lacks modern compositor guarantees and faces intermittent browser/tooling deprecation issues. *(Not deprecated — see verification notes.)*

### 6. Checking motion automatically (headless Chromium)

An MCP server can verify motion programmatically:

1. **Programmatic animation inspection:** Execute `document.getAnimations()` in the rendered DOM via Playwright/Puppeteer, or connect to the Chrome DevTools Protocol (CDP) Animation domain. Extract `effect.getTiming()` (duration, easing, delay) and `effect.getKeyframes()` (verify only compositor-safe properties are animated).
2. **Curve verification (sampling):** Pause the virtual animation timeline (`Animation.setPlaybackRate(0)` or currentTime), step forward in 16.6ms increments, and compute `getComputedStyle(el).transform` or opacity. Compare the measured spatial progress curve against the design-token specification (cubic-bezier or linear() output). Assert L1 error < 2%.
3. **Jank and layout shift detection:** Measure PerformanceObserver layout-shift entries during the animation window. Any Cumulative Layout Shift (CLS) > 0 indicates an element animated a non-composited layout property (width, height, top, margin), causing adjacent content to jump.

## Part E: Icon animation

### 1. Patterns

- **State-change morphs:** Menu (☰) to Close (✕); Play (▶) to Pause (⏸); Expand to Collapse. Communicates functional toggle cleanly.
- **Feedback micro-animations:** "Like" heart popping with burst particles; Copy icon briefly morphing into a checkmark (✓) for 1.5s before reverting.
- **Loading indicators:** Indeterminate circular spinners, pulsing dots, or subtle looping wave motions.
- **Attention cues:** Bell icon wobbling slightly on new notification; download arrow bouncing gently toward a tray.

### 2. Reference systems and timing

- **Apple SF Symbols effects:**
  - Bounce: Brief vertical displacement + scale spring (~400ms–500ms, moderate bounce).
  - Pulse: Smooth opacity oscillation on whole symbol or specific hierarchical layers (~1000ms loop).
  - Variable Color: Sequential illumination of sub-layers (e.g., Wi-Fi bars filling outward) to indicate activity/search.
  - Replace: Smooth cross-dissolve + slight scale shift when swapping one symbol for a totally different symbol (~250ms–300ms).
  - Wiggle / Breathe / Rotate: Tactile micro-rotations or smooth scaling loops for persistent states.
- **Material animated icons:** Rely heavily on strict geometric rotations and stroke-drawing (e.g., hamburger lines rotating 45° and sliding into an X over 250ms–300ms using Material standard easing).

### 3. Techniques

- **Path morphing (d attribute):** Requires compatible SVG path command structures (exact same number and sequence of M, C, L commands). If shapes differ fundamentally (a hamburger to a checkmark), tools like flubber interpolate points by resampling paths into uniform polygons. Agent constraint: Morphing raw d paths often corrupts crisp pixel-grid alignment mid-transition; prefer group transforms (rotating/translating distinct line elements) whenever possible.
- **Stroke drawing:** Achieved via `pathLength="1"` on the `<path>`, paired with `stroke-dasharray: 1` and animating `stroke-dashoffset` from 1 to 0. Very robust, requires zero complex path correspondence, and maintains exact stroke weight on every frame.
- **Transforms on groups (`<g>`):** Rotating, scaling, or translating discrete sub-layers around an explicit transform-origin (e.g., `transform-origin: center` or explicit `12px 12px` in a 24×24 viewBox). Ensures the stroke width never distorts (unless non-uniform scaling is accidentally applied—always enforce uniform scale(s)).

### 4. Timing

Icon animations occupy minimal screen real estate and respond directly to micro-interactions. They are significantly faster than layout animations:

- Tactile feedback (like, checkmark draw): 150ms – 250ms.
- State morphs (menu to X): 200ms – 300ms.
- Loops (spinners, pulse): 1000ms – 2000ms per cycle (must be smooth and non-distracting).

### 5. When it helps (evidence and limits)

- **Comprehension and delight:** Empirical evidence shows feedback micro-animations confirm action completion cleanly (reducing double-clicks on "Save" or "Copy" buttons).
- **Distraction and limits:** Continuous looping animations (e.g., an infinitely bouncing notification bell or pulsing button) severely degrade focus and reading comprehension due to human peripheral vision sensitivity to motion. Rule: Attention cues must execute 1 to 3 cycles max, then settle cleanly into a static state. Infinite loops are strictly restricted to active progress/loading indicators.

## Part F: What LLMs can and cannot do here

### 1. Research landscape (2023–2026)

- **Vector graphics and icons (StarVector, IconShop, OmniSVG, LLM4SVG):**
  - Approach: Multimodal Transformers or LLMs trained to output tokenized SVG commands alongside visual encoders (CLIP/ViT) or parametric representations.
  - Evaluation: Measured via CLIPScore (semantic match), FID (visual fidelity), and Chamfer Distance (geometric similarity).
  - Failure modes: LLMs struggle with spatial coordinates over long sequence lengths. Outputs frequently suffer from subtle misalignments, unclosed paths, self-intersecting loops, arbitrary decimal bloat, and an inability to execute strict optical consistency across a multi-icon set without external geometric verification.
- **Fonts (DeepVecFont, DualVector, VecFusion):**
  - Failure modes: As noted in Part A, ML font generators handle low-resolution silhouette style transfer decently, but produce noisy point topology (redundant nodes, missing extrema, kinks) unsuitable for crisp production deployment without automated curve cleanup.
- **Animation (Lottie/SVG animation generation):**
  - Failure modes: Generating raw multi-keyframe Lottie JSON directly leads to broken parent-child nesting, invalid frame ranges, and incoherent physics. LLMs excel at high-level choreography scripts (calling structured CSS/WAAPI helpers) rather than writing raw animation keyframe data point-by-point.

### 2. Good vs poor representations for LLMs

- **LLMs handle well:**
  - High-level semantic intent ("snappy entrance", "tactile spring").
  - Numeric parameters and constraints (widths, radii, ratios, stroke thickness, durations).
  - Declarative structure (listing which parts compose an icon, naming parent/child choreography order).
- **LLMs handle poorly:**
  - Raw SVG path strings (`M 12.345 6.789 C ...`): Models hallucinate subtle coordinate drifts, fail to keep stroke widths uniform across diagonals, and cannot reliably close complex shapes symmetrically.
  - Long point lists for typefaces or Lottie JSON trees.

### 3. Recommended tool design for the agent

Instead of asking the LLM to output raw strings, give the MCP server structured, deterministic geometry tools:

1. **Parametric glyph builder / OFL modifier tool:** Expose functions like `adjust_variable_axis(font, wght=600)`, `apply_ink_traps(font, depth=15)`, or `generate_modular_glyph(skeleton_segments, stroke_width, contrast_ratio)`. Let Python (fontTools / shapely) calculate the exact Bézier nodes and extrema.
2. **Icon primitive and boolean tool:** Provide an API where the agent issues geometric commands (`add_circle(cx=12, cy=12, r=8)`, `add_line(x1=4, y1=4, x2=20, y2=20)`, `round_corners(radius=2)`, `boolean_subtract()`). The tool snaps coordinates to pixel grids automatically, locks angles to 15°/45° increments, and outputs clean SVG.
3. **Intent-to-curve API:** Give the agent a curve engine (`get_curve(intent="snappy", overshoot=false)` or `compile_spring(duration=300, bounce=0.15)`). The tool returns verified `cubic-bezier(...)` or CSS `linear(...)` tokens, automatically blocking invalid usages (like applying an overshooting curve to opacity).

## Final recommendation and staged implementation plan

### 1. Recommended font scope and approach

Do not build a standalone text-font generator. The computational cost and optical risk are too high, and high-quality open-license text fonts already exist.

- **Build first:** Tier 1 (wordmarks/logotypes) and Tier 2 (display customization via master derivation).
- **Approach:** Build a Python-based OFL manipulation pipeline (fontTools + ufoLib2). Let the agent customize open-license variable fonts (tweaking wght, wdth, opsz, adding controlled ink traps, adjusting letter-spacing via HT Letterspacer) for display headlines, and use programmatic geometric composition for custom 4–10 letter brand wordmarks.

### 2. Staged execution roadmap

| Stage | Target capability | Key tools to integrate | Automated validation checks to add |
|---|---|---|---|
| Stage 1: UI motion | Real mastery of curves, springs, choreography, and accessibility. | Intent-to-curve API; linear() spring compiler; WAAPI/CSS token emitters. | CDP Animation domain and `document.getAnimations()`; CLS jank check; curve sampling error < 2%; WCAG prefers-reduced-motion crossfade verification. |
| Stage 2: Static icon craft | Upgrading existing 24-unit grid checks to full foundry craft. | Icon primitive builder (snapping angles/grids, boolean unioning). | Keyline sizing (circle/square/rect bounds); pixel-grid alignment (`coord % 1 == 0.5` for odd strokes); angle locks (45°/30°); duotone boolean overlap check. |
| Stage 3: Icon animation | State morphs, stroke-draw feedback, and timed cues. | Group transform generators; pathLength stroke animators; flubber (for necessary morphs). | Frame-by-frame stroke-width variance check; 150–300ms interactive duration bounds; infinite-loop restriction check (only allowed on loading icons). |
| Stage 4: Custom typography | Wordmarks and derived display faces. | fontTools, fontmake, pathops, HT Letterspacer, OCR verifier. | Extrema and winding direction; overshoot (1.5%–3%); horizontal thinning (10%–15%); hhea/OS/2 metric alignment; variable interpolation kink check; OFL RFN compliance check. |

### 3. Licensing guardrails

- **Strict OFL 1.1 compliance engine:** Integrate a metadata checker into the font pipeline. Whenever an agent loads an OFL base font, automatically scan OFL.txt or font name tables for Reserved Font Names (RFNs). Automatically generate a brand-specific derivative font name, strip all RFNs from nameID records 1, 4, and 6, and embed the original copyright notice and OFL text into the output deliverable package.
