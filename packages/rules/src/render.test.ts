import { describe, it, expect } from "vitest";
import {
  escapeHtml,
  buildComponentDoc,
  buildScreenDoc,
} from "./render.js";

describe("render", () => {
  describe("escapeHtml", () => {
    it("escapes special HTML characters: &, <, >, \", and '", () => {
      expect(escapeHtml('&<>"\'')).toBe("&amp;&lt;&gt;&quot;&#039;");
      expect(escapeHtml('<button class="btn" data-val=\'a & b\'>Click</button>')).toBe(
        "&lt;button class=&quot;btn&quot; data-val=&#039;a &amp; b&#039;&gt;Click&lt;/button&gt;"
      );
    });

    it("leaves strings without special characters unchanged", () => {
      expect(escapeHtml("plain text 123")).toBe("plain text 123");
    });
  });

  describe("buildComponentDoc", () => {
    it("escapes state labels and class/data-state attributes", () => {
      const doc = buildComponentDoc({
        html: "<button>Click</button>",
        states: ['hover<1>&"2"\''],
        cssVars: "",
        theme: "light",
      });
      expect(doc).toContain(
        '<div class="state-label">hover&lt;1&gt;&amp;&quot;2&quot;&#039;</div>'
      );
      expect(doc).toContain(
        '<div class="state-hover&lt;1&gt;&amp;&quot;2&quot;&#039;" data-state="hover&lt;1&gt;&amp;&quot;2&quot;&#039;">'
      );
    });

    it("falls back to default state when states array is empty", () => {
      const doc = buildComponentDoc({
        html: "<button>Click</button>",
        states: [],
        cssVars: "",
        theme: "light",
      });
      expect(doc).toContain('<div class="state-label">default</div>');
      expect(doc).toContain('<div class="state-default" data-state="default">');
    });

    it("falls back to default state when states is omitted or undefined", () => {
      const doc = buildComponentDoc({
        html: "<button>Click</button>",
        cssVars: "",
        theme: "light",
      });
      expect(doc).toContain('<div class="state-label">default</div>');
      expect(doc).toContain('<div class="state-default" data-state="default">');
    });

    it("renders multiple states when provided", () => {
      const doc = buildComponentDoc({
        html: "<button>Click</button>",
        states: ["default", "hover", "pressed"],
        cssVars: "",
        theme: "light",
      });
      expect(doc).toContain('<div class="state-label">default</div>');
      expect(doc).toContain('<div class="state-label">hover</div>');
      expect(doc).toContain('<div class="state-label">pressed</div>');
    });

    it("applies theme attribute to html and body elements", () => {
      const lightDoc = buildComponentDoc({
        html: "<button>Click</button>",
        states: ["default"],
        cssVars: "",
        theme: "light",
      });
      expect(lightDoc).toContain('<html data-theme="light">');
      expect(lightDoc).toContain('<body data-theme="light">');

      const darkDoc = buildComponentDoc({
        html: "<button>Click</button>",
        states: ["default"],
        cssVars: "",
        theme: "dark",
      });
      expect(darkDoc).toContain('<html data-theme="dark">');
      expect(darkDoc).toContain('<body data-theme="dark">');
    });

    it("includes cssVars in style block", () => {
      const cssVars = ":root { --color-primary: #0070f3; --space-sm: 8px; }";
      const doc = buildComponentDoc({
        html: "<button>Click</button>",
        states: ["default"],
        cssVars,
        theme: "light",
      });
      expect(doc).toContain(cssVars);
    });

    it("includes height reporting script", () => {
      const doc = buildComponentDoc({
        html: "<button>Click</button>",
        states: ["default"],
        cssVars: "",
        theme: "light",
      });
      expect(doc).toContain("function reportHeight()");
      expect(doc).toContain("window.parent.postMessage({ type: 'preview-height', height: h }, '*');");
    });

    it("adds data-design-agent-root attribute to wrapper only when measureHook is true", () => {
      const withoutHook = buildComponentDoc({
        html: "<button>Click</button>",
        states: ["default"],
        cssVars: "",
        theme: "light",
        measureHook: false,
      });
      expect(withoutHook).toContain('<div class="preview-grid">');
      expect(withoutHook).not.toContain("data-design-agent-root");

      const defaultHook = buildComponentDoc({
        html: "<button>Click</button>",
        states: ["default"],
        cssVars: "",
        theme: "light",
      });
      expect(defaultHook).toContain('<div class="preview-grid">');
      expect(defaultHook).not.toContain("data-design-agent-root");

      const withHook = buildComponentDoc({
        html: "<button>Click</button>",
        states: ["default"],
        cssVars: "",
        theme: "light",
        measureHook: true,
      });
      expect(withHook).toContain('<div class="preview-grid" data-design-agent-root>');
      expect(withHook).not.toContain('<div class="preview-grid">');
    });

    it("adds data-design-agent-chrome attribute to state-label only when measureHook is true", () => {
      const withoutHook = buildComponentDoc({
        html: "<button>Click</button>",
        states: ["default"],
        cssVars: "",
        theme: "light",
        measureHook: false,
      });
      expect(withoutHook).toContain('<div class="state-label">default</div>');
      expect(withoutHook).not.toContain("data-design-agent-chrome");

      const withHook = buildComponentDoc({
        html: "<button>Click</button>",
        states: ["default"],
        cssVars: "",
        theme: "light",
        measureHook: true,
      });
      expect(withHook).toContain(
        '<div class="state-label" data-design-agent-chrome>default</div>'
      );
    });

    it("always includes viewport meta tag in head", () => {
      const doc = buildComponentDoc({
        html: "<button>Click</button>",
        theme: "light",
      });
      expect(doc).toContain(
        '<meta name="viewport" content="width=device-width, initial-scale=1">'
      );
    });

    it("keeps 24px padding on body for components", () => {
      const doc = buildComponentDoc({
        html: "<button>Click</button>",
        theme: "light",
      });
      expect(doc).toContain("padding: 24px;");
    });
  });

  describe("buildScreenDoc", () => {
    it("escapes title in screen doc", () => {
      const doc = buildScreenDoc({
        html: "<div>Screen content</div>",
        title: 'Home <Screen> & "Dashboard"\'',
        cssVars: "",
        theme: "light",
      });
      expect(doc).toContain(
        "<title>Home &lt;Screen&gt; &amp; &quot;Dashboard&quot;&#039;</title>"
      );
    });

    it("omits title tag when title is undefined", () => {
      const doc = buildScreenDoc({
        html: "<div>Screen content</div>",
        cssVars: "",
        theme: "light",
      });
      expect(doc).not.toContain("<title>");
    });

    it("applies theme attribute to html and body elements", () => {
      const lightDoc = buildScreenDoc({
        html: "<div>Screen content</div>",
        title: "Test",
        cssVars: "",
        theme: "light",
      });
      expect(lightDoc).toContain('<html data-theme="light">');
      expect(lightDoc).toContain('<body data-theme="light">');

      const darkDoc = buildScreenDoc({
        html: "<div>Screen content</div>",
        title: "Test",
        cssVars: "",
        theme: "dark",
      });
      expect(darkDoc).toContain('<html data-theme="dark">');
      expect(darkDoc).toContain('<body data-theme="dark">');
    });

    it("includes cssVars in style block", () => {
      const cssVars = ":root { --screen-bg: #f5f5f5; }";
      const doc = buildScreenDoc({
        html: "<div>Screen content</div>",
        title: "Test",
        cssVars,
        theme: "light",
      });
      expect(doc).toContain(cssVars);
    });

    it("includes height reporting script", () => {
      const doc = buildScreenDoc({
        html: "<div>Screen content</div>",
        title: "Test",
        cssVars: "",
        theme: "light",
      });
      expect(doc).toContain("function reportHeight()");
      expect(doc).toContain("window.parent.postMessage({ type: 'preview-height', height: h }, '*');");
    });

    it("adds data-design-agent-root attribute to wrapper only when measureHook is true", () => {
      const withoutHook = buildScreenDoc({
        html: "<div>Screen content</div>",
        title: "Test",
        cssVars: "",
        theme: "light",
        measureHook: false,
      });
      expect(withoutHook).not.toContain("data-design-agent-root");
      expect(withoutHook).toContain("  <div>Screen content</div>");

      const defaultHook = buildScreenDoc({
        html: "<div>Screen content</div>",
        title: "Test",
        cssVars: "",
        theme: "light",
      });
      expect(defaultHook).not.toContain("data-design-agent-root");

      const withHook = buildScreenDoc({
        html: "<div>Screen content</div>",
        title: "Test",
        cssVars: "",
        theme: "light",
        measureHook: true,
      });
      expect(withHook).toContain("data-design-agent-root");
      expect(withHook).toContain('<div data-design-agent-root>');
    });

    it("always includes viewport meta tag in head", () => {
      const doc = buildScreenDoc({
        html: "<div>Screen content</div>",
        theme: "light",
      });
      expect(doc).toContain(
        '<meta name="viewport" content="width=device-width, initial-scale=1">'
      );
    });

    it("does not include 24px body padding so screens render full-bleed", () => {
      const doc = buildScreenDoc({
        html: "<div>Screen content</div>",
        theme: "light",
      });
      expect(doc).not.toContain("padding: 24px;");
    });
  });
});
