# Measuring design quality

Digest of [measuring-design-quality.pdf](measuring-design-quality.pdf) (Gemini Deep Research, answer to [prompt-measuring-design-quality.md](prompt-measuring-design-quality.md)). Verification notes follow the digest.

## Claims that shape the roadmap

- MLLMs detect fine display defects (overflow, cropping, container overlap) at near chance, 50.0–54.1% across nine models. Deterministic DOM geometry stays the first gate.
- VLM judges pick their own outputs 73.3–94.2% of the time after position correction. Same-model self-critique inflates scores.
- Over 25% of stated design rationales from five generative UI tools were never rendered (34% for functional claims). Checking the render against the stated intent ("Thinking Fidelity") is a separate check.
- Designer agreement is low: 62.4% binary agreement on 12,000 pairwise comparisons (Krippendorff's alpha 0.248). Two evaluators share a median 27% of usability problems. No single taste score is the goal.
- UI gaze has a top-left bias, not the center bias of natural scenes (UEyes). An 8 px blur misses learned layout priors and text.
- Pairwise comparison is more reliable than absolute scores (Design2Code: Fleiss' kappa 0.46 pairwise against 0.32 and 0.26 absolute).

## Three tiers

1. **Every render, no LLM cost.**
   - Runtime integrity: console errors, uncaught exceptions, broken images (`naturalWidth === 0`), 4xx/5xx assets.
   - Display defects: clipping, overlap, horizontal overflow (already built).
   - Accessibility: axe-core, contrast, target size, empty names, skipped headings.
   - CSS maintainability: font family count, type size count, near-duplicate colors (ΔE ≤ 2.3), saturated hue count, absolute position ratio, inline style ratio.
   - Perceptual guardrails in a Python worker: contour congestion, whitespace fraction, figure-ground contrast, Hasler-Süsstrunk colorfulness.
   - UMSI++ saliency fused with DOM boxes (`AOI_Lift`, `Mean_Z`, `CTA_Dominance`), landing and hero screens only.
   - UIClip quality score and defect probes.
   - Feed revision passes only these concrete failures (selector, measured value), never open-ended self-critique.
2. **Every agent release.**
   - Frozen suite of 60 briefs × 3 seeds, with 15–20 briefs kept as a private canary split.
   - Cross-family pairwise VLM referee in both position orders (720 calls per release for 2 families).
   - Gates: hard-fail rate not worse by McNemar's test and ≤ 2% absolute; paired bootstrap 95% CI on UIClip delta; Bradley-Terry ratings for pairwise wins.
   - Diversity: Vendi Score over DINOv2 and UIClip embeddings, DOM tree edit distance, CIELCh color histogram distance, `Slop_Sim` against a template bank.
3. **Quarterly, with people.** Blind designer pairwise panels and small task tests recalibrate the tier 2 judges.

## What design-agent takes from it

- Phase 1 rendered checks gain runtime integrity (console errors, broken images) and the inline style and absolute position ratios. They start as warnings until calibrated on the posture fixtures.
- The self-critique step should consume `render_check` issues, not a free-form review.
- The Python worker (UMSI++, UIClip, perceptual guardrails), the release benchmark and the diversity metrics are a later phase. They need model weights, license checks and a calibration corpus first.

## Verification notes

- **Ref 112** is a personal GitHub repository (`solomonBoltin/beautiful`, "a mathematical beauty score"). The report cites it as "standards / empirical" for several tier 1 thresholds:
  - line length 45–95 ch
  - mobile body < 16 px
  - light-on-dark body < 16 px
  - more than 8 type sizes
  - more than 7 saturated hues
  - near-duplicate grays
  - text within 16 px of the mobile viewport edge
  - 8 px target clearance

  None of these is a standard. The existing `measure` rule (warn above 75, fail above 80, from WCAG 1.4.8) stays.
- **Ref 102** is `unknown_url`. Nothing cited only to it is used.
- **Target size.** 24 × 24 px matches WCAG 2.2 SC 2.5.8 (AA). The "8 px clearance" does not: SC 2.5.8's spacing exception uses a 24 px circle around undersized targets. 44 × 44 is the AAA level (SC 2.5.5) and Apple's guidance, not an AA requirement on mobile.
- **ΔE ≤ 2.3** is the usual CIE76 just-noticeable difference. Treat it as a heuristic for "near duplicate", not a standard.
- **Tier thresholds marked "calibrate on baseline"** (`AOI_Lift < 1.2`, `CTA_Dominance < 0.30`, `APR > 40%`, `ISR > 20%`, contour congestion > 0.55) are starting points. Calibrate them on the posture fixtures before any of them can block.
- **Statistics.** The power table and the Vendi Score worked example are arithmetically correct.
- **Unverified.** These figures come from 2026 arXiv and proceedings links that were not opened during review:
  - the 50.0–54.1% defect detection rate
  - the 73.3–94.2% self-preference rate
  - the 25% and 34% rationale gaps
  - the 62.4% agreement figure

  Open the primary papers before any of them is cited in skill docs.
