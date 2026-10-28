# design-agent-mcp

MCP server and local canvas for the design-agent UI workflow.

## Requirements

- Node.js 22 or newer.
- Optional: Chromium browser for URL inspiration capture.

## Quick Start

1. Initialize client configuration and install the skill:

```bash
npx design-agent-mcp init --client <client>
```

Supported clients: `claude`, `cursor`, `vscode`, `codex`, `gemini`. Multiple clients can be specified as comma-separated values or repeated flags.

2. Restart the client.

### Direct Server Execution

```bash
npx -y design-agent-mcp
```

Starts the stdio MCP server and serves the local canvas at `http://localhost:4777`. Design files are stored in `design/` under the project root.

### Init Options

- `--client <name>`: Target client (`claude`, `cursor`, `vscode`, `codex`, `gemini`).
- `--dir <path>`: Project folder (defaults to current working directory).
- `--skill-dir <path>`: Custom destination directory for the skill.
- `--dry-run`: Preview file modifications without writing to disk.

## Client Configuration

`init` copies the skill and merges the server into project configuration files, preserving existing servers.

### Claude

Skill destination: `.claude/skills/design-agent`  
Config file: `.mcp.json`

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

### Cursor

Skill destination: `.agents/skills/design-agent`  
Config file: `.cursor/mcp.json`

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

### VS Code

Skill destination: `.agents/skills/design-agent`  
Config file: `.vscode/mcp.json`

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

### Gemini

Skill destination: `.agents/skills/design-agent`  
Config file: `.gemini/settings.json`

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

### Codex

Skill destination: `.agents/skills/design-agent`  
Snippet for `~/.codex/config.toml` (Codex configuration is global; `init` prints this snippet rather than writing it):

```toml
[mcp_servers.design-agent]
command = "npx"
args = ["-y", "design-agent-mcp"]
```

## Environment Variables

| Variable | Default | Description |
| --- | --- | --- |
| `DESIGN_AGENT_PORT` | `4777` | Port for the local canvas HTTP server. |
| `DESIGN_AGENT_ROOT` | Current working directory | Project directory where `design/` files are stored. |
| `DESIGN_AGENT_CHROME_PATH` | (auto-detected) | Executable path for a custom Chromium browser. |

## URL Capture Browser

Optional URL capture of inspiration sites requires a Chromium browser. Installed Chrome or Edge is used automatically. Otherwise, set `DESIGN_AGENT_CHROME_PATH` or install Playwright's Chromium:

```bash
npx playwright-core install chromium
```

## License

MIT
