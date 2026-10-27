import type { PageLink, PageLinkArea } from "./types.js";

const EXCLUDED_WORDS = [
  "login",
  "signup",
  "logout",
  "cart",
  "checkout",
  "account",
  "auth",
  "privacy",
  "terms",
  "legal",
  "cookie",
];

const EXCLUDED_EXTENSIONS = new Set([
  ".pdf",
  ".zip",
  ".png",
  ".jpg",
  ".jpeg",
  ".gif",
  ".svg",
  ".webp",
  ".mp4",
]);

const AREA_ORDER: PageLinkArea[] = ["nav", "header", "main", "other", "footer"];

function normalizePath(pathname: string): string {
  const trimmed = pathname.replace(/\/+$/, "");
  return trimmed === "" ? "/" : trimmed;
}

export function normalizePageUrl(url: string): string {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return url;
  }

  parsed.hash = "";
  parsed.pathname = normalizePath(parsed.pathname);
  return parsed.href;
}

function hasExcludedSegmentOrPrefix(pathname: string): boolean {
  const lower = pathname.toLowerCase();
  const segments = lower.split("/").filter(Boolean);

  for (const segment of segments) {
    for (const word of EXCLUDED_WORDS) {
      if (segment === word) {
        return true;
      }
      if (
        segment.startsWith(`${word}-`) ||
        segment.startsWith(`${word}_`) ||
        segment.startsWith(`${word}.`) ||
        segment.startsWith(word)
      ) {
        if (
          word === "auth" &&
          (segment === "author" ||
            segment === "authors" ||
            segment.startsWith("author-") ||
            segment.startsWith("authors-"))
        ) {
          continue;
        }
        return true;
      }
    }
  }

  for (const word of EXCLUDED_WORDS) {
    if (
      lower === `/${word}` ||
      lower.startsWith(`/${word}/`) ||
      lower.startsWith(`/${word}-`) ||
      lower.startsWith(`/${word}_`)
    ) {
      return true;
    }
  }

  return false;
}

function hasExcludedExtension(pathname: string): boolean {
  const lastDot = pathname.lastIndexOf(".");
  if (lastDot === -1) {
    return false;
  }
  const ext = pathname.slice(lastDot).toLowerCase();
  return EXCLUDED_EXTENSIONS.has(ext);
}

export function pickLinks(
  links: PageLink[],
  startUrl: string,
  max: number = Number.POSITIVE_INFINITY
): string[] {
  if (max <= 0) {
    return [];
  }

  let startParsed: URL;
  try {
    startParsed = new URL(startUrl);
  } catch {
    return [];
  }

  const startPath = normalizePath(startParsed.pathname);

  const buckets: Record<PageLinkArea, Array<{ href: string; pathKey: string }>> = {
    nav: [],
    header: [],
    main: [],
    other: [],
    footer: [],
  };

  for (const link of links) {
    let linkUrl: URL;
    try {
      linkUrl = new URL(link.href, startUrl);
    } catch {
      continue;
    }

    if (linkUrl.protocol !== "http:" && linkUrl.protocol !== "https:") {
      continue;
    }

    if (linkUrl.origin !== startParsed.origin) {
      continue;
    }

    const pathKey = normalizePath(linkUrl.pathname);
    if (pathKey === startPath) {
      continue;
    }

    if (hasExcludedSegmentOrPrefix(linkUrl.pathname)) {
      continue;
    }

    if (hasExcludedExtension(linkUrl.pathname)) {
      continue;
    }

    linkUrl.hash = "";
    const cleanHref = linkUrl.href;
    const area: PageLinkArea = AREA_ORDER.includes(link.area) ? link.area : "other";

    buckets[area].push({ href: cleanHref, pathKey });
  }

  const result: string[] = [];
  const seenPaths = new Set<string>();

  for (const area of AREA_ORDER) {
    const areaLinks = buckets[area];
    for (const item of areaLinks) {
      if (seenPaths.has(item.pathKey)) {
        continue;
      }
      seenPaths.add(item.pathKey);
      result.push(item.href);
      if (result.length >= max) {
        return result;
      }
    }
  }

  return result;
}
