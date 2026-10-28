import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { applyInit, parseInitArgs, planInit, runInit } from "./init.js";

let tmp: string;
let skillSrc: string;
let project: string;

beforeEach(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), "init-test-"));
  skillSrc = path.join(tmp, "skill-src");
  project = path.join(tmp, "project");
  fs.mkdirSync(path.join(skillSrc, "references"), { recursive: true });
  fs.writeFileSync(path.join(skillSrc, "SKILL.md"), "# skill\n");
  fs.writeFileSync(path.join(skillSrc, "references", "a.md"), "a\n");
  fs.mkdirSync(project);
});

afterEach(() => {
  fs.rmSync(tmp, { recursive: true, force: true });
});

function parseOk(argv: string[]) {
  const r = parseInitArgs(argv);
  if (!r.ok) throw new Error(r.error);
  return r.options;
}

async function run(argv: string[], dryRun = false): Promise<string[]> {
  const opts = parseOk([...argv, "--dir", project]);
  const logs: string[] = [];
  await applyInit(
    planInit({ ...opts, skillSourceDir: skillSrc }),
    dryRun,
    (m) => logs.push(m)
  );
  return logs;
}

function readJson(rel: string): any {
  return JSON.parse(fs.readFileSync(path.join(project, rel), "utf-8"));
}

describe("parseInitArgs", () => {
  it("accepts comma-separated and repeated --client", () => {
    expect(parseOk(["--client", "claude,cursor"]).clients).toEqual([
      "claude",
      "cursor",
    ]);
    expect(
      parseOk(["--client", "claude", "--client", "vscode,claude"]).clients
    ).toEqual(["claude", "vscode"]);
  });

  it("rejects unknown clients", () => {
    const r = parseInitArgs(["--client", "emacs"]);
    expect(r.ok).toBe(false);
    expect(r.error).toContain("Unknown client");
  });

  it("fails when --client is missing and runInit exits 1", async () => {
    expect(parseInitArgs([]).ok).toBe(false);
    const spy = vi.spyOn(process.stderr, "write").mockImplementation(() => true);
    try {
      expect(await runInit([])).toBe(1);
    } finally {
      spy.mockRestore();
    }
  });
});

describe("init", () => {
  it("merges into an existing .mcp.json keeping other servers", async () => {
    fs.writeFileSync(
      path.join(project, ".mcp.json"),
      JSON.stringify({ mcpServers: { other: { command: "x" } }, extra: 1 })
    );
    await run(["--client", "claude"]);
    const json = readJson(".mcp.json");
    expect(json.mcpServers.other).toEqual({ command: "x" });
    expect(json.extra).toBe(1);
    expect(json.mcpServers["design-agent"]).toEqual({
      command: "npx",
      args: ["-y", "design-agent-mcp"],
    });
  });

  it("writes vscode servers.design-agent with type stdio", async () => {
    await run(["--client", "vscode"]);
    const json = readJson(".vscode/mcp.json");
    expect(json.servers["design-agent"].type).toBe("stdio");
    expect(json.mcpServers).toBeUndefined();
  });

  it("prints a TOML snippet for codex and writes nothing", async () => {
    const logs = await run(["--client", "codex"]);
    expect(logs.join("\n")).toContain("[mcp_servers.design-agent]");
    expect(fs.readdirSync(project)).toContain(".agents");
    expect(fs.existsSync(path.join(project, ".codex"))).toBe(false);
    expect(fs.existsSync(path.join(project, ".mcp.json"))).toBe(false);
  });

  it("warns and does not write on invalid existing JSON", async () => {
    const file = path.join(project, ".cursor", "mcp.json");
    fs.mkdirSync(path.dirname(file));
    fs.writeFileSync(file, "{ nope");
    const logs = await run(["--client", "cursor"]);
    expect(logs.join("\n")).toContain("not valid JSON");
    expect(fs.readFileSync(file, "utf-8")).toBe("{ nope");
  });

  it("copies the skill once when cursor and vscode share a target", () => {
    const opts = parseOk(["--client", "cursor,vscode", "--dir", project]);
    const actions = planInit({ ...opts, skillSourceDir: skillSrc });
    expect(actions.filter((a) => a.type === "copy-skill")).toHaveLength(1);
  });

  it("puts the skill in the expected dirs", async () => {
    await run(["--client", "claude,cursor"]);
    expect(
      fs.existsSync(path.join(project, ".claude/skills/design-agent/SKILL.md"))
    ).toBe(true);
    expect(
      fs.existsSync(
        path.join(project, ".agents/skills/design-agent/references/a.md")
      )
    ).toBe(true);
  });

  it("writes nothing with --dry-run", async () => {
    const logs = await run(["--client", "claude,vscode,codex", "--dry-run"], true);
    expect(logs.length).toBeGreaterThan(0);
    expect(fs.readdirSync(project)).toEqual([]);
  });
});
