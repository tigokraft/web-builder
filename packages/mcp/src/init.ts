import * as fs from "node:fs";
import * as fsPromises from "node:fs/promises";
import * as path from "node:path";
import { fileURLToPath } from "node:url";

export type ClientName = "claude" | "cursor" | "vscode" | "codex" | "gemini";

export const VALID_CLIENTS: readonly ClientName[] = [
  "claude",
  "cursor",
  "vscode",
  "codex",
  "gemini",
] as const;

export const SERVER_NAME = "design-agent";
export const SERVER_COMMAND = "npx";
export const SERVER_ARGS = ["-y", "design-agent-mcp"];

export interface InitOptions {
  clients: ClientName[];
  dir: string;
  skillDir?: string;
  dryRun: boolean;
  skillSourceDir?: string;
}

export type ParseInitResult =
  | { ok: true; options: InitOptions; error?: never }
  | { ok: false; error: string; options?: never };

export type CopySkillAction = {
  type: "copy-skill";
  sourceDir: string;
  targetDir: string;
  description: string;
};

export type WriteFileAction = {
  type: "write-file";
  path: string;
  content: string;
  description: string;
};

export type PrintSnippetAction = {
  type: "print-snippet";
  target: string;
  snippet: string;
  description: string;
};

export type WarnAction = {
  type: "warn";
  path: string;
  message: string;
  snippet?: string;
  description: string;
};

export type InitAction =
  | CopySkillAction
  | WriteFileAction
  | PrintSnippetAction
  | WarnAction;

export type FsReaderFn = (filePath: string) => string | null;

export interface FsReaderObj {
  readFile(filePath: string): string | null;
}

export type FsReader = FsReaderFn | FsReaderObj;

export function getInitUsage(): string {
  return [
    "Usage: design-agent-mcp init --client NAME [--dir PROJECT] [--skill-dir PATH] [--dry-run]",
    "",
    "Clients: claude, cursor, vscode, codex, gemini",
    "  (repeatable or comma-separated, e.g. --client claude,cursor)",
  ].join("\n");
}

function isValidClient(value: string): value is ClientName {
  return (VALID_CLIENTS as readonly string[]).includes(value);
}

function parseClientList(
  input: string
): { ok: true; clients: ClientName[] } | { ok: false; error: string } {
  const parts = input
    .split(",")
    .map((p) => p.trim())
    .filter((p) => p.length > 0);

  if (parts.length === 0) {
    return {
      ok: false,
      error: `Option --client requires at least one client name.\n\n${getInitUsage()}`,
    };
  }

  const clients: ClientName[] = [];
  for (const part of parts) {
    if (!isValidClient(part)) {
      return {
        ok: false,
        error: `Unknown client: "${part}". Supported clients: ${VALID_CLIENTS.join(", ")}\n\n${getInitUsage()}`,
      };
    }
    clients.push(part);
  }

  return { ok: true, clients };
}

