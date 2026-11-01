import * as crypto from "node:crypto";
import * as fsPromises from "node:fs/promises";
import * as path from "node:path";
import type {
  Issue,
  LayoutMetrics,
  MeasuredLayout,
} from "@design-agent/rules";
import {
  buildComponentDoc,
  buildScreenDoc,
  computeLayoutMetrics,
  evaluateLayout,
  validateGuardrails,
} from "@design-agent/rules";
import { launchBrowser } from "../capture/browser.js";
import { tokensToCss } from "../css.js";
import type { DesignStore } from "../storage.js";
import { type RenderTargetKind, versionHash } from "./hash.js";
import { measureDocument } from "./measure.js";

export type ViewportName = "desktop" | "mobile";
export type ThemeChoice = "light" | "dark" | "both";

export interface RenderTargetInput {
  target: {
    kind: RenderTargetKind;
    id?: string;
  };
  viewports?: ViewportName[];
  theme?: ThemeChoice;
}

export interface RenderIndexEntry {
  kind: RenderTargetKind;
  id: string;
  hash: string;
  viewport: ViewportName | null;
  theme: "light" | "dark" | null;
  file: string | null;
  metrics: LayoutMetrics | null;
  issues: Issue[];
  createdAt: string;
}

export interface RenderIndex {
  entries: RenderIndexEntry[];
}

export interface RenderTargetResult {
  hash: string;
  entries: RenderIndexEntry[];
  issues: Issue[];
  buffers: Buffer[];
  pngBuffers: Buffer[];
}

function isNodeError(err: unknown): err is NodeJS.ErrnoException {
  return err instanceof Error && "code" in err;
}

class DirMutex {
  private waitChain: Promise<void> = Promise.resolve();

  async lock(): Promise<() => void> {
    let release!: () => void;
    const ticket = new Promise<void>((resolve) => {
      release = resolve;
    });
    const previous = this.waitChain;
    this.waitChain = previous.then(
      () => ticket,
      () => ticket
    );
    await previous;
    return release;
  }
}

const dirMutexMap = new Map<string, DirMutex>();

function getDirMutex(designDir: string): DirMutex {
  const key = path.resolve(designDir);
  let mutex = dirMutexMap.get(key);
  if (!mutex) {
    mutex = new DirMutex();
    dirMutexMap.set(key, mutex);
  }
  return mutex;
}

export async function readRenderIndex(store: DesignStore): Promise<RenderIndex> {
  const filePath = path.join(store.designDir, "renders", "index.json");
  try {
    const content = await fsPromises.readFile(filePath, "utf-8");
    return JSON.parse(content) as RenderIndex;
  } catch (err: unknown) {
    if (isNodeError(err) && err.code === "ENOENT") {
      return { entries: [] };
    }
    throw err;
  }
}

function deduplicateIssues(issues: Issue[]): Issue[] {
  const seen = new Set<string>();
  const result: Issue[] = [];
  for (const issue of issues) {
    const key = `${issue.rule}:${issue.path}:${issue.severity}:${issue.message}`;
    if (!seen.has(key)) {
      seen.add(key);
      result.push(issue);
    }
  }
  return result;
}

function getDesktopScreenSize(platform: string): { width: number; height: number } {
  switch (platform) {
    case "desktop":
      return { width: 1280, height: 800 };
    case "ios":
      return { width: 393, height: 852 };
    case "android":
      return { width: 412, height: 915 };
    case "web":
    default:
      return { width: 1440, height: 900 };
  }
}

