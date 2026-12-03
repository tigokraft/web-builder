# Anti-Slop Writing Guidelines

Rules apply across UI copy, error messages, docs and marketing, canvas comment replies, and agent messages to the user. [Apple Style Guide] [Google developer docs style guide] [Mailchimp content style guide]

## Core Rules
- Assume a real person reads every word and infers meaning from it.
- Say each thing once; avoid restating points or recapping what the reader just saw. [Google developer docs style guide]
- Lead with the point and front-load essential information. [Google developer docs style guide]
- Express one idea per sentence in UI copy. [Apple Style Guide]
- Choose specific over general phrasing (e.g., "3 files", not "several files"). [Google developer docs style guide]
- Use numerals instead of words for numbers in UI copy. [Apple Style Guide]
- Use sentence case for UI labels, titles, and headings. [Apple Style Guide] [Google developer docs style guide]

## UI Elements
- Label buttons with a verb plus object (e.g., "Save changes", "Delete project"), never generic text like "Submit" or "OK". [Apple Style Guide] [Google developer docs style guide]
- Write error messages that explain what happened and what to do next; never assign blame, use exclamation marks, or say "Oops". [Apple Style Guide] [Mailchimp content style guide]
- State what goes in empty spaces and provide the single action to fill them, when the user can fill them; filtered, read-only and cleared states take no creation action (see [product-patterns.md](product-patterns.md#feedback)). [Apple HIG] [Material 3]

## Agent Messages and Comment Replies
- Report what changed and what is pending; omit process narration and thinking steps.
- Provide direct answers without conversational preamble, hedging, or sign-offs.

## Banned Phrases
The copy linter enforces `banned-phrase` against the following filler and hype words:
- `delve`
- `seamless`
- `leverage`
- `robust`
- `elevate`
- `unlock`
- `empower`
- `cutting-edge`
- `game-changer`
- `supercharge`
- `effortless`
- `in today's fast-paced`
- `it's worth noting`
- `let's dive in`
- `great question`
- `I hope this helps`
- `feel free to`
- `rest assured`
- `harness the power`
- `unleash`
- `embark`
- `tapestry`
- `realm`
- `look no further`
- `best-in-class`
- `world-class`
- `next-level`

## Marketing Tells

All checks emit warnings except `stock-name`, `invented-name`, and `stat-strip`, which are errors and block the screens gate.

### Wording tells

Checked on every screen and component (context `ui`).

- `contrast-frame`: more than one of `not X but Y`, `rather than`, `instead of`, `without the`.
  State what the thing is, once, without setting it against something else.
- `negation-run`: three sentences in a row with a negation.
  Say what it does instead of listing what it does not.
- `virtue-phrase`: `passionate`, `dedicated to`, `committed to`, `obsessed with`, `we care`, `we believe`, `trusted by`, `innovative`, `state-of-the-art`, `top-notch`, `premium quality`, `industry-leading`, `unparalleled`, `unmatched`.
  Show the evidence (a fact, a name, a figure from the brief) instead of praising ourselves.
- `process-talk`: `this section`, `below you'll find`, `below you will find`, `scroll down`, `as shown below`, `see below`, `the following section`.
  Remove the narration and state the content.
- `stock-name`: error unless the name is in `brief.people`: `jane doe`, `john doe`, `john smith`, `jane smith`, `sarah chen`, `sarah johnson`, `alex johnson`, `alex rivera`, `emily chen`, `michael chen`, `acme`, `acme corp`, `acme inc`, `globex`, `initech`, `contoso`, `umbrella corp`, `example inc`, `lorem ipsum`.
  Use a real name from `brief.people` or remove the attribution.
- `stale-copyright`: copyright year older than the current year.
  Use the current year.

### Heading tells

Checked on every screen.

- `fragment-heading`: more than one heading made of short full-stop fragments such as Fast. Private. Yours.
  Write the heading as one plain sentence.
- `number-pair-heading`: a heading with two or more numbers.
  Lead with one claim and put figures in the body where they can be sourced.

### Brief checks

Checked on marketing screens only, outside any element marked `data-sample`.

- `proof-figure`: a figure ending in `x`, `+` or `%` that is not in `brief.facts`.
  Use a figure from `brief.facts` or drop it.
- `invented-figure`: any other figure not in `brief.facts` (bare 0 to 12 without unit is not a figure; copyright years are skipped).
  Add it to `brief.facts` if true, or drop it.
- `invented-name`: error: the name before the first comma or dash in a cite, figcaption or a footer inside a blockquote must be in `brief.people` or be the project name.
  Use a name from `brief.people` or remove the attribution.
- `stat-strip`: error: a row of 3 or 4 blocks that each hold a number over a short label, unless every figure is in `brief.facts`; a numbered steps row is not a stat strip (an `ol`, or blocks numbered 1, 2, 3 or 01, 02, 03 in order).
  Drop the strip, or use only figures listed in `brief.facts`.

## Banned Patterns
- Opening with praise of the question (e.g., "Great question!", "That is a great observation").
- Closing with an offer list or hedging sign-off (e.g., "Let me know if you need anything else!").
- Triads of adjectives (e.g., "fast, scalable, and robust").
- "Not X, but Y" framing used for rhetorical drama.
- Rhetorical questions.
- Em dash chains (more than one em dash per paragraph or chained thoughts).
- Headers on short answers.
- Bold text scattered through sentences for arbitrary emphasis.

## Enforced Linter Rule IDs
The copy linter strictly enforces the following rule IDs:
- `banned-phrase`: flags prohibited marketing, buzzword, or conversational filler phrases.
- `repetition`: flags repeated phrases or immediate restatements.
- `recap`: flags redundant recaps of previously visible text.
- `vague-button`: flags nondescript button labels such as "Submit" or "OK".
- `button-length`: flags button labels exceeding action length bounds.
- `exclamation`: flags unnecessary exclamation marks.
- `blame`: flags accusatory phrasing in error messages.
- `sentence-length`: flags run-on or multi-clause sentences in UI copy.
- `em-dash`: flags consecutive or chained em dashes.
- `hedging`: flags apologetic or tentative filler expressions.
- `empty-hype`: flags unsupported superlatives and hype.

## Examples

| Context | Before (Slop) | After (Direct) |
| :--- | :--- | :--- |
| UI label | Notification Preferences and Delivery Settings | Notification settings |
| Error | Oops! Something went wrong! You entered an invalid email address. | Enter an email address formatted as name@example.com. |
| Empty state | There are currently no items to display in this list yet. | No projects yet. Create a project to start building. |
| Button | Submit | Save changes |
| Doc sentence | In today's fast-paced landscape, our robust platform empowers you to seamlessly unlock cutting-edge analytics. | View user analytics in real time. |
| Agent message | Great question! Let's dive in. I delved into the files to create the components, and I hope this helps! Feel free to ask if you need anything else. | Added Button and Input components. Pending token review. |
