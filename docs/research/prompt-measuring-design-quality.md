# Deep research prompt: measuring design quality

Paste everything below the line into Gemini Deep Research. Save the report as `docs/research/measuring-design-quality.md`.

---

# Research brief: measuring the quality of AI-generated UI automatically

## Output format

Text only. No charts, graphs, diagrams, images, infographics or generated visuals of any kind. Use headings, prose, bullet lists and plain markdown tables. Write formulas as plain text or inline code.

## Context

I build `design-agent`, an MCP server that has an LLM agent produce design systems, product screens and landing pages. Quality is checked in three ways:
- deterministic rules on tokens and the rendered DOM (spacing ratios, contrast, type metrics, color area, composition balance, motion timing)
- an agent self-critique against a checklist; for hierarchy it uses an 8 px blur of the screenshot as a stand-in for saliency
- human review at gates

I want better ways to tell whether a design is good, and to compare one version of the agent with another, without relying only on my own judgment.

## Questions

### 1. Visual attention and hierarchy prediction
- Which saliency or attention models predict where people look on UI screenshots, as opposed to natural images? Cover UMSI (Fosco et al. 2020), UEyes (Jiang et al. 2023), DeepGaze IIE and scanpath models for GUIs. Report accuracy on UI data, licenses, model size, and whether they run on CPU in Node or Python.
- How well do they agree with real eye tracking on landing pages and dashboards?
- Can a predicted saliency map show whether the intended focal element (the primary CTA or the headline) wins attention? What scoring would work?

### 2. Aesthetic and quality scoring
- Computational aesthetics models for web pages and GUIs: Reinecke et al.'s colorfulness and visual complexity, Miniukovich & De Angeli's metrics, Aalto Interface Metrics (AIM), and learned aesthetic predictors. How well do they predict human ratings, and where do they fail?
- Do any metrics reliably separate generic, template-looking output from distinctive work?

### 3. LLM and VLM judges for UI
- What datasets and methods exist for UI critique by vision-language models? Cover UICrit (2024), design critique benchmarks, and Design2Code and WebSight-style benchmarks with their human-agreement results.
- Which known biases (position, verbosity, self-preference, favoring polish over usability) affect VLM judges of UI, and what mitigates them (pairwise comparison, rubrics, ensembles, calibration against human labels)?
- Pairwise preference compared with absolute scores: which is more reliable for design, and how many comparisons are needed?

### 4. Benchmarking the agent itself
- How should a design-generation benchmark be structured? Cover:
  - the brief set and its diversity
  - fixed seeds
  - metrics per stage
  - human preference panels (sample sizes, rater expertise, inter-rater agreement)
  - regression detection between agent versions
- Which published benchmarks for UI or web generation (2023–2026) can I learn from or reuse?
- Diversity: how to measure whether outputs across briefs converge on one look, for example the Vendi score on screenshot embeddings. What embedding models suit UI screenshots?

### 5. Usability without users
- Which automated proxies for usability have evidence behind them: task-flow length, GOMS/KLM estimates, and LLM agents completing tasks on the generated UI? How well do they match real usability-test results?

## Required output

For every method, give:
- what it measures
- validation evidence against humans (correlation, dataset, n)
- cost to run (compute, license, setup)
- how it would plug into a pipeline that renders HTML in headless Chromium and has Node and Python available

Mark which methods are research-only and which are production-ready.

End with a recommended evaluation stack in three tiers:
- run on every render
- run per agent release
- run occasionally with humans

For each tier, give concrete tools, metrics and thresholds.
