#!/usr/bin/env node
import * as fs from "node:fs";
import { fileURLToPath } from "node:url";
import { runInit } from "./init.js";

function getPackageVersion(): string {
  const candidates = [
    new URL("./package.json", import.meta.url),
    new URL("../package.json", import.meta.url),
    new URL("../../package.json", import.meta.url),
  ];

  for (const url of candidates) {
    try {
      const filePath = fileURLToPath(url);
      if (fs.existsSync(filePath)) {
        const raw = fs.readFileSync(filePath, "utf-8");
        const parsed = JSON.parse(raw) as { version?: unknown };
        if (typeof parsed.version === "string") {
          return parsed.version;
        }
      }
    } catch {
      // Ignore error and try next candidate
    }
  }

  return "0.0.0";
}

function printUsage(): void {
  const usage = [
    "Usage: design-agent-mcp [command] [options]",
    "",
    "Commands:",
    "  (default)                        Start stdio MCP server",
    "  init --client NAME [options]     Set up project for an agent client",
    "",
    "Init options:",
    "  --client NAME                    Client name (repeatable or comma-separated):",
    "                                   claude, cursor, vscode, codex, gemini",
    "  --dir PROJECT                    Target project directory (default: cwd)",
    "  --skill-dir PATH                 Override skill destination directory",
    "  --dry-run                        Print planned actions without writing",
    "",
    "Options:",
    "  -h, --help                       Show usage",
    "  --version                        Show version",
  ].join("\n");
  console.log(usage);
}

const arg = process.argv[2];

if (arg === "init") {
  const code = await runInit(process.argv.slice(3));
  process.exit(code);
} else if (arg === "--help" || arg === "-h") {
  printUsage();
  process.exit(0);
} else if (arg === "--version") {
  console.log(getPackageVersion());
  process.exit(0);
} else {
  await import("./index.js");
}
