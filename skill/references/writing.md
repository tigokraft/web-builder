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
- State what goes in empty spaces and provide the single action to fill them. [Apple HIG] [Material 3]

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
