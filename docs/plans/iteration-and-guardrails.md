# Iteration, Art Direction, and Deep Craft Guardrails

Goal: upgrade `design-agent` from linear single-path UI generation into a client-partner design system with executable art direction, computable spatial/optical/perceptual craft guardrails, and non-destructive iteration. Grounded in `docs/research/iteration-and-guardrails.md` and KB entry `decision-iteration-and-guardrails-upgrade-architecture-and-wave-order`.

## Where it falls short today

| Gap | Where |
| --- | --- |
| Brief records only `kind`, `trade`, `audience`, `facts`, and `people`; positioning, contrasts, and anti-references live only in chat | `BriefSchema` in `packages/rules/src/schema.ts` |
| Guardrails track mechanical caps (`maxFamilies`, `maxPx`, `maxAccents`, regex forbids) with no executable art direction programme; `landing_deal` picks structural options without checking posture compatibility | `packages/rules/src/guardrails.ts`, `landing-parts.ts` |
| Spatial checks measure band whitespace and edge counts, missing nested padding decay, container enclosure, Pure Distance grouping, optical button/pill/icon padding, corner-arc clearance, and inset list dividers | `packages/mcp/src/render/measure.ts`, `packages/rules/src/metrics.ts` |
| Color checks cover WCAG 2.x ratios and token counts, missing OKLCH ramp monotonicity, CSS Color 4 gamut reduction, APCA polarity tiers, dark-mode chroma attenuation, and rendered vivid-pixel budgets | `packages/rules/src/tokens.ts`, `packages/mcp/src/render/render.ts` |
| Iteration overwrites state linearly with no checkpoints, dependency DAG locks, confirm-before-mutate feedback hypotheses, or multi-direction trait merging | `packages/mcp/src/storage.ts`, `reviews.ts`, `server.ts` |

## Architecture Decisions

1. **Wave order**: ship Creative Intake + Art Direction (`Wave 1`) and Spatial/Optical/Type/Surface Guardrails (`Wave 2`) before Color (`Wave 3`) and State DAG / Multi-Direction Branching (`Waves 4–5`), ending with VME Composition + Motion Physics (`Wave 6`).
2. **MCP tool surface**: extend existing overlapping tools (`project_set`, `guardrails_set`, `critique_submit`, `await_review`) rather than duplicating parallel tool names; add ~7 net-new iteration and branching tools in Waves 4–5.
3. **Token storage**: preserve `design/tokens.json` export compatibility (`css`, `tailwind`, `swift`, `compose`) compiled from 5 DTCG trait sets plus `design/state.json`.
4. **Brief intake UX**: collect a 4-question conversational client brief (`onlyness`, `thisNotThat`, `antiReferences`, optional gut-test) and have the agent derive quantitative posture/EPA commitments into `design/art-direction.json`.

## Waves

### 1. Creative intake, art direction programme, and Layer 1–2 anti-drift
- Extend `BriefSchema` with `onlyness`, `thisNotThat`, `antiReferences`, and `gutTest`.
- Add `ArtDirectionFileSchema` (`design/art-direction.json`), posture presets, `compileArtDirectionToGuardrails` (compiling Layer B limits), and posture-filtered `landing_deal` candidates.
- Add Layer 1 spec-drift (`drift-spec`, `drift-anti-reference`, `data-art-exception` budget) and Layer 2 AI-slop DOM scanner (`slop-side-tab-stripe`, `slop-glow-shadow`, `slop-gradient-text`, `slop-eyebrow-number`, `slop-monotonous-spacing`, `slop-repeated-3col-cards`).
- Surface Art Direction and anti-references on `GuardrailsPanel.svelte` and bind `art-direction.json` into `guardrailsHash`.

### 2. Spatial, optical, typographic, and surface craft guardrails (`SPA-01..08`, `TYP-01..03`, `SRF-01..02`)
- Extend `measure.ts` and `packages/rules` with nested padding/gap decay, container enclosure and `1.5x` Pure Distance grouping, OpenType `capHeight` optical control aspect ratio `R_opt`, pill `0.45H` horizontal floor, icon-side trim, `0.293R`/`0.50R` corner-arc floors, 3-viewport (`390/768/1440`) inset scaling, `text-box-trim` / cap-height centering, and inset list divider alignment.
- Enforce `>= 1.25x` adjacent type steps, Inter inverse tracking/leading curves, `45–75ch` measure, pairing `xRatio`/stroke-contrast compatibility, mandatory `tabular-nums` on tables/KPIs, single-mechanism depth discipline, and non-circular checkboxes.

### 3. Perceptual OKLCH/APCA color engine and pixel-area budgets (`COL-01..03`)
- Enforce monotonic OKLCH ramps, CSS Color 4 binary-search chroma gamut mapping (`DeltaE_OK < 0.02`) with sRGB export fallbacks, and brand-tinted neutral bounds.
- Add polarity-aware APCA `|Lc|` contrast tiers alongside WCAG, dark-mode monotonic lightness elevation ladders, `0.85x` dark chroma attenuation, and rendered pixel sampling for vivid accent share (`P_vivid`) and Hasler-Süsstrunk colorfulness `M`.

### 4. Non-destructive state DAG, checkpoints, locks, and confirm-before-mutate
- Add content-addressed snapshots (`design/.history/`) and dependency DAG (`design/state.json`) propagating `stale_upstream_changed` while protecting `approved_locked` nodes.
- Add `checkpoint`, `rollback`, `scope_lock`, `diff_iterations`, `feedback_propose` (2 falsifiable telemetry-backed hypotheses before mutation), and `patch_scoped`.

### 5. Multi-direction exploration, cross-trait merging, and CRP/DDR canvas
- Split tokens into 5 DTCG 2025.10 trait sets (`typography`, `color`, `spacing_grid`, `surface_shape`, `motion`).
- Add `branch_fork` (2–3 directions with Verbalized Sampling and batch Vendi `>= 0.70N` gate) and `branch_merge` (3-step Cross-Trait Re-Coupling Pass: baseline snap, concentric radii, APCA re-check).
- Upgrade Canvas review flow with side-by-side branch comparison, CRP `Protect Anchors` auto-locking, `DO / TRY / CONSIDER` comment triage, and DDRs requiring `>= 2` rejected alternatives.

### 6. Computational composition, motion physics, and 3-posture calibration (`CMP-01..03`, `MOT-01`)
- Add nine-grid Visual Moment Equilibrium (`VME`) optical balance, alignment complexity `CM` and `3–12px` orphan near-miss rail detection, focal dominance proxy, Cowan `<= 5` chunking, parallel-border contour congestion, and section density alternation `CV`.
- Add harmonic spring-to-CSS `linear()` compilation, zero-overshoot opacity/color check, `0.50–0.75` exit/enter duration ratio, `<= 500ms` stagger cap, and a 3-posture end-to-end benchmark (*Swiss Tool*, *Print Editorial*, *Expressive Consumer*).

## Risks
- Over-strict v1 thresholds can trap `render_check` fix loops; deterministic geometric defects block as `error` while heuristic ratios start as `warning` unless locked by `art-direction.json`.
- `art-direction.json` changes must invalidate `guardrails` approval hashes without altering legacy hashes when `art-direction.json` is absent.
