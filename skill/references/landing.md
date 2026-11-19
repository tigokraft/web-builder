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
- Real product UI built from the kit, populated with representative data and active controls. Never a stock photograph.
- Value proposition and primary action on the left, interactive demo workflow on the right.
- Live canvas viewport showing the core workspace and tool panels in use.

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
- Physical product presentation with primary material callouts and prominent order action.
- Split view pairing the full object silhouette with an exploded construction detail.
- Direct angle view focusing on scale, tactile controls, and finish.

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
- Statement of service offering and target client alongside an interactive booking form.
- Outcome summary with clear turnaround figures and an intake contact action.
- Deliverable overview showing sample output alongside the primary consultation button.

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
- Interior atmosphere view with current opening status and address badge.
- Split layout showing the interior space next to today's specials board.
- Entrance view with transit directions, weekly schedule badge, and reservation action.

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
- Direct gameplay capture with active HUD elements, platform badges, and wishlist button.
- In-engine scene highlighting the main character and core mechanic alongside release platforms.
- Playable moment or gameplay clip viewport framed by key art and store links.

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
