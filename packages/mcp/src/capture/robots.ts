export interface RobotRule {
  type: "allow" | "disallow";
  pattern: string;
  length: number;
}

function escapeRegex(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function matchesPattern(pattern: string, path: string): boolean {
  if (pattern === "") {
    return false;
  }

  let normalizedPattern = pattern;
  if (!normalizedPattern.startsWith("/") && !normalizedPattern.startsWith("*")) {
    normalizedPattern = "/" + normalizedPattern;
  }

  const hasEndAnchor = normalizedPattern.endsWith("$");
  const rawPattern = hasEndAnchor
    ? normalizedPattern.slice(0, -1)
    : normalizedPattern;

  const parts = rawPattern.split("*");
  const escapedParts = parts.map(escapeRegex);
  const regexStr = "^" + escapedParts.join(".*") + (hasEndAnchor ? "$" : "");

  try {
    const regex = new RegExp(regexStr);
    return regex.test(path);
  } catch {
    return false;
  }
}

export function parseRobots(text: string): RobotRule[] {
  const lines = text.split(/\r?\n/);
  const rules: RobotRule[] = [];

  let currentAgents: string[] = [];
  let currentRules: RobotRule[] = [];
  let inRules = false;

  const flushGroup = () => {
    const appliesToStar = currentAgents.some((agent) => agent === "*");
    if (appliesToStar) {
      rules.push(...currentRules);
    }
    currentAgents = [];
    currentRules = [];
    inRules = false;
  };

  for (const rawLine of lines) {
    const commentIdx = rawLine.indexOf("#");
    const line = (commentIdx >= 0 ? rawLine.slice(0, commentIdx) : rawLine).trim();
    if (!line) {
      continue;
    }

    const colonIdx = line.indexOf(":");
    if (colonIdx === -1) {
      continue;
    }

    const field = line.slice(0, colonIdx).trim().toLowerCase();
    const value = line.slice(colonIdx + 1).trim();

    if (field === "user-agent") {
      if (inRules) {
        flushGroup();
      }
      currentAgents.push(value.toLowerCase());
    } else if (field === "allow" || field === "disallow") {
      inRules = true;
      if (field === "disallow" && value === "") {
        currentRules = [];
        rules.length = 0;
      } else if (value !== "") {
        currentRules.push({
          type: field,
          pattern: value,
          length: value.length,
        });
      }
    }
  }

  flushGroup();
  return rules;
}

export function isAllowed(rules: RobotRule[], path: string): boolean {
  let normalizedPath = path;
  if (normalizedPath.startsWith("http://") || normalizedPath.startsWith("https://")) {
    try {
      const parsed = new URL(normalizedPath);
      normalizedPath = parsed.pathname + parsed.search;
    } catch {
      // keep as is
    }
  }
  if (!normalizedPath.startsWith("/")) {
    normalizedPath = "/" + normalizedPath;
  }

  const matchingRules: RobotRule[] = [];
  for (const rule of rules) {
    if (matchesPattern(rule.pattern, normalizedPath)) {
      matchingRules.push(rule);
    }
  }

  if (matchingRules.length === 0) {
    return true;
  }

  let maxLength = -1;
  for (const rule of matchingRules) {
    if (rule.length > maxLength) {
      maxLength = rule.length;
    }
  }

  const longestRules = matchingRules.filter((r) => r.length === maxLength);
  const hasAllow = longestRules.some((r) => r.type === "allow");
  return hasAllow;
}

export async function fetchRobots(origin: string): Promise<RobotRule[]> {
  try {
    const robotsUrl = new URL("/robots.txt", origin).href;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 5000);

    try {
      const response = await fetch(robotsUrl, {
        signal: controller.signal,
      });

      if (!response.ok) {
        return [];
      }

      const text = await response.text();
      return parseRobots(text);
    } finally {
      clearTimeout(timeout);
    }
  } catch {
    return [];
  }
}
