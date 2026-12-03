# design-agent

An MCP server, agent skill and local review canvas that make a coding agent design before it codes. The agent writes a brief, guardrails, fonts, icons, tokens, a component kit and screens; you review each step on a canvas in your browser, pin comments, and approve. App UI is written only after the kit passes validation and you approve it.

Works with Claude Code, Cursor, VS Code (Copilot), Gemini CLI and Codex.

![The canvas with a screen under review: a comment thread with the agent's reply and the Approve and Request changes bar](https://raw.githubusercontent.com/tigokraft/web-builder/main/docs/images/canvas-review.png)

- [How it works](#how-it-works)
- [Requirements](#requirements)
- [Install](#install)
- [Using it](#using-it)
- [The workflow](#the-workflow)
- [Reviewing on the canvas](#reviewing-on-the-canvas)
- [Rules the agent follows](#rules-the-agent-follows)
- [Files it writes](#files-it-writes)
- [Configuration](#configuration)
- [Troubleshooting](#troubleshooting)
- [Developing this repo](#developing-this-repo)

## How it works

| Part | What it does |
| --- | --- |
| Skill (`design-agent`) | Tells the agent the stages, the order, and the rules. Installed into your project by `init`. |
| MCP server (`design-agent-mcp`) | Gives the agent tools to store design data, validate it, render it in a headless browser, and wait for your review. |
| Canvas (`http://localhost:4777`) | Shows the inspiration board, guardrails, font specimens, icons, tokens, components and screens. You comment and approve here. |
| Validator | Checks contrast, token use, radii, states, layout density, copy and section layout. The agent must fix every error before a gate opens. |

The server starts the canvas automatically. Design data lives in `design/` in your project.

## Requirements

- Node.js 22 or newer.
- One of the supported agent clients.
- Chrome, Edge or Chromium, for `render_check` and URL inspiration capture. An installed Chrome or Edge is found automatically; otherwise see [Browser](#browser).

## Install

Run this in the folder where you start your agent:

```bash
npx design-agent-mcp@latest init --client claude
```

Replace `claude` with your client: `claude`, `cursor`, `vscode`, `gemini` or `codex`. Pass several as `--client claude,cursor`.

Then restart the client (or start a new session) in that folder. Check it worked by asking the agent to list its design-agent tools; `project_set` and `canvas_open` should be there.

### What `init` writes

| Client | Skill folder | MCP config |
| --- | --- | --- |
| `claude` | `.claude/skills/design-agent` | `.mcp.json` |
| `cursor` | `.agents/skills/design-agent` | `.cursor/mcp.json` |
| `vscode` | `.agents/skills/design-agent` | `.vscode/mcp.json` |
| `gemini` | `.agents/skills/design-agent` | `.gemini/settings.json` |
| `codex` | `.agents/skills/design-agent` | prints a snippet for `~/.codex/config.toml` |

Existing servers in the config file are kept. Options:

| Option | Meaning |
| --- | --- |
| `--client NAME` | Client(s) to set up. Repeatable or comma-separated. |
| `--dir PATH` | Project folder. Defaults to the current folder. |
| `--skill-dir PATH` | Put the skill somewhere else. |
| `--dry-run` | Print what would change without writing. |

### Manual setup

If you prefer to edit config yourself, register the server as a stdio command. Most clients:

```json
{
  "mcpServers": {
    "design-agent": {
      "command": "npx",
      "args": ["-y", "design-agent-mcp"]
    }
  }
}
```

VS Code (`.vscode/mcp.json`):

```json
{
  "servers": {
    "design-agent": {
      "type": "stdio",
      "command": "npx",
      "args": ["-y", "design-agent-mcp"]
    }
  }
}
```

Codex (`~/.codex/config.toml`):

```toml
[mcp_servers.design-agent]
command = "npx"
args = ["-y", "design-agent-mcp"]
```

Copy the skill from [`skill/`](https://github.com/tigokraft/web-builder/tree/main/skill) into your client's skill folder.

### Updating

`npx -y design-agent-mcp` fetches the latest version when the client starts the server. To refresh the skill files in a project, run `init` again.

## Using it

Ask for what you want built, the way you normally would:

> Build a landing page for my bakery.

> Design the admin dashboard for our invoicing app, web and iOS.

The skill takes over for any UI request. The agent will:

1. Ask about the product, the audience, the platforms and the facts it may state.
2. Open the canvas and ask for references.
3. Stop at each gate and wait for you on the canvas.

Your part:

- **Answer the brief questions concretely.** Names, opening hours, prices, the trade. The copy checks reject invented figures and names, so the agent can only state what you give it.
- **Give references.** Paste live site URLs in chat, or drop images and links on the canvas Inspiration board. Drag a box on an image to mark the part you mean and tag it ("this nav", "these cards"). Pinterest, Are.na and Dribbble pages cannot be read; send a screenshot or the original site instead.
- **Review at each gate.** Pin comments on what is wrong and press **Request changes**, or press **Approve**. The agent cannot approve a gate itself.

## The workflow

| Stage | What the agent does | Gate |
| --- | --- | --- |
| 1. Brief | Records name, platforms (`web`, `ios`, `android`, `desktop`), business kind (`software`, `product`, `service`, `place`, `game`), audience and facts. | |
| 2. Inspiration | Captures reference sites (styles, measurements, screenshots, draft tokens) and lists 2–4 concrete traits per reference for you to keep or drop. | |
| 3. Guardrails | Sets hard limits: font families, radii, accent count, layout density, banned patterns. For marketing sites it also deals the landing parts (nav, footer, closing section, rhythm, button style). | `guardrails` |
| 4. Fonts | Ranks font pairs from a curated catalog against the brief's voice and languages, or uses fonts you upload. Shows a specimen board. | `fonts` |
| 5. Icons | Picks one icon library that covers the product's concepts, adds the icons it needs, draws a custom icon only when no library has one. Adds brand logos from a logo catalog. | `icon-license` when a license needs approval |
| 6. Tokens | Builds color, space, radius, type, size, shadow and motion tokens in light and dark modes. | `tokens` |
| 7. Kit | Builds 14 components in a fixed order (button through skeleton) with every state, renders them at desktop and 360px, critiques its own renders. | `kit` |
| 8. Screens | Composes screens only from kit components. Marketing screens follow a section plan for the business kind. | `screens` |
| 9. Build | Exports tokens (`css`, `tailwind`, `swift`, `compose`) and implements the app in your framework. | |

Gates open in this order: `guardrails`, `fonts`, `tokens`, `kit`, `screens`. The server refuses a stage whose earlier gate is not approved (for example, `tokens_set` before `fonts`).

What each board looks like on the canvas:

| Guardrails and landing deal | Fonts specimen |
| --- | --- |
| ![Guardrails board](https://raw.githubusercontent.com/tigokraft/web-builder/main/docs/images/canvas-guardrails.png) | ![Fonts board with pairing score and specimen](https://raw.githubusercontent.com/tigokraft/web-builder/main/docs/images/canvas-fonts.png) |
| **Icons** | **Tokens with contrast ratios** |
| ![Icons board](https://raw.githubusercontent.com/tigokraft/web-builder/main/docs/images/canvas-icons.png) | ![Tokens board](https://raw.githubusercontent.com/tigokraft/web-builder/main/docs/images/canvas-tokens.png) |

Stage details for the agent are in [`skill/SKILL.md`](https://github.com/tigokraft/web-builder/blob/main/skill/SKILL.md) and [`skill/references/`](https://github.com/tigokraft/web-builder/tree/main/skill/references).

## Reviewing on the canvas

The canvas runs at `http://localhost:4777` while the agent session is open. The agent opens it with `canvas_open`.

![Kit board showing every state of each component, with a pinned comment and the review bar](https://raw.githubusercontent.com/tigokraft/web-builder/main/docs/images/canvas-kit.png)

- **Pin a comment** on any component, screen, font, icon or inspiration item. Each comment is a thread; the agent replies to every one.
- When the agent asks for a review, a bar shows the gate and your unsent comments. **Request changes** sends the comments (it needs at least one). **Approve** passes the gate and sends any unsent comments with it. The agent's `await_review` call waits until you press one.
- After a change request, the agent reads your comments, fixes them, replies, and asks again. It cannot request a review while any of your comments is unanswered.
- The issue list shows `validate` and `render_check` results, so you can see what the agent still has to fix.

## Rules the agent follows

These are enforced by the server or by `validate`, not left to the agent's judgment:

- Design data changes only through the tools; files in `design/` are not edited by hand.
- No app UI before the kit passes `validate` and you approve the `kit` gate.
- Every color, radius, spacing, font size and shadow in code comes from a token.
- Fonts come only from the curated catalog or your uploads. No CDN font links.
- Icons come only from the chosen library, its style-matched secondary sets, or checked custom icons. Custom icons always sit next to visible text.
- Nested corners are concentric: inner radius = outer radius − padding.
- Every interactive component has default, hover, pressed, focus and disabled states, plus loading, empty and error where they apply, in light and dark. Each state must render differently from default.
- Text must not overlap, clip or overflow horizontally at desktop or mobile widths.
- Marketing copy states only facts from the brief; generic filler phrasing is flagged.
- Approved guardrails are not changed without reopening the `guardrails` gate.

## Files it writes

All under `design/` in your project. Commit them; they are the design source of truth.

| Path | Contents |
| --- | --- |
| `project.json` | Name, platforms, brief. |
| `guardrails.json` | Limits and banned patterns. |
| `landing.json` | Dealt landing parts and vetoes. |
| `inspiration/` | Captured references, screenshots, marked regions. |
| `fonts.json`, `fonts/` | Approved families and font files (`custom/`, `uploads/`). |
| `icons.json`, `icons/` | Library choice, one SVG per icon, `sprite.svg`, `LICENSE.txt`, `credits.json`. |
| `logos.json`, `logos/` | Brand logos and `credits.json`. |
| `tokens.json` | Tokens in W3C DTCG format. |
| `components.json` | The kit. |
| `screens/` | Screens. |
| `comments.json` | Review threads. |

When you ship, include `design/icons/LICENSE.txt` and the entries from `design/icons/credits.json` and `design/logos/credits.json` in your product's credits.

Caches for icon sets, logos and the landing-deal history go to `$XDG_CACHE_HOME/design-agent` or `~/.cache/design-agent`.

## Configuration

Set these in the `env` block of the server's MCP config:

| Variable | Default | Meaning |
| --- | --- | --- |
| `DESIGN_AGENT_PORT` | `4777` | Canvas port. |
| `DESIGN_AGENT_ROOT` | current folder | Project folder that holds `design/`. |
| `DESIGN_AGENT_CHROME_PATH` | auto-detected | Path to a Chromium-based browser. |

Example:

```json
{
  "mcpServers": {
    "design-agent": {
      "command": "npx",
      "args": ["-y", "design-agent-mcp"],
      "env": { "DESIGN_AGENT_PORT": "4800" }
    }
  }
}
```

### Browser

Rendering and URL capture use Chrome or Edge if installed. Otherwise point `DESIGN_AGENT_CHROME_PATH` at a browser, or install Playwright's Chromium:

```bash
npx playwright-core install chromium
```

## Troubleshooting

| Symptom | Fix |
| --- | --- |
| Agent says the design-agent tools are not loaded | Run `init` in the folder the session starts in, then start a new session there. |
| Canvas does not open | Another process holds port 4777. Set `DESIGN_AGENT_PORT`. |
| `inspiration_add` or `render_check` fails with a missing browser | Install Chromium as shown under [Browser](#browser), or set `DESIGN_AGENT_CHROME_PATH`. |
| `await_review` keeps returning pending | Expected. It waits until you press **Approve** or **Request changes** on the canvas. |
| `await_review` refuses to open a gate | You have unanswered comments; the agent must reply to them first. |
| Design files land in the wrong folder | Start the client in your project folder, or set `DESIGN_AGENT_ROOT`. |

CLI reference:

```bash
npx design-agent-mcp --help
```

## Developing this repo

pnpm monorepo:

| Path | Contents |
| --- | --- |
| [`skill/`](https://github.com/tigokraft/web-builder/tree/main/skill) | The agent skill and its references. |
| [`packages/rules`](https://github.com/tigokraft/web-builder/tree/main/packages/rules) | Schemas and the deterministic validator. |
| [`packages/mcp`](https://github.com/tigokraft/web-builder/tree/main/packages/mcp) | MCP server, CLI, `init`, rendering, capture. Published as `design-agent-mcp`. |
| [`packages/canvas`](https://github.com/tigokraft/web-builder/tree/main/packages/canvas) | Svelte review canvas, bundled into the server. |

```bash
pnpm install
pnpm build
pnpm test
pnpm typecheck
```

Run your local build in a project by pointing the MCP config at it:

```json
{
  "mcpServers": {
    "design-agent": {
      "command": "node",
      "args": ["/path/to/web-builder/packages/mcp/bundle/cli.js"]
    }
  }
}
```

Build the npm tarball with `pnpm --filter design-agent-mcp pack`. Conventions for commits and code are in [`AGENTS.md`](https://github.com/tigokraft/web-builder/blob/main/AGENTS.md).

## License

MIT
