# Landing pages

Goal: marketing screens stop coming out as one generic template. Ideas from the `design-taste-frontend` skill are ported into design-agent's own references, tools and checks, built from the approved kit and passed through the gates. Decisions (user, 2026-11-18) are in KB entry `decision-landing-overhaul-port-taste-skill-ideas-into-design-agent-us`.

## Where it falls short today

| Gap | Where |
| --- | --- |
| The brief lives only in chat; nothing records the kind of business, its audience or the facts a page may state | `ProjectFileSchema` in `packages/rules/src/schema.ts` (name, platforms, stage, inspiration) |
| One paragraph against template composition, no section plans | `skill/references/process.md` section 3 |
| Every screen's structure is the agent's taste, so every landing converges on hero, three cards, logo strip, CTA | stage 8 in `skill/SKILL.md` |
| Copy lint knows the old buzzwords only | `BANNED_PHRASES` and `lintCopy` in `packages/rules/src/copy.ts` |
| Layout metrics measure density, font sizes, alignment and colours, not sections, the hero or edges | `evaluateLayout` in `packages/rules/src/metrics.ts` |
| No way to find, license or credit a photograph | none |

Kept as is: kit-only screens, the gates, `render_check` and critique, guardrails.

## Phases

Each phase is one PR, merged before the next starts: they all touch `server.ts`, `SKILL.md` and the new `landing.md` reference.

### 1. The brief on file and page plans

- `project_set` takes `brief`: `kind` (`software`, `product`, `service`, `place`, `game`), `trade` (cafe, clinic, bike shop), `audience`, `facts` (figures, prices, hours, counts, years and names the copy may state, each as written) and `people` (names the copy may use). Stored in `design/project.json`.
- New reference `skill/references/landing.md`: one section plan per kind, written as the reader's questions in order (software: what it does, show it working, how it fits my tools, what it costs; place: where, what it is like inside, what to order, when it is open, how to get there), and the hero options each kind takes. Rewrites in our words; no text copied from taste-skill.
- Marketing screens mark each section `data-section="<plan id>"`. `validate` rule `landing-plan` (warning): a marketing screen that skips a plan section or adds one the kind does not list, so the agent says why in the critique.
- `screen_remove` closes the gap run 8 found (a throwaway screen id could not be dropped).

### 2. Copy tells

- `lintCopy` gains the newer tells, each a rule with a cap: contrast frames counted together (`not X but Y`, `rather than`, `instead of`, `without the`), negation runs, two-fragment `X. Y.` headings, number-pair headings, virtue words about ourselves, process talk (`this section shows`), a stale copyright year, the default cast of names and companies, round unsourced proof figures (`3x`, `10,000+`, `98%`).
- Figures, names and years in `brief.facts` and `brief.people` pass; anything else is an invented specific (warning for figures, error for names).
- A structural check on screen html: a row of three or four sibling blocks that each hold a figure over a short label is a stat strip, refused unless every figure is a brief fact.
- `writing.md` lists the tells and what to write instead.

### 3. The deal

- `landing_deal` deals the parts a template fixes, from the kind's lists in `landing.md`: hero, nav, footer, close, section rhythm, button style. Before anything is built, at the guardrails stage.
- History in `~/.cache/design-agent/landing-history.json` (machine-wide), so a part dealt in the last projects of the same kind is dealt again.
- Inspiration traits and guardrails may veto a dealt part with a reason; the part is then dealt again from what is left. The deal and each veto are stored in `design/landing.json`.
- The guardrails board shows the deal; the `guardrails` gate approves it with the rest.
- The kit builds the dealt parts as components (`hero`, `nav`, `footer`, `close`); marketing screens carry `data-part`, and `validate` rule `landing-deal` (error) flags a marketing screen whose parts differ from the deal.

### 4. Layout checks and motion

- `render_check` on marketing screens measures, per `data-section`: one section per screen (each section fits a viewport height and fills most of it, at desktop and mobile), the hero alone on the first screen, and equal left and right edges for the content column. Thresholds live with the other marketing profile defaults and can be set in guardrails.
- Motion: a hero entrance and one or two dealt moments (`data-moment`), drawn from `motion.*` tokens. Every link and button has a hover and a focus style. `prefers-reduced-motion` turns movement off. `validate` checks the hover and focus rules and the moment count; the render takes a still frame after entrances end.

### 5. Photographs

- The user's own photographs first: `photos_upload` (a folder, a zip or files; also dropped on a new Photos board), stored in `design/photos/`.
- Otherwise `photos_search` and `photos_add` on Wikimedia Commons: CC0, public domain and CC BY used without asking, CC BY-SA through the license gate as icons do. Each file is a stand-in to replace, credited in `design/photos/credits.json`, and its `<img>` carries `data-photo` and `data-source` (`user` or `stand-in`).
- Software pages lead with real UI built from the kit, never a stock photograph.
- `validate`: an `<img>` on a screen without `data-photo` is an error; a marketing screen that credits no stand-in it shows is an error; the Photos board lists every stand-in with the shot to take in its place.

### 6. Skill and an end-to-end run

- Reread `landing.md`, `writing.md`, `tool-calls.md` and the stage text in `SKILL.md` end to end.
- Run 9, three briefs, each a landing page and one app screen where it has one: software (a developer tool), a place (a cafe with no photographs of its own), a physical product.
- Compare the three landings with each other and with run 8's: the structure, the parts and the copy should differ by kind and by deal.

## Risks

- Commons search quality varies; a stand-in is looked at full size before it is used, and the agent can only judge it through the image it reads. The Photos board makes each stand-in visible at review.
- Dealt parts can clash with a strong reference; the veto keeps the reviewer's references ahead of the deal.
- Section-per-screen on mobile: long sections are normal at 360px. Measure the rule at desktop and check only the hero at mobile unless the run shows otherwise.
- More rules mean more refusals; each new copy rule starts as a warning unless it names something the brief contradicts.
