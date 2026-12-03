# Product UI patterns

Guidance for forms, overlays, navigation, menus, feedback and translation. None of these rules is checked by `validate` or `render_check` yet; apply them while building components and screens, and run through them in the critique. Values marked *uncalibrated* have no study behind the exact number.

## Forms

- One column. Put fields on one row only when they form one idea: first and last name, city and postal code, card expiry and security code.
- Size fixed-length fields to their content: postal code, security code, expiry and quantity get `max-width` of about the expected characters in `ch` plus padding. Names, emails and street addresses span the column.
- Every field has a visible label. A placeholder is an example, never the label.
- Mark the minority. When most fields are required, mark the optional ones "(optional)" and drop the asterisks; when most are optional, mark the required ones.
- Validate when the user leaves a field, not on every keystroke. Clear an error as soon as the input becomes valid while typing.
- Put each error next to its field, say how to fix it ("Enter a date after 1 January 2026", not "Invalid date"), set `aria-invalid="true"` and link the message with `aria-describedby`. Never report a field error only in a toast.
- On submitting a long form with errors, show an error summary at the top that links to each field, and move focus to it.
- Use the right `type` (`email`, `tel`, `url`), `inputmode` (`numeric` for codes and card numbers, `decimal` for amounts) and `autocomplete` tokens (`given-name`, `email`, `postal-code`, `one-time-code`), so phones show the right keyboard and autofill works.
- Formatting rules go in help text under the label, linked with `aria-describedby`. Tooltips carry only extra context; touch users miss them.
- Show a character counter only for a hard limit.
- The submit button says what it does ("Create account", "Pay 42.00 €"), not "Submit".
- Pre-check boxes only for preferences such as "Remember me". Marketing consent, add-ons and terms start unchecked.

## Overlays

Pick the lightest overlay that fits:

| Need | Use |
| --- | --- |
| A blocking decision or a short focused task | Dialog |
| Inspecting or editing an item while its list stays in view | Sheet or side drawer |
| A few options anchored to a control (filters, sort, quick actions) | Popover or menu |
| More detail inside a list or table row | Inline expansion |

Dialogs:

- Widths: 400–480px for a confirmation, 560–640px for a form, 800px and up for a workspace; never wider than 90vw.
- The scrim dims the page with black at 40–60% alpha in oklch (`oklch(0 0 0 / 0.5)`) or a scrim token.
- Focus moves into the dialog on open, Tab cycles inside it, Escape closes it, and focus returns to the control that opened it. Use `<dialog>` with `showModal()` or `role="dialog"` with `aria-modal="true"` and an `aria-labelledby` title.
- Every dialog has a visible close: an × button or Cancel. Closing on a scrim click is fine except for destructive dialogs and forms with unsaved input.
- Never open a dialog over a dialog. Turn the dialog into steps, or move the flow to a page.

Destructive actions:

- Style the destructive action apart from the confirming one (outlined or text in the danger color against the filled primary) and keep at least 24px between them, or put them at opposite ends of the action row.
- Prefer Undo over a confirmation dialog for deletes that can be reversed. Confirm only what cannot be undone or reaches far (a whole project, billing); for the largest, ask the user to type the item's name.
- Button order follows the platform: on Apple platforms the primary action sits on the right with Cancel to its left; do not impose one order on every platform.

## Navigation

- Primary navigation: 4 to 7 items. Group the rest under a menu or a sidebar section.
- Phones: a bottom tab bar with 3 to 5 destinations, each with an icon and a text label. Keep the drawer for secondary links.
- Mark the current item with `aria-current="page"` and a visible difference besides color: weight, an indicator bar or a filled pill.
- Add breadcrumbs from three levels deep.
- Apps with 15 or more actions or routes get a command palette on Cmd/Ctrl+K. Show shortcuts in menus and tooltips. Single-key shortcuts work only while focus is outside text fields.
- Underline links inside prose. Navigation, cards and footers may drop the underline because their layout says they are links.
- Nothing essential appears only on hover. Wrap hover reveals in `@media (hover: hover)` and keep row actions visible or behind an overflow button on touch.

## Menus

Nested menus that open on hover predict where the pointer is heading, so a diagonal move toward the submenu does not open a sibling on the way:

- Keep the submenu open while the pointer stays inside the triangle formed by its last position before leaving the parent item and the two near corners of the submenu.
- Re-check every 50–100ms and close after 300ms without progress. jQuery-menu-aim tracks the last 3 pointer positions with a 300ms delay; Radix's Dropdown Menu and Context Menu submenus use a grace polygon with no delay.
- Keyboard: ArrowRight opens a submenu and ArrowLeft closes it (mirrored in right-to-left), Enter and Space activate, Escape closes one level. Triggers carry `aria-haspopup="menu"` and `aria-expanded`.
- Touch: submenus open on tap, never on hover.
- Single-level menus need none of this.

## Feedback

Waiting:

- Under about 300ms, show nothing; a spinner that flashes reads as a glitch.
- 300ms to 10s: a skeleton in the final layout's geometry for content, an inline spinner on the button for a submission.
- Over 10s: a determinate progress bar with a step count or percentage, and Cancel.
- Content replacing a skeleton must not shift the layout.
- Toggles, likes and checkbox completions update at once (optimistic) and roll back with a visible error if the request fails.

Toasts:

- For short, non-blocking confirmations of something the user just did ("Message archived").
- Padding: inline at least equal to block, typically 16px by 12px.
- Auto-dismiss after about 4000ms plus 300ms per word (*uncalibrated*), pause while hovered or focused, and give the region `role="status"`.
- A toast with an action (Undo, Retry, View) or reporting an error stays until dismissed. WCAG 2.2.1 asks only that time limits can be turned off, adjusted or extended; keeping these on screen is the simple way to meet it.
- Errors about a field belong next to the field; errors about a whole page belong in an inline banner.
- Confirm the end of a long flow (checkout, an application) on a page or banner that keeps the reference details, not a toast.

Empty states:

- First use: say what will appear here and offer the one action that creates it.
- No results from a search or filter: say so, show the query, and offer "Clear filters" or a broader search. Never offer "Create" here.
- Read-only or no permission: explain why it is empty and who can change that. No call to action.
- Cleared (inbox zero, all tasks done): a short acknowledgement; no action needed.

## Translation

- Labels grow 30–50% in German, Finnish and Russian over short English strings (10–20% over long copy). Buttons, tabs and navigation labels must grow or wrap at +40% without clipping; never pair a fixed width with `white-space: nowrap` and `overflow: hidden` on a label.
- Use logical properties (`margin-inline-start`, `padding-inline`, `inset-inline-end`, `text-align: start`) so layouts mirror in right-to-left languages.
- In right-to-left, mirror directional icons (back, forward, list indents, progress). Do not mirror media controls, clocks, numbers, checkmarks or logos.
- Chinese, Japanese and Korean body text: line height 1.6 to 1.8, `letter-spacing: 0`, and no `text-align: justify` without line-break rules.
- Format dates, times, numbers and currency with `Intl.DateTimeFormat` and `Intl.NumberFormat` from the user's locale; never hard-code `MM/DD/YYYY` or `$1,000.00`.
