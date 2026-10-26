# Web Design Rules

Web platform overlay rules extending core invariants for web implementations.

## Typography and Units

- Use `rem` for typography sizing to respect root font size and user browser preferences (`body-size`) [W3C Web].
- Base body text size must be at least 1rem (16px) (`body-size`) [W3C Web].

## CSS Custom Properties and Tokens

- Expose design tokens as CSS custom properties named `--group-name` with dot paths converted to dashes (e.g. `color.text.primary` becomes `--color-text-primary`) (`token-ref`) [W3C CSS].
- Design tokens exposed to CSS use `px` or `rem` units (`token-ref`) [W3C CSS].
- Components must reference CSS custom property tokens, never hardcoded raw color, radius, or spacing values (`raw-color`, `raw-radius`, `raw-spacing`) [W3C CSS].

## Theming and Color

- Implement dark mode using `@media (prefers-color-scheme: dark)` combined with a manual override via a `data-theme` attribute on the root element (`dark-mode`) [W3C CSS].

## Borders and Dividers

- Input fields use `color.border.*` for their outline (`contrast-ui`) [WCAG 2.2 SC 1.4.11].
- List and table separators use `color.divider.*` [Design system practice].

## Focus and Interactive States

- Keyboard focus indicators must use `:focus-visible` with an outline of at least 2px thickness and at least 3:1 contrast against adjacent background colors (`contrast-ui`, `states`) [WCAG 2.2 SC 2.4.11] [WCAG 2.2 SC 2.4.13].
- Do not create hover-only affordances; all functionality and content accessible on hover must be operable via keyboard focus and touch devices (`states`) [WCAG 2.2 SC 2.1.1].

## Targets

- Interactive targets must measure at least 24 by 24 CSS px for Level AA conformance (`hit-target`) [WCAG 2.2 SC 2.5.8].
- Touch targets should measure at least 44 by 44 CSS px for Level AAA conformance (`hit-target`) [WCAG 2.2 SC 2.5.5].

## Responsive Layout and Reflow

- Layouts must support viewports down to 320px width without horizontal scrolling or loss of content and functionality [WCAG 2.2 SC 1.4.10 Reflow].

## Motion

- Support `prefers-reduced-motion` media queries by eliminating non-essential animations and transitions [WCAG 2.2 SC 2.3.3] [W3C CSS].

## HTML Semantics and ARIA

- Use native semantic HTML elements (`<button>`, `<dialog>`, `<nav>`, `<main>`) before reaching for custom ARIA roles and attributes [W3C HTML] [W3C ARIA].

## Modals and Dialogs

- Modal dialogs must trap focus within the active container when open and close immediately upon pressing `Escape` [WAI-ARIA].

## Forms and Validation

- Every form input must have an explicitly associated `<label>` element [WCAG 2.2 SC 3.3.2].
- Validation errors must be displayed in visible text adjacent to the corresponding input field, not communicated by color alone (`contrast-text`) [WCAG 2.2 SC 1.4.1] [WCAG 2.2 SC 3.3.2].
