# design-agent

Provider-agnostic agent skill, MCP server, and Svelte canvas that makes coding agents build a validated UI kit before building apps.

## Install

Initialize client configuration and skill:

```bash
npx design-agent-mcp init --client <client>
```

Run MCP server and local canvas directly:

```bash
npx -y design-agent-mcp
```

See [packages/mcp/README.md](packages/mcp/README.md) for configuration options and client setup.

## Layout

- `skill/`: Agent skill definition and prompt workflow rules.
- `packages/rules`: Deterministic design validator and platform rules.
- `packages/mcp`: MCP server exposing design tools to coding agents.
- `packages/canvas`: Local Svelte canvas for component and screen inspection.
- `packages/lint`: Planned linter and style validation tooling.

## Workflow Stages

1. `brief`: Gather project requirements and target platform choices.
2. `inspiration`: Extract visual references, design tokens, and layouts.
3. `tokens`: Define design tokens (Review gate).
4. `kit`: Construct the UI component kit (Review gate).
5. `screens`: Assemble application screens (Review gate).
6. `build`: Generate application code using the validated kit.

Review gates require explicit user approval after tokens, kit, and screens.

## Dev Commands

- `pnpm install`
- `pnpm test`
- `pnpm build`
- `pnpm --filter design-agent-mcp pack` builds the tarball.
