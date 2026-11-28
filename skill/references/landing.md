# Landing Reference

A marketing screen (profile `marketing`) presents a business to a visitor. Its structure comes from the kind's section plan, read as the visitor's questions in order.

## Marking sections

Every top-level section of a marketing screen carries `data-section` with a plan id. Use one id per section. A page may repeat an id only when one question really needs two blocks.

## data-sample

Mark embedded product UI (sample rows, sample names, sample numbers) with the `data-sample` attribute. Text inside skips the `proof-figure`, `invented-figure`, `invented-name`, and `stat-strip` checks, but keeps wording tells.

## software

| Section | Required | Visitor question |
| :--- | :--- | :--- |
| `hero` | yes | What does it do? |
| `product` | yes | Show it working |
| `workflow` | no | How does it fit my day? |
| `integrations` | no | Does it work with my tools? |
| `proof` | no | Who uses it? |
| `pricing` | yes | What does it cost? |
| `faq` | no | What about my specific doubt? |
| `close` | yes | How do I start? |

### Hero options

| Option | What the first screen shows |
| :--- | :--- |
| `ui-full` | The product UI fills the first screen under a one-line headline. |
| `split-ui` | Headline and one action on the left, the live product UI on the right. |
| `ui-detail` | One cropped detail of the UI at large scale beside a short headline. |
| `ui-sequence` | Headline over three UI states in a row, one task from start to finish. |

## product

| Section | Required | Visitor question |
| :--- | :--- | :--- |
| `hero` | yes | What is it? |
| `detail` | yes | What is it made of and how does it work? |
| `use` | no | What is using it like? |
| `specs` | no | Sizes and materials |
| `proof` | no | What do owners say? |
| `buy` | yes | What does it cost and where do I get it? |
| `shipping` | no | Delivery and returns |
| `close` | yes | How do I order? |

### Hero options

| Option | What the first screen shows |
| :--- | :--- |
| `object` | The product large on a plain ground with its name and price. |
| `in-use` | The product in use, in its place, with the headline over the image. |
| `material` | A close-up of material or detail beside the headline. |
| `split-buy` | The product on the left, price and buy action on the right. |

## service

| Section | Required | Visitor question |
| :--- | :--- | :--- |
| `hero` | yes | What do you do and for whom? |
| `services` | yes | What exactly can I get? |
| `process` | no | What happens when I book? |
| `people` | no | Who will I deal with? |
| `proof` | no | Who have you helped? |
| `pricing` | no | What does it cost? |
| `area` | no | Where and when do you work? |
| `contact` | yes | How do I reach you? |

### Hero options

| Option | What the first screen shows |
| :--- | :--- |
| `portrait` | Headline beside a portrait of the people who do the work. |
| `result` | A finished job fills the screen under the headline. |
| `split-book` | Headline on the left, booking or contact panel on the right. |
| `statement` | A large type statement of what you do and for whom, with the contact line and no image. |

## place

| Section | Required | Visitor question |
| :--- | :--- | :--- |
| `hero` | yes | Where is it and what is it? |
| `inside` | yes | What is it like inside? |
| `menu` | yes | What can I order or get there? |
| `hours` | yes | When is it open? |
| `location` | yes | How do I get there? |
| `events` | no | What is on? |
| `people` | no | Who runs it? |
| `close` | no | How do I book or visit? |

### Hero options

| Option | What the first screen shows |
| :--- | :--- |
| `room` | The interior fills the screen with the name, today's hours and the address. |
| `street` | The entrance or street view with the address and directions. |
| `menu-first` | Today's menu or offer leads, with a strip of photographs. |
| `map-first` | Map, address and hours lead, with one photograph. |

## game

| Section | Required | Visitor question |
| :--- | :--- | :--- |
| `hero` | yes | What is it? |
| `play` | yes | What do I do in it? |
| `world` | no | What is the setting? |
| `modes` | no | Solo or multiplayer? |
| `platforms` | yes | Where can I play it? |
| `media` | no | Screenshots and trailer |
| `community` | no | Who plays it? |
| `close` | yes | How do I get it or wishlist it? |

### Hero options

| Option | What the first screen shows |
| :--- | :--- |
| `key-art` | Key art fills the screen with the logo and store buttons. |
| `gameplay` | A gameplay capture or looping clip leads, with the logo over it. |
| `character` | The main character over world art, with the logo and platforms. |
| `split-store` | Gameplay on the left, platforms and wishlist on the right. |

