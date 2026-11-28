# Empty states

Goal: an empty list, board or inbox looks like the product it belongs to. The space is filled with a faded copy of the product's own parts and a sentence about how this list works, not a large generic icon, a stock illustration or "No items yet".

Reference: a "Recently deleted" view. Header and its "Delete now" action stay in place. Above the title sit three task rows built from the real checkbox in the accent colour and dashed bars the size of a task title, fading from full opacity to almost none. The body states the rule ("they'll appear here for 30 days before being permanently deleted"). The only action is a secondary "View tasks", since nothing can be created in a trash list.

## Where it falls short today

| Gap | Where |
| --- | --- |
| Empty state is kit component 13 with no guidance on types, drawing, copy or action | stage 7 in `skill/SKILL.md` |
| One example line for empty-state copy | `skill/references/writing.md` |
| Nothing stops a lone icon in a tinted circle or an illustration `<img>` | `validateComponents` in `packages/rules/src/components.ts` |
| Copy lint has no empty-state templates | `lintCopy` in `packages/rules/src/copy.ts` |
| Screens render only with data; the empty and loading views of a list are never built or reviewed | `screen_upsert`, `render_check` |

## Research

- Design systems split empty states by cause: first use, user cleared, no results. First use and cleared take a picture and an action; no results takes a small state with a hint to change the query and no picture ([eBay Playbook](https://playbook.ebay.com/design-system/patterns/empty-states), [PatternFly](https://patternfly.org/components/empty-state/design-guidelines), [Dynatrace](https://developer.dynatrace.com/design/components/content/EmptyState/usage/), [Carbon](https://carbondesignsystem.com/patterns/empty-states-pattern/)).
- An empty state reports what the system knows, says how content arrives and opens the main task; "no items" shown while data loads costs trust ([NN/g](https://nngroup.com/articles/empty-state-interface-design)).
- Skeleton while loading, empty state only after data loaded empty ([Cognite Aura](https://docs.cognite.com/aura-design-system/primitives/empty-state)). One illustration per page ([Elastic EUI](https://eui.elastic.co/pr_8515/new-docs/docs/display/empty-prompt/guidelines)).
- Faded preview rows are one designed answer; text only, with the cursor already in the new-item field, is another (Things 3, [pivotlog](https://pivotlog.net/what-good-empty-states-look-like/)). The generic glyph in a circle is neither.

## Phases

Each phase is one PR. Starts after landing phase 2: phase 3 here reuses `brief.facts` and the invented-specifics check.

### 1. Reference and kit contract

- New reference `skill/references/empty-states.md`, in our words: the types (`first-use`, `cleared`, `no-results`, `filtered`, `archive`), what each says and which action it takes; anatomy (picture, title, body, action, header kept); how to draw a ghost from kit parts; when to draw nothing (no results, filters, small panels, a list whose new-item field is on screen).
- The kit's empty state component lists the types the product needs as `variants`; its root carries `data-empty="<type>"`.
- `validate` rule `empty-types` (error): a kit with list, card or navigation components and no empty state, or an empty state without a type.
- Stage 7 text in `SKILL.md` points to the reference; `writing.md` gets one row per type.

### 2. Ghost pictures

- A picture is a `data-ghost` container, `aria-hidden`, holding two or more instances of another kit component (list row, card, checkbox, table row) with text replaced by placeholder bars. Fade steps come from tokens (`color.ghost.*` or an opacity scale), not inline values.
- `validate` rule `empty-generic-glyph` (error): an empty state whose only visual is a single icon above 32px, alone or in a round or tinted container, or an `<img>` or SVG illustration not marked `data-ghost` or `data-photo`.
- `data-empty-visual="none"` declares a text-only state; allowed for every type and required for `no-results` and `filtered`.
- The kit render shows each type, so the reviewer sees the ghosts at the `kit` gate.

### 3. Copy and action

- `lintCopy` rule `empty-template` (warning): "No items", "Nothing to see here", "Nothing here yet", "Get started", "your first", "It's lonely here" and their stems, in an element under `data-empty`.
- A figure or period in empty-state copy ("30 days") must be a `brief.facts` entry, as landing copy figures are.
- `validate` rule `empty-action` (error): a primary button in `cleared`, `archive` or `no-results`; a `no-results` state without a way to change the query.
- Critique checklist item: does the body say how items arrive or what happens to them, and would this empty state fit any other product?

### 4. Empty and loading screens

- `screen_upsert` takes `views`: `empty` (with its type) and `loading`, each its own html from the same kit. A screen with `data-collection` needs both.
- `render_check` renders each view and the critique covers each; the `screens` gate lists them under their screen.
- `validate` rule `empty-layout` (error): the empty view drops or moves the header, nav or page actions of the default view (compared by `data-part` and top-level order).
- `loading` uses the skeleton component shaped like the rows it stands in for; `validate` refuses a spinner alone on a collection screen.

### 5. Run 10

- Two briefs: a task app (inbox, project, trash) and an analytics dashboard (no data connected, a filter with no matches).
- Compare their empty states with each other: the ghosts are built from each product's own parts and the copy names each list's rule.

## Later, same idea

Fill blank space with a faded copy of the product, not decoration: content-shaped skeletons outside collections, charts before data (faint axes, no fake series), first-run dashboards, inbox zero, 404 pages, search before a query (recent and suggested items). Planned once run 10 shows the empty-state rules hold.

## Risks

- Faded rows on every empty state becomes the next template. The reference gives text-only states equal standing and requires them for no results and filters; the critique asks whether the state fits any other product.
- The ghost check reads markup; a container of unrelated kit parts passes. The reviewer sees every type on the kit board.
- `views` doubles screen renders on collection screens; render time grows with them.
- Templates in `empty-template` start as warnings; real products do say "No projects yet" when the next sentence carries the meaning.
