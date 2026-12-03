export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

export interface BuildComponentDocInput {
  html: string;
  states?: readonly string[] | string[];
  cssVars?: string;
  theme: "light" | "dark";
  measureHook?: boolean;
}

export type ComponentDocInput = BuildComponentDocInput;
export type BuildComponentDocOptions = BuildComponentDocInput;

export function buildComponentDoc(input: BuildComponentDocInput): string {
  const { html, states: rawStates, cssVars = "", theme, measureHook = false } = input;

  const states =
    rawStates && rawStates.length > 0
      ? rawStates
      : ["default"];

  const chromeAttr = measureHook ? " data-design-agent-chrome" : "";

  const statesHtml = states
    .map((state) => {
      const safeState = escapeHtml(state);
      return `
        <div class="state-container">
          <div class="state-label"${chromeAttr}>${safeState}</div>
          <div class="state-${safeState}" data-state="${safeState}">
            ${html}
          </div>
        </div>
      `;
    })
    .join("\n");

  const rootAttr = measureHook ? " data-design-agent-root" : "";

  return `<!DOCTYPE html>
<html data-theme="${theme}">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <style>
    ${cssVars}

    *, *::before, *::after {
      box-sizing: border-box;
    }

    html, body {
      margin: 0;
      padding: 0;
    }

    body {
      background-color: var(--color-bg-base, white);
      padding: 24px;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
    }

    .preview-grid {
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      gap: 24px;
    }

    .state-container {
      min-width: 0;
      display: flex;
      flex-direction: column;
      gap: 8px;
    }

    .state-label {
      font-size: 11px;
      font-weight: 500;
      text-transform: uppercase;
      letter-spacing: 0.5px;
      color: var(--color-text-muted, oklch(0.6268 0 0));
      user-select: none;
    }
  </style>
</head>
<body data-theme="${theme}">
  <div class="preview-grid"${rootAttr}>
    ${statesHtml}
  </div>
  <script>
    function reportHeight() {
      var h = document.documentElement.scrollHeight || document.body.scrollHeight;
      window.parent.postMessage({ type: 'preview-height', height: h }, '*');
    }
    window.addEventListener('load', reportHeight);
    if (typeof ResizeObserver !== 'undefined') {
      new ResizeObserver(reportHeight).observe(document.body);
    }
    setTimeout(reportHeight, 50);
  </script>
</body>
</html>`;
}

export interface BuildScreenDocInput {
  html: string;
  title?: string;
  cssVars?: string;
  theme: "light" | "dark";
  measureHook?: boolean;
}

export type ScreenDocInput = BuildScreenDocInput;
export type BuildScreenDocOptions = BuildScreenDocInput;

export function buildScreenDoc(input: BuildScreenDocInput): string {
  const { html, title, cssVars = "", theme, measureHook = false } = input;

  const titleHtml =
    title !== undefined ? `\n  <title>${escapeHtml(title)}</title>` : "";

  const bodyContent = measureHook
    ? `<div data-design-agent-root>\n    ${html}\n  </div>`
    : html;

  return `<!DOCTYPE html>
<html data-theme="${theme}">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">${titleHtml}
  <style>
    ${cssVars}

    *, *::before, *::after {
      box-sizing: border-box;
    }

    html, body {
      margin: 0;
      padding: 0;
      min-height: 100%;
    }

    body {
      background-color: var(--color-bg-base, white);
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
    }
  </style>
</head>
<body data-theme="${theme}">
  ${bodyContent}
  <script>
    function reportHeight() {
      var h = document.documentElement.scrollHeight || document.body.scrollHeight;
      window.parent.postMessage({ type: 'preview-height', height: h }, '*');
    }
    window.addEventListener('load', reportHeight);
    if (typeof ResizeObserver !== 'undefined') {
      new ResizeObserver(reportHeight).observe(document.body);
    }
    setTimeout(reportHeight, 50);
  </script>
</body>
</html>`;
}