## Dealt parts

At the guardrails stage, call `landing_deal` after `project_set` has a brief kind. The server deals one option per part (`hero`, `nav`, `footer`, `close`, `rhythm`, `button`), avoids options dealt to recent projects of the same kind, and stores the deal in `design/landing.json`.

When an inspiration trait or a guardrail rules a dealt option out, call `landing_deal` with `veto`, a list of `part` and `reason`. The server deals that part again and shows the reason to the reviewer.

The `guardrails` gate approves the deal with the guardrails. Dealing again after approval needs a new approval.

At the kit stage, build the dealt `hero`, `nav`, `footer`, `close`, and `button` as components whose root carries `data-part` with the part name and `data-option` with the dealt option id.

Marketing screens use those components, keep their `data-part` and `data-option` attributes, and set `data-rhythm` with the dealt rhythm on the screen root. `validate` returns `landing-deal` errors when a part differs from the deal, a marketing screen lacks `nav` or `footer` (the hero part is required only on a screen that has a hero section (data-section hero), so secondary marketing pages such as pricing need no dealt hero; `close` when it has a close or contact section), lacks the dealt `data-rhythm`, or the project has no deal.

### nav

| Option | What it looks like |
| :--- | :--- |
| `bar-left` | Logo on the left, links on the right, one action at the end. |
| `bar-split` | Logo centred, links split on either side. |
| `minimal` | Logo and one action; other links behind a menu button. |
| `rail` | A vertical rail on the left edge at desktop, a top bar at mobile. |

### footer

| Option | What it looks like |
| :--- | :--- |
| `columns` | Link columns with the legal line under them. |
| `single-line` | One row with the name, the legal line and a few links. |
| `wordmark` | An oversized wordmark with contact details. |
| `contact-card` | Address, hours and contact as a card; links come second. |

### close

| Option | What it looks like |
| :--- | :--- |
| `action-band` | A full-width band with one line and one action. |
| `inline-form` | The signup, booking or order form inline on the page. |
| `contact-split` | Contact details on one side, a map or form on the other. |
| `last-answer` | A last answer to the most common doubt, then one action. |

### rhythm

| Option | What it looks like |
| :--- | :--- |
| `alternating` | Text and media swap sides section by section. |
| `centred` | Every section in one centred column. |
| `editorial` | Asymmetric columns with a wide margin for labels. |
| `bands` | Sections sit on alternating background bands. |

### button

| Option | What it looks like |
| :--- | :--- |
| `solid-pill` | Solid fill, fully rounded. |
| `solid-square` | Solid fill, corners from the radius token. |
| `outline` | Border only, filled on hover. |
| `text-arrow` | Text with an arrow, no box. |

## Layout and motion

`render_check` on marketing screens measures each `data-section`. Rules check `hero-fold` (the section after the hero starting before the fold), `section-height` (a section other than the hero being too tall, though sections spanning multiple viewports are not flagged), `section-fill` (a section other than the hero and the last one being too short), and `edge-balance` (the content column's left and right gaps differing; full-bleed media is ignored; skipped when the dealt rhythm is `editorial`). Desktop runs all four; mobile runs only `hero-fold`. See [guardrails.md](guardrails.md) for the defaults and how to set them. Before the screenshot, the render finishes every animation so the still frame shows the end state.

A marketing screen gives the hero section an entrance marked with `data-entrance` and one or two moments marked with `data-moment`. Durations and easings must be drawn from motion tokens via `var(--motion-...)`, never raw literals. Any movement (keyframes, animations, or transitions of transform, position, inset, or margin) must include an `@media (prefers-reduced-motion: reduce)` block that turns movement off.

## Brief

At the brief stage, ask the user:
- The business kind: `software`, `product`, `service`, `place`, or `game`.
- The trade (such as cafe or clinic).
- The audience.
- Concrete facts: figures, prices, hours, counts, years, and names the copy may state. Copy facts as the user wrote them.
- People: names the copy may use.

Figures and names on a marketing screen must come from `brief.facts` and `brief.people`, which `validate` checks via `proof-figure`, `invented-figure`, `invented-name`, `stat-strip`, and `stock-name`. See [writing.md](writing.md) for details.

## Skipping or adding a section

When a marketing screen skips a required section, uses an unlisted id, or omits section attributes, `validate` returns a `landing-plan` warning.

When a page has a reason to differ:
- Keep the warning.
- Give the reason in the critique rationale.
