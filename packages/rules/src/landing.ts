import type { Brief, BriefKind, Issue } from "./schema.js";

export type LandingSection = {
  id: string;
  required: boolean;
  question: string;
};

export const LANDING_PLANS: Record<BriefKind, readonly LandingSection[]> = {
  software: [
    { id: "hero", required: true, question: "what does it do" },
    { id: "product", required: true, question: "show it working" },
    { id: "workflow", required: false, question: "how does it fit my day" },
    { id: "integrations", required: false, question: "does it work with my tools" },
    { id: "proof", required: false, question: "who uses it" },
    { id: "pricing", required: true, question: "what does it cost" },
    { id: "faq", required: false, question: "what about my specific doubt" },
    { id: "close", required: true, question: "how do I start" },
  ],
  product: [
    { id: "hero", required: true, question: "what is it" },
    { id: "detail", required: true, question: "what is it made of and how does it work" },
    { id: "use", required: false, question: "what is using it like" },
    { id: "specs", required: false, question: "sizes and materials" },
    { id: "proof", required: false, question: "what do owners say" },
    { id: "buy", required: true, question: "what does it cost and where do I get it" },
    { id: "shipping", required: false, question: "delivery and returns" },
    { id: "close", required: true, question: "how do I order" },
  ],
  service: [
    { id: "hero", required: true, question: "what do you do and for whom" },
    { id: "services", required: true, question: "what exactly can I get" },
    { id: "process", required: false, question: "what happens when I book" },
    { id: "people", required: false, question: "who will I deal with" },
    { id: "proof", required: false, question: "who have you helped" },
    { id: "pricing", required: false, question: "what does it cost" },
    { id: "area", required: false, question: "where and when do you work" },
    { id: "contact", required: true, question: "how do I reach you" },
  ],
  place: [
    { id: "hero", required: true, question: "where is it and what is it" },
    { id: "inside", required: true, question: "what is it like inside" },
    { id: "menu", required: true, question: "what can I order or get there" },
    { id: "hours", required: true, question: "when is it open" },
    { id: "location", required: true, question: "how do I get there" },
    { id: "events", required: false, question: "what is on" },
    { id: "people", required: false, question: "who runs it" },
    { id: "close", required: false, question: "how do I book or visit" },
  ],
  game: [
    { id: "hero", required: true, question: "what is it" },
    { id: "play", required: true, question: "what do I do in it" },
    { id: "world", required: false, question: "what is the setting" },
    { id: "modes", required: false, question: "solo or multiplayer" },
    { id: "platforms", required: true, question: "where can I play it" },
    { id: "media", required: false, question: "screenshots and trailer" },
    { id: "community", required: false, question: "who plays it" },
    { id: "close", required: true, question: "how do I get it or wishlist it" },
  ],
};

export function sectionIds(html: string): string[] {
  const regex = /(?<![\w-])data-section\s*=\s*(?:"([^"]*)"|'([^']*)')/gi;
  const ids: string[] = [];
  for (const match of html.matchAll(regex)) {
    const raw = match[1] ?? match[2] ?? "";
    const trimmed = raw.trim();
    if (trimmed.length > 0) {
      ids.push(trimmed);
    }
  }
  return ids;
}

export type LandingScreenInput = {
  id: string;
  html: string;
  marketing: boolean;
};

export function validateLandingPlan(
  screens: readonly LandingScreenInput[],
  brief: Brief | undefined
): Issue[] {
  const issues: Issue[] = [];

  // Case a: brief missing or has no kind
  if (!brief?.kind || !(brief.kind in LANDING_PLANS)) {
    for (const screen of screens) {
      if (!screen.marketing) continue;
      issues.push({
        rule: "landing-plan",
        severity: "warning",
        path: `screens.${screen.id}`,
        message:
          "The project brief has no kind so the section plan cannot be checked",
        fix: "Call project_set with brief.kind",
      });
    }
    return issues;
  }

  const plan = LANDING_PLANS[brief.kind];
  if (!plan) {
    return issues;
  }

  const allowedIds = plan.map((s) => s.id);
  const allowedSet = new Set(allowedIds);
  const allowedList = allowedIds.join(", ");

  for (const screen of screens) {
    if (!screen.marketing) continue;

    const ids = sectionIds(screen.html);

    // Case b: screen has no data-section at all
    if (ids.length === 0) {
      issues.push({
        rule: "landing-plan",
        severity: "warning",
        path: `screens.${screen.id}`,
        message: "The screen marks no sections",
        fix: `Mark each section with data-section set to an id from the plan for ${brief.kind}: ${allowedList}`,
      });
      continue;
    }

    const presentIds = new Set(ids);

    // Case c: each required id missing
    for (const section of plan) {
      if (section.required && !presentIds.has(section.id)) {
        issues.push({
          rule: "landing-plan",
          severity: "warning",
          path: `screens.${screen.id}`,
          message: `Missing required ${brief.kind} section "${section.id}" (${section.question})`,
          fix: "Add the section or say in the critique why the page skips it",
        });
      }
    }

    // Case d: each id not in the kind's plan
    const seenUnknown = new Set<string>();
    for (const id of ids) {
      if (!allowedSet.has(id) && !seenUnknown.has(id)) {
        seenUnknown.add(id);
        issues.push({
          rule: "landing-plan",
          severity: "warning",
          path: `screens.${screen.id}`,
          message: `Section "${id}" is not in the plan for ${brief.kind} (${allowedList})`,
          fix: "Use a plan id or say in the critique why the page needs it",
        });
      }
    }
  }

  return issues;
}
