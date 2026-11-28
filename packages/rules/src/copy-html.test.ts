import { describe, it, expect } from "vitest";
import {
  parseHtml,
  textOf,
  walk,
  findAll,
  decodeHtmlEntities,
  type HtmlNode,
} from "./copy-html.js";

describe("copy-html", () => {
  describe("attributes in all quote styles", () => {
    it("handles double, single, unquoted, and boolean attributes", () => {
      const html =
        '<div class="primary active" data-id=\'item-42\' tabindex=1 disabled autofocus>Content</div>';
      const root = parseHtml(html);
      const el = root.children[0];
      expect(el).toBeDefined();
      if (!el || !("attrs" in el)) {
        throw new Error("Expected element");
      }
      expect(el.tag).toBe("div");
      expect(el.attrs["class"]).toBe("primary active");
      expect(el.attrs["data-id"]).toBe("item-42");
      expect(el.attrs["tabindex"]).toBe("1");
      expect(el.attrs["disabled"]).toBe("");
      expect(el.attrs["autofocus"]).toBe("");
    });
  });

  describe("void and self-closing elements", () => {
    it("treats void elements as self-closing without nesting following siblings", () => {
      const html = '<p>Line 1<br><img src="pic.png"><hr>Line 2</p>';
      const root = parseHtml(html);
      const p = root.children[0];
      expect(p).toBeDefined();
      if (!p || !("children" in p)) {
        throw new Error("Expected p element");
      }
      const tags = p.children.map((c) => ("tag" in c ? c.tag : "text"));
      expect(tags).toEqual(["text", "br", "img", "hr", "text"]);
    });

    it("respects self-closing syntax on non-void tags", () => {
      const html = '<div class="banner" /><span>After banner</span>';
      const root = parseHtml(html);
      expect(root.children).toHaveLength(2);
      const div = root.children[0];
      const span = root.children[1];
      if (!div || !span || !("tag" in div) || !("tag" in span)) {
        throw new Error("Expected elements");
      }
      expect(div.tag).toBe("div");
      expect(div.children).toHaveLength(0);
      expect(span.tag).toBe("span");
    });
  });

  describe("unclosed elements", () => {
    it("closes unclosed elements gracefully at EOF", () => {
      const html = "<div><p><span>Deep text";
      const root = parseHtml(html);
      expect(textOf(root)).toBe("Deep text");
      const spans = findAll(root, (el) => el.tag === "span");
      expect(spans).toHaveLength(1);
    });

    it("closes elements left open when an outer end tag is encountered", () => {
      const html = "<div><section><p>Unclosed paragraph</div><p>Outside</p>";
      const root = parseHtml(html);
      expect(root.children).toHaveLength(2);
      const div = root.children[0];
      const outsideP = root.children[1];
      if (!div || !outsideP || !("tag" in div) || !("tag" in outsideP)) {
        throw new Error("Expected elements");
      }
      expect(div.tag).toBe("div");
      expect(outsideP.tag).toBe("p");
      expect(textOf(outsideP)).toBe("Outside");
    });

    it("ignores stray end tags", () => {
      const html = "</span></div><p>Valid paragraph</p>";
      const root = parseHtml(html);
      expect(root.children).toHaveLength(1);
      expect(textOf(root)).toBe("Valid paragraph");
    });
  });

  describe("comments and script skipped", () => {
    it("skips comments, doctype, scripts, and styles", () => {
      const html = `
        <!DOCTYPE html>
        <!-- HTML comment with figures: 99.9% -->
        <p>Visible start</p>
        <script>
          const x = 500;
          if (x < 1000) { alert("secret"); }
        </script>
        <style>
          .banner { color: red; font-size: 24px; }
        </style>
        <p>Visible end</p>
      `;
      const root = parseHtml(html);
      expect(textOf(root)).toBe("Visible start Visible end");
      const scripts = findAll(root, (el) => el.tag === "script");
      const styles = findAll(root, (el) => el.tag === "style");
      expect(scripts).toHaveLength(0);
      expect(styles).toHaveLength(0);
    });

    it("handles self-closing script tags", () => {
      const html = '<script src="app.js" /><p>After script</p>';
      const root = parseHtml(html);
      expect(textOf(root)).toBe("After script");
    });
  });

  describe("entities decoded", () => {
    it("decodes named, decimal, and hex entities", () => {
      const raw =
        "&amp; &lt; &gt; &quot; &#39; &apos; &nbsp; &#65; &#x42;";
      const decoded = decodeHtmlEntities(raw);
      expect(decoded).toBe('& < > " \' \'   A B');
    });

    it("decodes entities in textOf", () => {
      const html = "<p>&quot;Fast&quot; &amp; &lt;Safe&gt;&#39;s &nbsp; tool</p>";
      const root = parseHtml(html);
      expect(textOf(root)).toBe('"Fast" & <Safe>\'s tool');
    });

    it("decodes entities in one pass without double-decoding", () => {
      const raw = "&amp;lt; &amp;amp; &amp;copy;";
      const decoded = decodeHtmlEntities(raw);
      expect(decoded).toBe("&lt; &amp; &copy;");
    });

    it("decodes typographic, punctuation, and currency entities", () => {
      const raw =
        "&mdash; &ndash; &hellip; &euro; &pound; &copy; &middot; &lsquo;quote&rsquo; &ldquo;double&rdquo; &#8212; &#x2013;";
      const decoded = decodeHtmlEntities(raw);
      expect(decoded).toBe("— – … € £ © · ‘quote’ “double” — –");
    });
  });

  describe("textOf spacing between blocks", () => {
    it("adds space boundaries between block-level elements so words do not merge", () => {
      const html = "<h1>Heading</h1><p>First paragraph</p><p>Second paragraph</p>";
      const root = parseHtml(html);
      expect(textOf(root)).toBe("Heading First paragraph Second paragraph");
    });

    it("adds space boundaries for br elements", () => {
      const html = "<div>Line 1<br>Line 2<br/>Line 3</div>";
      const root = parseHtml(html);
      expect(textOf(root)).toBe("Line 1 Line 2 Line 3");
    });

    it("does not insert extra space boundaries between inline elements", () => {
      const html = "<p><b>Bold</b><i>Italic</i> and <span>normal</span> text</p>";
      const root = parseHtml(html);
      expect(textOf(root)).toBe("BoldItalic and normal text");
    });

    it("handles list items and table cells as blocks", () => {
      const html = "<ul><li>Alpha</li><li>Beta</li></ul><table><tr><td>Cell 1</td><td>Cell 2</td></tr></table>";
      const root = parseHtml(html);
      expect(textOf(root)).toBe("Alpha Beta Cell 1 Cell 2");
    });

    it("adds space boundaries for dt, dd, main, nav, aside, ul, ol, table, tr, and figure", () => {
      const html =
        "<main><nav>Navigation</nav><aside>Sidebar</aside><figure><dt>Term</dt><dd>Definition</dd></figure></main>";
      const root = parseHtml(html);
      expect(textOf(root)).toBe("Navigation Sidebar Term Definition");
    });
  });

  describe("start tag requires ASCII letter immediately after LT", () => {
    it("keeps non-tag text with less-than signs intact", () => {
      const html = "<p>Price is < 10M and 5 < 10.</p>";
      const root = parseHtml(html);
      expect(textOf(root)).toBe("Price is < 10M and 5 < 10.");
      const elements = findAll(root, (el) => el.tag !== "root");
      expect(elements.map((e) => e.tag)).toEqual(["p"]);
    });

    it("treats leading < 10M as text", () => {
      const html = "< 10M users";
      const root = parseHtml(html);
      expect(textOf(root)).toBe("< 10M users");
    });
  });

  describe("LT inside start tag ends attribute list", () => {
    it("does not swallow following tag when malformed LT occurs inside tag", () => {
      const html = "<div <span class=card>Card content</span></div>";
      const root = parseHtml(html);
      const spans = findAll(root, (el) => el.tag === "span");
      expect(spans).toHaveLength(1);
      const span = spans[0];
      expect(span).toBeDefined();
      if (!span) throw new Error("Expected span");
      expect(span.attrs["class"]).toBe("card");
      expect(textOf(root)).toBe("Card content");
    });
  });

  describe("unquoted attributes with slashes and script containment", () => {
    it("preserves trailing slash in unquoted attribute without treating element as self-closing", () => {
      const html = '<a href=https://example.com/api/>API Documentation</a>';
      const root = parseHtml(html);
      const links = findAll(root, (el) => el.tag === "a");
      expect(links).toHaveLength(1);
      const a = links[0];
      expect(a).toBeDefined();
      if (!a) throw new Error("Expected a element");
      expect(a.attrs["href"]).toBe("https://example.com/api/");
      expect(textOf(a)).toBe("API Documentation");
    });

    it("does not leak script contents into text when script has unquoted slash attribute", () => {
      const html =
        '<script src=https://example.com/api/>const confidential = "hidden";</script><p>Clean visible text</p>';
      const root = parseHtml(html);
      expect(textOf(root)).toBe("Clean visible text");
    });
  });

  describe("helpers: walk and findAll", () => {
    it("walks nodes depth-first", () => {
      const html = "<div><p>One</p><span>Two</span></div>";
      const root = parseHtml(html);
      const visitedTags: string[] = [];
      walk(root, (node: HtmlNode) => {
        if ("tag" in node) {
          visitedTags.push(node.tag);
        }
      });
      expect(visitedTags).toEqual(["root", "div", "p", "span"]);
    });

    it("findAll returns all elements matching predicate", () => {
      const html = "<h1>H1</h1><div><h2>H2</h2><h3>H3</h3></div>";
      const root = parseHtml(html);
      const headings = findAll(
        root,
        (el) => el.tag === "h1" || el.tag === "h2" || el.tag === "h3"
      );
      expect(headings.map((h) => h.tag)).toEqual(["h1", "h2", "h3"]);
    });
  });
});