export function parseInitArgs(argv: string[]): ParseInitResult {
  let args = argv;
  if (args[0] === "init") {
    args = args.slice(1);
  }

  const clients: ClientName[] = [];
  let dir = process.cwd();
  let skillDir: string | undefined;
  let dryRun = false;

  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (!arg) continue;

    if (arg === "--help" || arg === "-h") {
      return {
        ok: false,
        error: getInitUsage(),
      };
    }

    if (arg === "--client") {
      i++;
      const val = args[i];
      if (!val || val.startsWith("-")) {
        return {
          ok: false,
          error: `Option --client requires an argument.\n\n${getInitUsage()}`,
        };
      }
      const parsedClients = parseClientList(val);
      if (!parsedClients.ok) {
        return parsedClients;
      }
      clients.push(...parsedClients.clients);
    } else if (arg.startsWith("--client=")) {
      const val = arg.slice("--client=".length);
      if (!val) {
        return {
          ok: false,
          error: `Option --client requires an argument.\n\n${getInitUsage()}`,
        };
      }
      const parsedClients = parseClientList(val);
      if (!parsedClients.ok) {
        return parsedClients;
      }
      clients.push(...parsedClients.clients);
    } else if (arg === "--dir") {
      i++;
      const val = args[i];
      if (!val || val.startsWith("-")) {
        return {
          ok: false,
          error: `Option --dir requires an argument.\n\n${getInitUsage()}`,
        };
      }
      dir = path.resolve(val);
    } else if (arg.startsWith("--dir=")) {
      const val = arg.slice("--dir=".length);
      if (!val) {
        return {
          ok: false,
          error: `Option --dir requires an argument.\n\n${getInitUsage()}`,
        };
      }
      dir = path.resolve(val);
    } else if (arg === "--skill-dir") {
      i++;
      const val = args[i];
      if (!val || val.startsWith("-")) {
        return {
          ok: false,
          error: `Option --skill-dir requires an argument.\n\n${getInitUsage()}`,
        };
      }
      skillDir = val;
    } else if (arg.startsWith("--skill-dir=")) {
      const val = arg.slice("--skill-dir=".length);
      if (!val) {
        return {
          ok: false,
          error: `Option --skill-dir requires an argument.\n\n${getInitUsage()}`,
        };
      }
      skillDir = val;
    } else if (arg === "--dry-run") {
      dryRun = true;
    } else {
      return {
        ok: false,
        error: `Unknown option: ${arg}\n\n${getInitUsage()}`,
      };
    }
  }

  if (clients.length === 0) {
    return {
      ok: false,
      error: getInitUsage(),
    };
  }

  const uniqueClients = Array.from(new Set(clients));

  return {
    ok: true,
    options: {
      clients: uniqueClients,
      dir,
      skillDir,
      dryRun,
    },
  };
}

export function resolveSkillSource(
  existsFn: (filePath: string) => boolean = fs.existsSync
): string {
  const localSkill = fileURLToPath(new URL("./skill", import.meta.url));
  if (existsFn(localSkill)) {
    return localSkill;
  }
  const workspaceSkill = fileURLToPath(
    new URL("../../../skill", import.meta.url)
  );
  if (existsFn(workspaceSkill)) {
    return workspaceSkill;
  }
  return localSkill;
}

function readFileFromReader(
  reader: FsReader | undefined,
  filePath: string
): string | null {
  if (!reader) {
    try {
      return fs.readFileSync(filePath, "utf-8");
    } catch {
      return null;
    }
  }
  if (typeof reader === "function") {
    return reader(filePath);
  }
  return reader.readFile(filePath);
}