export async function renderTarget(
  store: DesignStore,
  input: RenderTargetInput
): Promise<RenderTargetResult> {
  const project = await store.readProject();
  const tokens = await store.readTokens();
  const componentsFile = await store.readComponents();
  const screens = await store.readScreens();
  const guardrails = await store.readGuardrails();

  const firstPlatform = project?.platforms[0] ?? "web";
  const defaultProfile =
    firstPlatform === "ios" || firstPlatform === "android"
      ? "mobile"
      : "dashboard";
  const cssVars = tokens ? tokensToCss(tokens) : "";

  const targetHash = versionHash(
    input.target.kind,
    input.target.id,
    tokens,
    componentsFile,
    screens
  );

  const defaultViewports: ViewportName[] =
    input.target.kind === "screen" ? ["desktop", "mobile"] : ["desktop"];
  const viewports: ViewportName[] =
    input.viewports && input.viewports.length > 0
      ? input.viewports
      : defaultViewports;

  const themes: Array<"light" | "dark"> =
    input.theme === "both"
      ? ["light", "dark"]
      : input.theme === "dark"
        ? ["dark"]
        : ["light"];

  interface RenderDoc {
    kind: RenderTargetKind;
    id: string;
    html: string;
    states?: string[];
    title?: string;
    isComponent: boolean;
  }

  const renderDocs: RenderDoc[] = [];

  if (input.target.kind === "component") {
    if (!input.target.id) {
      throw new Error('Target id is required for kind "component"');
    }
    const comp = componentsFile.components.find((c) => c.id === input.target.id);
    if (!comp) {
      throw new Error(`Component "${input.target.id}" not found`);
    }
    renderDocs.push({
      kind: "component",
      id: comp.id,
      html: comp.html,
      states: comp.states,
      isComponent: true,
    });
  } else if (input.target.kind === "screen") {
    if (!input.target.id) {
      throw new Error('Target id is required for kind "screen"');
    }
    const screen = screens.find((s) => s.id === input.target.id);
    if (!screen) {
      throw new Error(`Screen "${input.target.id}" not found`);
    }
    renderDocs.push({
      kind: "screen",
      id: screen.id,
      html: screen.html,
      title: screen.name,
      isComponent: false,
    });
  } else if (input.target.kind === "kit") {
    for (const comp of componentsFile.components) {
      renderDocs.push({
        kind: "kit",
        id: comp.id,
        html: comp.html,
        states: comp.states,
        isComponent: true,
      });
    }
  } else {
    throw new Error(`Unknown render target kind: "${String(input.target.kind)}"`);
  }

  let targetGuardrailIssues: Issue[] = [];
  if (guardrails) {
    const validationRes = validateGuardrails(
      guardrails,
      tokens ?? {},
      componentsFile,
      screens
    );
    if (input.target.kind === "screen" && input.target.id) {
      const targetId = input.target.id;
      targetGuardrailIssues = validationRes.issues.filter(
        (i) =>
          i.path === `screens.${targetId}` ||
          i.path.startsWith(`screens.${targetId}.`)
      );
    } else if (input.target.kind === "component" && input.target.id) {
      const targetId = input.target.id;
      targetGuardrailIssues = validationRes.issues.filter(
        (i) =>
          i.path === `components.${targetId}` ||
          i.path.startsWith(`components.${targetId}.`)
      );
    } else if (input.target.kind === "kit") {
      targetGuardrailIssues = validationRes.issues.filter(
        (i) => !i.path.startsWith("screens.")
      );
    }
  }

  const rendersDir = path.join(store.designDir, "renders");
  await fsPromises.mkdir(rendersDir, { recursive: true });

  const { browser, close } = await launchBrowser();

  const newEntries: RenderIndexEntry[] = [];
  const pngBuffers: Buffer[] = [];
  const allIssues: Issue[] = [...targetGuardrailIssues];

  const componentSize = { width: 480, height: 800 };
  const mobileScreenSize = { width: 390, height: 844 };

  try {
    for (const doc of renderDocs) {
      for (const viewport of viewports) {
        const size = doc.isComponent
          ? componentSize
          : viewport === "mobile"
            ? mobileScreenSize
            : getDesktopScreenSize(firstPlatform);

        for (const theme of themes) {
          const docHtml = doc.isComponent
            ? buildComponentDoc({
                html: doc.html,
                states: doc.states,
                cssVars,
                theme,
                measureHook: true,
              })
            : buildScreenDoc({
                html: doc.html,
                title: doc.title,
                cssVars,
                theme,
                measureHook: true,
              });

          const isMobile = viewport === "mobile";
          const context = await browser.newContext({
            viewport: { width: size.width, height: size.height },
            ...(isMobile
              ? {
                  isMobile: true,
                  hasTouch: true,
                  deviceScaleFactor: 2,
                }
              : {}),
          });

          let screenshotBuffer: Buffer;
          let layout: MeasuredLayout;

          try {
            const page = await context.newPage();
            await page.setContent(docHtml, { waitUntil: "load" });
            await page.evaluate(() => document.fonts?.ready);

            screenshotBuffer = (await page.screenshot({
              fullPage: true,
              type: "png",
            })) as Buffer;

            layout = await page.evaluate(measureDocument);
          } finally {
            await context.close();
          }

          const metrics = computeLayoutMetrics(layout);
          const evalPath = doc.isComponent
            ? `components.${doc.id}.${viewport}.${theme}`
            : `screens.${doc.id}.${viewport}.${theme}`;

          const layoutIssues = evaluateLayout(
            metrics,
            guardrails?.layout,
            evalPath,
            {
              targetKind: doc.isComponent ? "component" : "screen",
              defaultProfile,
            }
          );

          const docGuardrailIssues = targetGuardrailIssues.filter((i) => {
            if (doc.isComponent) {
              return (
                i.path === `components.${doc.id}` ||
                i.path.startsWith(`components.${doc.id}.`)
              );
            } else {
              return (
                i.path === `screens.${doc.id}` ||
                i.path.startsWith(`screens.${doc.id}.`)
              );
            }
          });

          const entryIssues = [...layoutIssues, ...docGuardrailIssues];
          allIssues.push(...layoutIssues);

          const fileName = `${doc.kind}-${doc.id}-${targetHash}-${viewport}-${theme}.png`;
          const fullPath = path.join(rendersDir, fileName);
          await fsPromises.writeFile(fullPath, screenshotBuffer);

          const relativePath = path
            .relative(store.root, fullPath)
            .replace(/\\/g, "/");

          pngBuffers.push(screenshotBuffer);

          newEntries.push({
            kind: doc.kind,
            id: doc.id,
            hash: targetHash,
            viewport,
            theme,
            file: relativePath,
            metrics,
            issues: entryIssues,
            createdAt: new Date().toISOString(),
          });
        }
      }
    }

    if (input.target.kind === "kit") {
      newEntries.push({
        kind: "kit",
        id: "kit",
        hash: targetHash,
        viewport: null,
        theme: null,
        file: null,
        metrics: null,
        issues: targetGuardrailIssues,
        createdAt: new Date().toISOString(),
      });
    }
  } finally {
    await close();
  }

  const mutex = getDirMutex(store.designDir);
  const releaseLock = await mutex.lock();

  try {
    const currentIndex = await readRenderIndex(store);

    function isTargetEntry(e: RenderIndexEntry): boolean {
      if (input.target.kind === "kit") {
        return e.kind === "kit";
      }
      return e.kind === input.target.kind && e.id === input.target.id;
    }

    const keptEntries: RenderIndexEntry[] = [];
    const removedEntries: RenderIndexEntry[] = [];

    for (const e of currentIndex.entries) {
      if (!isTargetEntry(e)) {
        keptEntries.push(e);
        continue;
      }

      if (e.kind === "kit" && e.id === "kit") {
        removedEntries.push(e);
        continue;
      }

      if (e.hash !== targetHash) {
        removedEntries.push(e);
      } else {
        const matchesNewEntry = newEntries.some(
          (n) =>
            n.kind === e.kind &&
            n.id === e.id &&
            n.viewport === e.viewport &&
            n.theme === e.theme
        );
        if (matchesNewEntry) {
          removedEntries.push(e);
        } else {
          keptEntries.push(e);
        }
      }
    }

    const finalEntries = [...keptEntries, ...newEntries];
    const finalFilesSet = new Set(
      finalEntries.map((e) => e.file).filter((f): f is string => Boolean(f))
    );

    const filesToDelete = new Set<string>();
    for (const old of removedEntries) {
      if (old.file && !finalFilesSet.has(old.file)) {
        filesToDelete.add(old.file);
      }
    }

    for (const relFile of filesToDelete) {
      const oldFullPath = path.resolve(store.root, relFile);
      try {
        await fsPromises.unlink(oldFullPath);
      } catch (err: unknown) {
        if (!isNodeError(err) || err.code !== "ENOENT") {
          // ignore error if file was already missing
        }
      }
    }

    const indexPath = path.join(rendersDir, "index.json");
    const tempPath = path.join(rendersDir, `.tmp.${crypto.randomUUID()}`);
    await fsPromises.writeFile(
      tempPath,
      JSON.stringify({ entries: finalEntries }, null, 2) + "\n",
      "utf-8"
    );
    await fsPromises.rename(tempPath, indexPath);
  } finally {
    releaseLock();
  }

  const deduplicated = deduplicateIssues(allIssues);

  return {
    hash: targetHash,
    entries: newEntries,
    issues: deduplicated,
    buffers: pngBuffers,
    pngBuffers,
  };
}
