import { describe, expect, it } from "vitest";
import { normalizePageUrl, pickLinks } from "./links.js";
import type { PageLink } from "./types.js";

describe("pickLinks", () => {
  const startUrl = "https://example.com/start";

  it("excludes start path even with trailing slash differences", () => {
    const links: PageLink[] = [
      { href: "/start", text: "Start 1", area: "nav" },
      { href: "/start/", text: "Start 2", area: "nav" },
      { href: "/other", text: "Other", area: "nav" },
    ];
    const picked = pickLinks(links, startUrl, 5);
    expect(picked).toEqual(["https://example.com/other"]);
  });

  it("excludes different origin or protocol", () => {
    const links: PageLink[] = [
      { href: "https://other.com/page", text: "Other origin", area: "nav" },
      { href: "mailto:test@example.com", text: "Mailto", area: "nav" },
      { href: "javascript:void(0)", text: "JS", area: "nav" },
      { href: "/valid", text: "Valid", area: "nav" },
    ];
    const picked = pickLinks(links, startUrl, 5);
    expect(picked).toEqual(["https://example.com/valid"]);
  });

  it("excludes forbidden words as segments or prefixes", () => {
    const links: PageLink[] = [
      { href: "/login", text: "Login", area: "nav" },
      { href: "/signup-now", text: "Signup", area: "nav" },
      { href: "/app/logout", text: "Logout", area: "nav" },
      { href: "/cart", text: "Cart", area: "nav" },
      { href: "/checkout-step-1", text: "Checkout", area: "nav" },
      { href: "/account/settings", text: "Account", area: "nav" },
      { href: "/auth/callback", text: "Auth", area: "nav" },
      { href: "/privacy-policy", text: "Privacy", area: "nav" },
      { href: "/terms_of_service", text: "Terms", area: "nav" },
      { href: "/legal.html", text: "Legal", area: "nav" },
      { href: "/cookies", text: "Cookies", area: "nav" },
      { href: "/authors", text: "Authors (allowed)", area: "nav" },
      { href: "/features", text: "Features", area: "nav" },
    ];
    const picked = pickLinks(links, startUrl, 5);
    expect(picked).toEqual([
      "https://example.com/authors",
      "https://example.com/features",
    ]);
  });

  it("excludes banned file extensions", () => {
    const links: PageLink[] = [
      { href: "/doc.pdf", text: "PDF", area: "nav" },
      { href: "/archive.zip", text: "Zip", area: "nav" },
      { href: "/pic.png", text: "PNG", area: "nav" },
      { href: "/pic.jpg", text: "JPG", area: "nav" },
      { href: "/pic.jpeg", text: "JPEG", area: "nav" },
      { href: "/pic.gif", text: "GIF", area: "nav" },
      { href: "/pic.svg", text: "SVG", area: "nav" },
      { href: "/pic.webp", text: "WebP", area: "nav" },
      { href: "/video.mp4", text: "MP4", area: "nav" },
      { href: "/docs", text: "Docs", area: "nav" },
    ];
    const picked = pickLinks(links, startUrl, 5);
    expect(picked).toEqual(["https://example.com/docs"]);
  });

  it("orders by area: nav > header > main > other > footer, preserving stable order within area", () => {
    const links: PageLink[] = [
      { href: "/footer-link", text: "Footer", area: "footer" },
      { href: "/main-link-1", text: "Main 1", area: "main" },
      { href: "/header-link", text: "Header", area: "header" },
      { href: "/nav-link-1", text: "Nav 1", area: "nav" },
      { href: "/nav-link-2", text: "Nav 2", area: "nav" },
      { href: "/other-link", text: "Other", area: "other" },
      { href: "/main-link-2", text: "Main 2", area: "main" },
    ];
    const picked = pickLinks(links, startUrl, 10);
    expect(picked).toEqual([
      "https://example.com/nav-link-1",
      "https://example.com/nav-link-2",
      "https://example.com/header-link",
      "https://example.com/main-link-1",
      "https://example.com/main-link-2",
      "https://example.com/other-link",
      "https://example.com/footer-link",
    ]);
  });

  it("deduplicates by pathname with earliest area winning and limits by max", () => {
    const links: PageLink[] = [
      { href: "/page-a", text: "Nav A", area: "nav" },
      { href: "/page-b", text: "Nav B", area: "nav" },
      { href: "/page-a?query=1#section", text: "Header A duplicate", area: "header" },
      { href: "/page-c", text: "Header C", area: "header" },
      { href: "/page-d", text: "Main D", area: "main" },
    ];
    const picked = pickLinks(links, startUrl, 3);
    expect(picked).toEqual([
      "https://example.com/page-a",
      "https://example.com/page-b",
      "https://example.com/page-c",
    ]);
  });
});

describe("normalizePageUrl", () => {
  it("strips hash from url", () => {
    expect(normalizePageUrl("https://example.com/page#section")).toBe(
      "https://example.com/page"
    );
    expect(normalizePageUrl("https://example.com/#top")).toBe(
      "https://example.com/"
    );
  });

  it("applies trailing slash rule: strips trailing slash on subpaths but preserves root slash", () => {
    expect(normalizePageUrl("https://example.com/page/")).toBe(
      "https://example.com/page"
    );
    expect(normalizePageUrl("https://example.com/nested/path/")).toBe(
      "https://example.com/nested/path"
    );
    expect(normalizePageUrl("https://example.com/")).toBe(
      "https://example.com/"
    );
    expect(normalizePageUrl("https://example.com")).toBe(
      "https://example.com/"
    );
  });

  it("preserves query parameters while stripping hash and normalizing trailing slash", () => {
    expect(normalizePageUrl("https://example.com/page?query=1&sort=asc")).toBe(
      "https://example.com/page?query=1&sort=asc"
    );
    expect(
      normalizePageUrl("https://example.com/page/?query=1&sort=asc#section")
    ).toBe("https://example.com/page?query=1&sort=asc");
    expect(normalizePageUrl("https://example.com/?query=1#section")).toBe(
      "https://example.com/?query=1"
    );
  });

  it("returns unchanged url when string cannot be parsed as a URL", () => {
    expect(normalizePageUrl("not-a-valid-url")).toBe("not-a-valid-url");
  });
});
