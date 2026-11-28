import type {
  Brief,
  Component,
  CopyIssue,
  GuardrailsFile,
  GuardrailsLayout,
  ProjectFile,
} from "@design-agent/rules";
import { lintCopy, lintScreenCopy } from "@design-agent/rules";
import type { DesignStore, Screen } from "./storage.js";

export type CopyCheckContext = {
  people: readonly string[];
  year: number;
  brief?: Brief | undefined;
  projectName?: string | undefined;
  defaultProfile?: GuardrailsLayout["profile"];
};

export interface CopyCheckStore {
  readProject(): Promise<ProjectFile | null>;
  readGuardrails(): Promise<GuardrailsFile | null>;
}

export function extractVisibleText(html: string): string {
  return html
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, " ")
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, " ")
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, " ")
    .trim();
}

export async function loadCopyCheckContext(
  store: CopyCheckStore | Pick<DesignStore, "readProject" | "readGuardrails">
): Promise<CopyCheckContext> {
  const [project, guardrails] = await Promise.all([
    store.readProject(),
    store.readGuardrails(),
  ]);
  const brief = project?.brief;
  return {
    people: brief?.people ?? [],
    year: new Date().getFullYear(),
    brief,
    projectName: project?.name,
    defaultProfile: guardrails?.layout?.profile,
  };
}

export function componentCopyIssues(
  component: Pick<Component, "id" | "html">,
  ctx: CopyCheckContext
): CopyIssue[] {
  const text = extractVisibleText(component.html);
  if (!text) {
    return [];
  }
  return lintCopy(text, {
    context: "ui",
    label: component.id,
    people: ctx.people,
    year: ctx.year,
  }).issues;
}

export function screenCopyIssues(
  screen: Pick<Screen, "id" | "html"> & { profile?: Screen["profile"] },
  ctx: CopyCheckContext
): CopyIssue[] {
  const text = extractVisibleText(screen.html);
  const copyIssues = text
    ? lintCopy(text, {
        context: "ui",
        label: screen.id,
        people: ctx.people,
        year: ctx.year,
      }).issues
    : [];

  const marketing = (screen.profile ?? ctx.defaultProfile) === "marketing";

  const screenIssues = lintScreenCopy(screen.html, {
    label: screen.id,
    marketing,
    brief: ctx.brief,
    projectName: ctx.projectName,
  });

  return [...copyIssues, ...screenIssues];
}
