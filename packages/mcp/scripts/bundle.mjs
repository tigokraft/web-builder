import { existsSync } from "node:fs";
import { chmod, cp, mkdir, rm } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import * as esbuild from "esbuild";

const scriptsDir = fileURLToPath(new URL(".", import.meta.url));
const mcpDir = path.resolve(scriptsDir, "..");
const repoRoot = path.resolve(mcpDir, "../..");

const bundleDir = path.resolve(mcpDir, "bundle");
const cliEntry = path.resolve(mcpDir, "src/cli.ts");
const cliOutFile = path.resolve(bundleDir, "cli.js");

const canvasDistDir = path.resolve(repoRoot, "packages/canvas/dist");
const canvasIndexHtml = path.resolve(canvasDistDir, "index.html");
const skillSrcDir = path.resolve(repoRoot, "skill");

const canvasDestDir = path.resolve(bundleDir, "canvas");
const skillDestDir = path.resolve(bundleDir, "skill");

if (!existsSync(canvasIndexHtml)) {
  console.error(
    "Canvas build missing: packages/canvas/dist/index.html not found. Build @design-agent/canvas first."
  );
  process.exit(1);
}

await rm(bundleDir, { recursive: true, force: true });
await mkdir(bundleDir, { recursive: true });

await esbuild.build({
  entryPoints: [cliEntry],
  outfile: cliOutFile,
  bundle: true,
  format: "esm",
  platform: "node",
  target: "node22",
  external: [
    "@modelcontextprotocol/sdk",
    "@modelcontextprotocol/sdk/*",
    "zod",
    "playwright-core",
    "pngjs",
    "jpeg-js",
    "harfbuzzjs",
    "harfbuzzjs/*",
    "wawoff2",
    "wawoff2/*",
  ],
});

await cp(canvasDistDir, canvasDestDir, { recursive: true });
await cp(skillSrcDir, skillDestDir, { recursive: true });
await cp(path.resolve(repoRoot, "README.md"), path.resolve(mcpDir, "README.md"));
await chmod(cliOutFile, 0o755);