export function planInit(
  options: InitOptions,
  fsReader?: FsReader
): InitAction[] {
  const actions: InitAction[] = [];
  const skillSourceDir = options.skillSourceDir ?? resolveSkillSource();

  // Deduplicate skill targets
  const skillTargets = new Set<string>();
  for (const client of options.clients) {
    if (options.skillDir) {
      skillTargets.add(path.resolve(options.dir, options.skillDir));
    } else if (client === "claude") {
      skillTargets.add(
        path.resolve(options.dir, ".claude/skills/design-agent")
      );
    } else {
      skillTargets.add(
        path.resolve(options.dir, ".agents/skills/design-agent")
      );
    }
  }

  for (const targetDir of skillTargets) {
    const rel = path.relative(options.dir, targetDir);
    const displayPath = rel.startsWith("..") ? targetDir : rel;
    actions.push({
      type: "copy-skill",
      sourceDir: skillSourceDir,
      targetDir,
      description: `Copy skill to ${displayPath}`,
    });
  }

  // Client configurations
  for (const client of options.clients) {
    if (client === "codex") {
      actions.push({
        type: "print-snippet",
        target: "~/.codex/config.toml",
        snippet: [
          "[mcp_servers.design-agent]",
          `command = "${SERVER_COMMAND}"`,
          `args = [${SERVER_ARGS.map((a) => `"${a}"`).join(", ")}]`,
          "",
        ].join("\n"),
        description: "Print snippet for ~/.codex/config.toml",
      });
      continue;
    }

    let filePath: string;
    let isVscode = false;

    if (client === "claude") {
      filePath = path.resolve(options.dir, ".mcp.json");
    } else if (client === "cursor") {
      filePath = path.resolve(options.dir, ".cursor/mcp.json");
    } else if (client === "gemini") {
      filePath = path.resolve(options.dir, ".gemini/settings.json");
    } else {
      filePath = path.resolve(options.dir, ".vscode/mcp.json");
      isVscode = true;
    }

    const rel = path.relative(options.dir, filePath);
    const displayPath = rel.startsWith("..") ? filePath : rel;
    const existingContent = readFileFromReader(fsReader, filePath);

    let parsed: unknown = {};
    if (existingContent !== null) {
      try {
        parsed = JSON.parse(existingContent);
      } catch {
        const snippetObj = isVscode
          ? {
              servers: {
                [SERVER_NAME]: {
                  type: "stdio",
                  command: SERVER_COMMAND,
                  args: SERVER_ARGS,
                },
              },
            }
          : {
              mcpServers: {
                [SERVER_NAME]: {
                  command: SERVER_COMMAND,
                  args: SERVER_ARGS,
                },
              },
            };

        actions.push({
          type: "warn",
          path: filePath,
          message: `${displayPath} is not valid JSON`,
          snippet: JSON.stringify(snippetObj, null, 2) + "\n",
          description: `Warning: ${displayPath} is not valid JSON; skipping write`,
        });
        continue;
      }
    }

    const root =
      typeof parsed === "object" && parsed !== null && !Array.isArray(parsed)
        ? { ...(parsed as Record<string, unknown>) }
        : {};

    if (isVscode) {
      const existingServers =
        typeof root["servers"] === "object" &&
        root["servers"] !== null &&
        !Array.isArray(root["servers"])
          ? (root["servers"] as Record<string, unknown>)
          : {};

      root["servers"] = {
        ...existingServers,
        [SERVER_NAME]: {
          type: "stdio",
          command: SERVER_COMMAND,
          args: SERVER_ARGS,
        },
      };
    } else {
      const existingServers =
        typeof root["mcpServers"] === "object" &&
        root["mcpServers"] !== null &&
        !Array.isArray(root["mcpServers"])
          ? (root["mcpServers"] as Record<string, unknown>)
          : {};

      root["mcpServers"] = {
        ...existingServers,
        [SERVER_NAME]: {
          command: SERVER_COMMAND,
          args: SERVER_ARGS,
        },
      };
    }

    const content = JSON.stringify(root, null, 2) + "\n";
    actions.push({
      type: "write-file",
      path: filePath,
      content,
      description: `Write ${displayPath}`,
    });
  }

  return actions;
}

export async function applyInit(
  actions: InitAction[],
  dryRun = false,
  log: (msg: string) => void = console.log
): Promise<void> {
  if (dryRun) {
    for (const action of actions) {
      log(action.description);
    }
    return;
  }

  for (const action of actions) {
    switch (action.type) {
      case "copy-skill": {
        await fsPromises.mkdir(action.targetDir, { recursive: true });
        await fsPromises.cp(action.sourceDir, action.targetDir, {
          recursive: true,
          force: true,
        });
        log(action.description);
        break;
      }
      case "write-file": {
        await fsPromises.mkdir(path.dirname(action.path), { recursive: true });
        await fsPromises.writeFile(action.path, action.content, "utf-8");
        log(action.description);
        break;
      }
      case "print-snippet": {
        log(action.description);
        log(action.snippet.trimEnd());
        break;
      }
      case "warn": {
        log(action.description);
        if (action.snippet) {
          log(action.snippet.trimEnd());
        }
        break;
      }
    }
  }
}

export async function runInit(argv: string[]): Promise<number> {
  const parsed = parseInitArgs(argv);
  if (!parsed.ok) {
    process.stderr.write(`${parsed.error}\n`);
    return 1;
  }

  const actions = planInit(parsed.options);
  await applyInit(actions, parsed.options.dryRun);
  return 0;
}
