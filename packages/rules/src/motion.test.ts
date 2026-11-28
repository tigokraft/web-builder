import { describe, it, expect } from "vitest";
import {
  cssOf,
  validateMotion,
  type MotionComponentInput,
  type MotionScreenInput,
} from "./motion.js";
import type { TokensFile } from "./schema.js";

describe("motion and interaction rules", () => {
  const motionTokens: TokensFile = {
    motion: {
      duration: {
        base: { $value: "200ms" },
        fast: { $value: "100ms" },
      },
      easing: {
        standard: { $value: [0.2, 0, 0, 1] },
      },
    },
  };

  const nonMotionTokens: TokensFile = {
    color: {
      text: {
        primary: { $value: "#111827" },
      },
    },
  };

  describe("cssOf", () => {
    it("extracts text from style elements", () => {
      const html = `<style>.btn { color: red; }</style><div>Hello</div>`;
      expect(cssOf(html)).toBe(".btn { color: red; }");
    });

    it("extracts text from style attributes", () => {
      const html = `<div style="display: flex; gap: 8px;"><button style="color: blue;">Click</button></div>`;
      expect(cssOf(html)).toBe("display: flex; gap: 8px;\ncolor: blue;");
    });

    it("concatenates style elements and style attributes", () => {
      const html = `
        <style>.card { padding: 16px; }</style>
        <div style="margin: 8px;">Card</div>
        <style>.card:hover { opacity: 0.9; }</style>
      `;
      expect(cssOf(html)).toBe(
        ".card { padding: 16px; }\n.card:hover { opacity: 0.9; }\nmargin: 8px;"
      );
    });

    it("returns empty string when no style elements or attributes exist", () => {
      const html = `<div><p>Simple text without styles</p></div>`;
      expect(cssOf(html)).toBe("");
    });
  });

  describe("focus-style (error)", () => {
    it("fires error on component with link and no focus rule", () => {
      const components: MotionComponentInput[] = [
        {
          id: "nav-link",
          html: `<a href="/about">About</a><style>a { color: blue; }</style>`,
        },
      ];
      const issues = validateMotion(components, [], null);
      const focusIssues = issues.filter((i) => i.rule === "focus-style");
      expect(focusIssues).toHaveLength(1);
      const issue = focusIssues[0];
      expect(issue).toBeDefined();
      expect(issue?.severity).toBe("error");
      expect(issue?.path).toBe("components.nav-link");
      expect(issue?.fix).toBe(
        "add a :focus-visible rule with a visible outline or ring from the tokens"
      );
    });

    it("fires error on component with button and no focus rule", () => {
      const components: MotionComponentInput[] = [
        {
          id: "submit-btn",
          html: `<button type="submit">Send</button><style>button { padding: 8px; }</style>`,
        },
      ];
      const issues = validateMotion(components, [], null);
      const focusIssues = issues.filter((i) => i.rule === "focus-style");
      expect(focusIssues).toHaveLength(1);
      expect(focusIssues[0]?.path).toBe("components.submit-btn");
      expect(focusIssues[0]?.severity).toBe("error");
    });

    it("fires error on component with role=button and no focus rule", () => {
      const components: MotionComponentInput[] = [
        {
          id: "custom-btn",
          html: `<div role="button" tabindex="0">Press</div>`,
        },
      ];
      const issues = validateMotion(components, [], null);
      const focusIssues = issues.filter((i) => i.rule === "focus-style");
      expect(focusIssues).toHaveLength(1);
      expect(focusIssues[0]?.path).toBe("components.custom-btn");
    });

    it("treats :focus-within as a focus rule", () => {
      const components: MotionComponentInput[] = [
        {
          id: "container-btn",
          html: `
            <style>.container:focus-within { background: yellow; }</style>
            <div class="container"><button>Action</button></div>
          `,
        },
      ];
      const issues = validateMotion(components, [], null);
      const focusIssues = issues.filter((i) => i.rule === "focus-style");
      expect(focusIssues).toHaveLength(0);
    });

    it("stays silent when component contains :focus-visible rule", () => {
      const components: MotionComponentInput[] = [
        {
          id: "accessible-btn",
          html: `
            <style>
              button:focus-visible { outline: 2px solid var(--color-focus); }
              button:hover { opacity: 0.8; }
            </style>
            <button>Click</button>
          `,
        },
      ];
      const issues = validateMotion(components, [], null);
      const focusIssues = issues.filter((i) => i.rule === "focus-style");
      expect(focusIssues).toHaveLength(0);
    });

    it("stays silent when component contains :focus rule", () => {
      const components: MotionComponentInput[] = [
        {
          id: "accessible-link",
          html: `
            <style>
              a:focus { outline: 2px solid var(--color-focus); }
              a:hover { text-decoration: underline; }
            </style>
            <a href="/docs">Docs</a>
          `,
        },
      ];
      const issues = validateMotion(components, [], null);
      const focusIssues = issues.filter((i) => i.rule === "focus-style");
      expect(focusIssues).toHaveLength(0);
    });

    it("stays silent when element has no interactive targets", () => {
      const components: MotionComponentInput[] = [
        {
          id: "text-block",
          html: `<p>Just informational text</p><a name="section-top">Anchor without href</a>`,
        },
      ];
      const issues = validateMotion(components, [], null);
      const focusIssues = issues.filter((i) => i.rule === "focus-style");
      expect(focusIssues).toHaveLength(0);
    });

    it("screen gets focus rules from a listed component's CSS", () => {
      const components: MotionComponentInput[] = [
        {
          id: "btn-comp",
          html: `
            <style>
              button:focus-visible { outline: 2px solid var(--color-focus); }
              button:hover { opacity: 0.8; }
            </style>
            <button class="btn">Button</button>
          `,
        },
      ];
      const screens: MotionScreenInput[] = [
        {
          id: "dashboard",
          html: `<div class="dash"><button class="btn">Refresh</button></div>`,
          components: ["btn-comp"],
          marketing: false,
        },
      ];
      const issues = validateMotion(components, screens, null);
      const screenFocusIssues = issues.filter(
        (i) => i.rule === "focus-style" && i.path === "screens.dashboard"
      );
      expect(screenFocusIssues).toHaveLength(0);
    });

    it("fires error on screen when neither screen nor listed components provide focus rule", () => {
      const screens: MotionScreenInput[] = [
        {
          id: "landing",
          html: `<nav><a href="/signup">Sign Up</a></nav>`,
          components: [],
          marketing: false,
        },
      ];
      const issues = validateMotion([], screens, null);
      const screenFocusIssues = issues.filter(
        (i) => i.rule === "focus-style" && i.path === "screens.landing"
      );
      expect(screenFocusIssues).toHaveLength(1);
      expect(screenFocusIssues[0]?.severity).toBe("error");
    });
  });

  describe("hover-style (warning)", () => {
    it("fires warning on component with button and no hover rule", () => {
      const components: MotionComponentInput[] = [
        {
          id: "save-btn",
          html: `
            <style>button:focus-visible { outline: 2px solid blue; }</style>
            <button>Save</button>
          `,
        },
      ];
      const issues = validateMotion(components, [], null);
      const hoverIssues = issues.filter((i) => i.rule === "hover-style");
      expect(hoverIssues).toHaveLength(1);
      const issue = hoverIssues[0];
      expect(issue).toBeDefined();
      expect(issue?.severity).toBe("warning");
      expect(issue?.path).toBe("components.save-btn");
      expect(issue?.fix).toBe("add a :hover rule");
    });

    it("fires warning on component with link and no hover rule", () => {
      const components: MotionComponentInput[] = [
        {
          id: "home-link",
          html: `
            <style>a:focus { outline: 2px solid blue; }</style>
            <a href="/">Home</a>
          `,
        },
      ];
      const issues = validateMotion(components, [], null);
      const hoverIssues = issues.filter((i) => i.rule === "hover-style");
      expect(hoverIssues).toHaveLength(1);
      expect(hoverIssues[0]?.path).toBe("components.home-link");
    });

    it("stays silent when :hover rule is present", () => {
      const components: MotionComponentInput[] = [
        {
          id: "icon-btn",
          html: `
            <style>
              .btn:focus-visible { outline: 2px solid blue; }
              .btn:hover { background: #f3f4f6; }
            </style>
            <button class="btn">Close</button>
          `,
        },
      ];
      const issues = validateMotion(components, [], null);
      const hoverIssues = issues.filter((i) => i.rule === "hover-style");
      expect(hoverIssues).toHaveLength(0);
    });

    it("screen gets hover rules from a listed component's CSS", () => {
      const components: MotionComponentInput[] = [
        {
          id: "btn-comp",
          html: `
            <style>
              button:focus-visible { outline: 2px solid blue; }
              button:hover { background: #374151; }
            </style>
            <button>Shared Button</button>
          `,
        },
      ];
      const screens: MotionScreenInput[] = [
        {
          id: "settings",
          html: `<div><button>Save Changes</button></div>`,
          components: ["btn-comp"],
          marketing: false,
        },
      ];
      const issues = validateMotion(components, screens, null);
      const screenHoverIssues = issues.filter(
        (i) => i.rule === "hover-style" && i.path === "screens.settings"
      );
      expect(screenHoverIssues).toHaveLength(0);
    });
  });

  describe("reduced-motion (error)", () => {
    it("fires error when animation is declared without prefers-reduced-motion block", () => {
      const components: MotionComponentInput[] = [
        {
          id: "spinner",
          html: `<div style="animation: spin 1s linear infinite;"></div>`,
        },
      ];
      const issues = validateMotion(components, [], null);
      const reducedMotionIssues = issues.filter(
        (i) => i.rule === "reduced-motion"
      );
      expect(reducedMotionIssues).toHaveLength(1);
      const issue = reducedMotionIssues[0];
      expect(issue).toBeDefined();
      expect(issue?.severity).toBe("error");
      expect(issue?.path).toBe("components.spinner");
      expect(issue?.fix).toBe(
        "add a style element with an @media (prefers-reduced-motion: reduce) block that turns it off (with !important, since inline styles win)"
      );
    });

    it("gives standard fix text when movement comes from style element", () => {
      const components: MotionComponentInput[] = [
        {
          id: "style-el-spinner",
          html: `<style>.spin { animation: spin var(--motion-duration-base); }</style><div class="spin"></div>`,
        },
      ];
      const issues = validateMotion(components, [], null);
      const reducedMotionIssues = issues.filter(
        (i) => i.rule === "reduced-motion"
      );
      expect(reducedMotionIssues).toHaveLength(1);
      expect(reducedMotionIssues[0]?.fix).toBe(
        "add an @media (prefers-reduced-motion: reduce) block that turns movement off"
      );
    });

    it("fires error when animation-name is declared without prefers-reduced-motion block", () => {
      const components: MotionComponentInput[] = [
        {
          id: "fader",
          html: `<style>.fade { animation-name: fadeIn; }</style><div class="fade"></div>`,
        },
      ];
      const issues = validateMotion(components, [], null);
      const reducedMotionIssues = issues.filter(
        (i) => i.rule === "reduced-motion"
      );
      expect(reducedMotionIssues).toHaveLength(1);
    });

    it("fires error when @keyframes is declared without prefers-reduced-motion block", () => {
      const components: MotionComponentInput[] = [
        {
          id: "pulse",
          html: `<style>@keyframes pulse { 0% { opacity: 0; } 100% { opacity: 1; } }</style>`,
        },
      ];
      const issues = validateMotion(components, [], null);
      const reducedMotionIssues = issues.filter(
        (i) => i.rule === "reduced-motion"
      );
      expect(reducedMotionIssues).toHaveLength(1);
    });

    it("fires error when transition other than none is declared without prefers-reduced-motion block", () => {
      const components: MotionComponentInput[] = [
        {
          id: "drawer",
          html: `<div style="transition: transform var(--motion-duration-base) var(--motion-easing-standard);"></div>`,
        },
      ];
      const issues = validateMotion(components, [], null);
      const reducedMotionIssues = issues.filter(
        (i) => i.rule === "reduced-motion"
      );
      expect(reducedMotionIssues).toHaveLength(1);
    });

    it("transition: none does not need reduced-motion", () => {
      const components: MotionComponentInput[] = [
        {
          id: "static-item",
          html: `<div style="transition: none;">Static item</div>`,
        },
      ];
      const issues = validateMotion(components, [], null);
      const reducedMotionIssues = issues.filter(
        (i) => i.rule === "reduced-motion"
      );
      expect(reducedMotionIssues).toHaveLength(0);
    });

    it("a background-color transition gives no reduced-motion issue", () => {
      const components: MotionComponentInput[] = [
        {
          id: "color-btn",
          html: `
            <style>
              .btn { transition: background-color var(--motion-duration-base) var(--motion-easing-standard); }
            </style>
            <div class="btn">Button</div>
          `,
        },
      ];
      const issues = validateMotion(components, [], null);
      const reducedMotionIssues = issues.filter(
        (i) => i.rule === "reduced-motion"
      );
      expect(reducedMotionIssues).toHaveLength(0);
    });

    it("a transform transition does", () => {
      const components: MotionComponentInput[] = [
        {
          id: "transform-card",
          html: `
            <style>
              .card { transition: transform var(--motion-duration-base) var(--motion-easing-standard); }
            </style>
            <div class="card">Card</div>
          `,
        },
      ];
      const issues = validateMotion(components, [], null);
      const reducedMotionIssues = issues.filter(
        (i) => i.rule === "reduced-motion"
      );
      expect(reducedMotionIssues).toHaveLength(1);
      expect(reducedMotionIssues[0]?.path).toBe("components.transform-card");
      expect(reducedMotionIssues[0]?.severity).toBe("error");
    });

    it("transition: all does", () => {
      const components: MotionComponentInput[] = [
        {
          id: "all-card",
          html: `
            <style>
              .card { transition: all var(--motion-duration-base) var(--motion-easing-standard); }
            </style>
            <div class="card">Card</div>
          `,
        },
      ];
      const issues = validateMotion(components, [], null);
      const reducedMotionIssues = issues.filter(
        (i) => i.rule === "reduced-motion"
      );
      expect(reducedMotionIssues).toHaveLength(1);
      expect(reducedMotionIssues[0]?.path).toBe("components.all-card");
      expect(reducedMotionIssues[0]?.severity).toBe("error");
    });

    it("a transition shorthand with two properties where one is transform does", () => {
      const components: MotionComponentInput[] = [
        {
          id: "multi-transition",
          html: `
            <style>
              .box {
                transition: opacity var(--motion-duration-fast) var(--motion-easing-standard),
                            transform var(--motion-duration-base) var(--motion-easing-standard);
              }
            </style>
            <div class="box">Box</div>
          `,
        },
      ];
      const issues = validateMotion(components, [], null);
      const reducedMotionIssues = issues.filter(
        (i) => i.rule === "reduced-motion"
      );
      expect(reducedMotionIssues).toHaveLength(1);
      expect(reducedMotionIssues[0]?.path).toBe("components.multi-transition");
      expect(reducedMotionIssues[0]?.severity).toBe("error");
    });

    it("stays silent when @media (prefers-reduced-motion: reduce) block is present", () => {
      const components: MotionComponentInput[] = [
        {
          id: "animated-card",
          html: `
            <style>
              .card { transition: transform var(--motion-duration-base); }
              @media (prefers-reduced-motion: reduce) {
                .card { transition: none; }
              }
            </style>
            <div class="card">Card</div>
          `,
        },
      ];
      const issues = validateMotion(components, [], null);
      const reducedMotionIssues = issues.filter(
        (i) => i.rule === "reduced-motion"
      );
      expect(reducedMotionIssues).toHaveLength(0);
    });

    it("screen satisfies reduced-motion if a listed component provides prefers-reduced-motion block", () => {
      const components: MotionComponentInput[] = [
        {
          id: "motion-reset",
          html: `
            <style>
              @media (prefers-reduced-motion: reduce) {
                * { animation: none !important; transition: none !important; }
              }
            </style>
          `,
        },
      ];
      const screens: MotionScreenInput[] = [
        {
          id: "hero-screen",
          html: `<div style="animation: heroIn var(--motion-duration-base);">Hero</div>`,
          components: ["motion-reset"],
          marketing: false,
        },
      ];
      const issues = validateMotion(components, screens, null);
      const screenReducedIssues = issues.filter(
        (i) => i.rule === "reduced-motion" && i.path === "screens.hero-screen"
      );
      expect(screenReducedIssues).toHaveLength(0);
    });

    it("stays silent when bare @media (prefers-reduced-motion) block is present", () => {
      const components: MotionComponentInput[] = [
        {
          id: "bare-reduced",
          html: `
            <style>
              .card { transition: transform var(--motion-duration-base); }
              @media (prefers-reduced-motion) {
                .card { transition: none; }
              }
            </style>
            <div class="card">Card</div>
          `,
        },
      ];
      const issues = validateMotion(components, [], null);
      const reducedMotionIssues = issues.filter(
        (i) => i.rule === "reduced-motion"
      );
      expect(reducedMotionIssues).toHaveLength(0);
    });

    it("stays silent when movement is written only inside @media (prefers-reduced-motion: no-preference)", () => {
      const components: MotionComponentInput[] = [
        {
          id: "opt-in-comp",
          html: `
            <style>
              @media (prefers-reduced-motion: no-preference) {
                .card { transition: transform var(--motion-duration-base); }
              }
            </style>
            <div class="card">Card</div>
          `,
        },
      ];
      const issues = validateMotion(components, [], null);
      const reducedMotionIssues = issues.filter(
        (i) => i.rule === "reduced-motion"
      );
      expect(reducedMotionIssues).toHaveLength(0);
    });

    it("fires error when movement is declared outside no-preference even if a no-preference block exists", () => {
      const components: MotionComponentInput[] = [
        {
          id: "mixed-movement",
          html: `
            <style>
              .always { transition: transform var(--motion-duration-base); }
              @media (prefers-reduced-motion: no-preference) {
                .opt { animation: float var(--motion-duration-base); }
              }
            </style>
            <div class="always">Always</div>
          `,
        },
      ];
      const issues = validateMotion(components, [], null);
      const reducedMotionIssues = issues.filter(
        (i) => i.rule === "reduced-motion"
      );
      expect(reducedMotionIssues).toHaveLength(1);
    });
  });

  describe("raw-motion (warning)", () => {
    it("fires warning for literal ms and s durations", () => {
      const components: MotionComponentInput[] = [
        {
          id: "raw-comp",
          html: `
            <style>
              .a { transition: opacity 200ms ease; }
              .b { animation-duration: 0.5s; }
            </style>
          `,
        },
      ];
      const issues = validateMotion(components, [], null);
      const rawIssues = issues.filter((i) => i.rule === "raw-motion");
      expect(rawIssues).toHaveLength(2);
      expect(rawIssues[0]?.severity).toBe("warning");
      expect(rawIssues[0]?.path).toBe("components.raw-comp");
      expect(rawIssues[0]?.fix).toBe(
        "use var(--motion-duration-...) and var(--motion-easing-...)"
      );
    });

    it("fires warning for literal easing keywords and cubic-bezier", () => {
      const components: MotionComponentInput[] = [
        {
          id: "easing-comp",
          html: `
            <style>
              .c { transition-timing-function: ease-in-out; }
              .d { transition-timing-function: cubic-bezier(0.25, 0.1, 0.25, 1); }
            </style>
          `,
        },
      ];
      const issues = validateMotion(components, [], null);
      const rawIssues = issues.filter((i) => i.rule === "raw-motion");
      expect(rawIssues).toHaveLength(2);
    });

    it("raw-motion silent for var(--motion-duration-base) var(--motion-easing-standard)", () => {
      const components: MotionComponentInput[] = [
        {
          id: "tokenized-comp",
          html: `
            <style>
              .good {
                transition: transform var(--motion-duration-base) var(--motion-easing-standard);
                animation: fade var(--motion-duration-fast) var(--motion-easing-standard);
              }
              @media (prefers-reduced-motion: reduce) {
                .good { transition: none; animation: none; }
              }
            </style>
          `,
        },
      ];
      const issues = validateMotion(components, [], null);
      const rawIssues = issues.filter((i) => i.rule === "raw-motion");
      expect(rawIssues).toHaveLength(0);
    });

    it("raw-motion silent for transition: none", () => {
      const components: MotionComponentInput[] = [
        {
          id: "none-comp",
          html: `<div style="transition: none;">Text</div>`,
        },
      ];
      const issues = validateMotion(components, [], null);
      const rawIssues = issues.filter((i) => i.rule === "raw-motion");
      expect(rawIssues).toHaveLength(0);
    });

    it("produces one issue per declaration even if duration and easing are both literals", () => {
      const components: MotionComponentInput[] = [
        {
          id: "single-decl",
          html: `<div style="transition: transform 300ms ease-out;">Item</div>`,
        },
      ];
      const issues = validateMotion(components, [], null);
      const rawIssues = issues.filter((i) => i.rule === "raw-motion");
      expect(rawIssues).toHaveLength(1);
    });

    it("fires warning on screen when screen has raw motion in style attribute or element", () => {
      const screens: MotionScreenInput[] = [
        {
          id: "promo",
          html: `<div style="transition: opacity 150ms linear;">Promo</div>`,
          components: [],
          marketing: false,
        },
      ];
      const issues = validateMotion([], screens, null);
      const rawIssues = issues.filter(
        (i) => i.rule === "raw-motion" && i.path === "screens.promo"
      );
      expect(rawIssues).toHaveLength(1);
    });

    it("skips declarations inside any prefers-reduced-motion media block", () => {
      const components: MotionComponentInput[] = [
        {
          id: "reduced-raw",
          html: `
            <style>
              .card {
                transition: transform var(--motion-duration-base) var(--motion-easing-standard);
              }
              @media (prefers-reduced-motion: reduce) {
                .card {
                  transition-duration: 200ms;
                  transition-timing-function: ease;
                }
              }
              @media (prefers-reduced-motion: no-preference) {
                .card {
                  animation: float 500ms ease-in-out;
                }
              }
            </style>
            <div class="card">Card</div>
          `,
        },
      ];
      const issues = validateMotion(components, [], null);
      const rawIssues = issues.filter((i) => i.rule === "raw-motion");
      expect(rawIssues).toHaveLength(0);
    });

    it("treats 0s, 0ms, and 0.01ms (and values below 0.02ms) as resets, not raw durations", () => {
      const components: MotionComponentInput[] = [
        {
          id: "reset-durations",
          html: `
            <style>
              .a { transition-duration: 0s; }
              .b { animation-duration: 0ms; }
              .c { transition-duration: 0.01ms; }
              .d { animation-duration: 0.005ms; }
            </style>
            <div class="a">Reset</div>
          `,
        },
      ];
      const issues = validateMotion(components, [], null);
      const rawIssues = issues.filter((i) => i.rule === "raw-motion");
      expect(rawIssues).toHaveLength(0);
    });

    it("still warns for durations at or above 0.02ms", () => {
      const components: MotionComponentInput[] = [
        {
          id: "borderline-duration",
          html: `
            <style>
              .a { transition-duration: 0.02ms; }
            </style>
          `,
        },
      ];
      const issues = validateMotion(components, [], null);
      const rawIssues = issues.filter((i) => i.rule === "raw-motion");
      expect(rawIssues).toHaveLength(1);
    });
  });

  describe("moments (warning, marketing screens only)", () => {
    it("fires warning when marketing screen has 0 data-moment elements", () => {
      const screens: MotionScreenInput[] = [
        {
          id: "landing-zero",
          html: `<div data-section="hero"><h1>Title</h1></div>`,
          components: [],
          marketing: true,
        },
      ];
      const issues = validateMotion([], screens, motionTokens);
      const momentIssues = issues.filter((i) => i.rule === "moments");
      expect(momentIssues).toHaveLength(1);
      const issue = momentIssues[0];
      expect(issue).toBeDefined();
      expect(issue?.severity).toBe("warning");
      expect(issue?.path).toBe("screens.landing-zero");
      expect(issue?.fix).toBe("add one or two moments drawn from the brief");
    });

    it("stays silent when marketing screen has 1 or 2 data-moment elements", () => {
      const screens: MotionScreenInput[] = [
        {
          id: "landing-one",
          html: `
            <div data-section="hero">
              <h1 data-entrance="fade">Title</h1>
              <div data-moment="demo">Live Demo</div>
            </div>
          `,
          components: [],
          marketing: true,
        },
        {
          id: "landing-two",
          html: `
            <div data-section="hero">
              <h1 data-entrance="fade">Title</h1>
              <div data-moment="demo">Live Demo</div>
              <div data-moment="stats">Counter</div>
            </div>
          `,
          components: [],
          marketing: true,
        },
      ];
      const issues = validateMotion([], screens, motionTokens);
      const momentIssues = issues.filter((i) => i.rule === "moments");
      expect(momentIssues).toHaveLength(0);
    });

    it("fires warning when marketing screen has 3 or more data-moment elements", () => {
      const screens: MotionScreenInput[] = [
        {
          id: "landing-three",
          html: `
            <div data-section="hero"><h1 data-entrance="fade">Title</h1></div>
            <div data-moment="one">1</div>
            <div data-moment="two">2</div>
            <div data-moment="three">3</div>
          `,
          components: [],
          marketing: true,
        },
      ];
      const issues = validateMotion([], screens, motionTokens);
      const momentIssues = issues.filter((i) => i.rule === "moments");
      expect(momentIssues).toHaveLength(1);
      expect(momentIssues[0]?.fix).toBe("keep the best two");
    });

    it("non-marketing screens skip moments rule", () => {
      const screens: MotionScreenInput[] = [
        {
          id: "app-dashboard",
          html: `<div class="content"><p>No moments here</p></div>`,
          components: [],
          marketing: false,
        },
        {
          id: "app-excess",
          html: `
            <div data-moment="1">1</div>
            <div data-moment="2">2</div>
            <div data-moment="3">3</div>
          `,
          components: [],
          marketing: false,
        },
      ];
      const issues = validateMotion([], screens, motionTokens);
      const momentIssues = issues.filter((i) => i.rule === "moments");
      expect(momentIssues).toHaveLength(0);
    });
  });

  describe("hero-entrance (warning, marketing screens only)", () => {
    it("fires warning when hero section has no data-entrance element", () => {
      const screens: MotionScreenInput[] = [
        {
          id: "home-no-entrance",
          html: `
            <div data-section="hero">
              <h1>Welcome to the product</h1>
            </div>
            <div data-moment="one">Moment</div>
          `,
          components: [],
          marketing: true,
        },
      ];
      const issues = validateMotion([], screens, motionTokens);
      const entranceIssues = issues.filter((i) => i.rule === "hero-entrance");
      expect(entranceIssues).toHaveLength(1);
      const issue = entranceIssues[0];
      expect(issue).toBeDefined();
      expect(issue?.severity).toBe("warning");
      expect(issue?.path).toBe("screens.home-no-entrance");
      expect(issue?.fix).toBe("add a data-entrance element inside the hero section");
    });

    it("stays silent when hero section contains a data-entrance element", () => {
      const screens: MotionScreenInput[] = [
        {
          id: "home-with-entrance",
          html: `
            <div data-section="hero">
              <h1 data-entrance="slide-up">Welcome</h1>
            </div>
            <div data-moment="one">Moment</div>
          `,
          components: [],
          marketing: true,
        },
      ];
      const issues = validateMotion([], screens, motionTokens);
      const entranceIssues = issues.filter((i) => i.rule === "hero-entrance");
      expect(entranceIssues).toHaveLength(0);
    });

    it("stays silent when hero section itself has data-entrance attribute", () => {
      const screens: MotionScreenInput[] = [
        {
          id: "home-section-entrance",
          html: `
            <section data-section="hero" data-entrance="fade-in">
              <h1>Welcome</h1>
            </section>
            <div data-moment="one">Moment</div>
          `,
          components: [],
          marketing: true,
        },
      ];
      const issues = validateMotion([], screens, motionTokens);
      const entranceIssues = issues.filter((i) => i.rule === "hero-entrance");
      expect(entranceIssues).toHaveLength(0);
    });

    it("stays silent when screen has no hero section", () => {
      const screens: MotionScreenInput[] = [
        {
          id: "features-page",
          html: `
            <div data-section="features">
              <h2>Features</h2>
            </div>
            <div data-moment="one">Moment</div>
          `,
          components: [],
          marketing: true,
        },
      ];
      const issues = validateMotion([], screens, motionTokens);
      const entranceIssues = issues.filter((i) => i.rule === "hero-entrance");
      expect(entranceIssues).toHaveLength(0);
    });

    it("non-marketing screens skip hero-entrance rule", () => {
      const screens: MotionScreenInput[] = [
        {
          id: "admin-hero",
          html: `<div data-section="hero"><h1>Admin Panel</h1></div>`,
          components: [],
          marketing: false,
        },
      ];
      const issues = validateMotion([], screens, motionTokens);
      const entranceIssues = issues.filter((i) => i.rule === "hero-entrance");
      expect(entranceIssues).toHaveLength(0);
    });
  });

  describe("motion-tokens (warning, marketing screens only)", () => {
    it("fires warning when marketing screen has data-moment but tokens is null", () => {
      const screens: MotionScreenInput[] = [
        {
          id: "marketing-screen",
          html: `<div data-moment="interactive">Demo</div>`,
          components: [],
          marketing: true,
        },
      ];
      const issues = validateMotion([], screens, null);
      const tokenIssues = issues.filter((i) => i.rule === "motion-tokens");
      expect(tokenIssues).toHaveLength(1);
      const issue = tokenIssues[0];
      expect(issue).toBeDefined();
      expect(issue?.severity).toBe("warning");
      expect(issue?.path).toBe("screens.marketing-screen");
      expect(issue?.fix).toBe("add motion tokens under motion.*");
    });

    it("fires warning when marketing screen has data-entrance but tokens has no motion.* paths", () => {
      const screens: MotionScreenInput[] = [
        {
          id: "marketing-screen",
          html: `
            <div data-section="hero">
              <h1 data-entrance="fade">Heading</h1>
            </div>
            <div data-moment="demo">Demo</div>
          `,
          components: [],
          marketing: true,
        },
      ];
      const issues = validateMotion([], screens, nonMotionTokens);
      const tokenIssues = issues.filter((i) => i.rule === "motion-tokens");
      expect(tokenIssues).toHaveLength(1);
    });

    it("stays silent when tokens has paths starting with motion", () => {
      const screens: MotionScreenInput[] = [
        {
          id: "marketing-screen",
          html: `
            <div data-section="hero">
              <h1 data-entrance="fade">Heading</h1>
            </div>
            <div data-moment="demo">Demo</div>
          `,
          components: [],
          marketing: true,
        },
      ];
      const issues = validateMotion([], screens, motionTokens);
      const tokenIssues = issues.filter((i) => i.rule === "motion-tokens");
      expect(tokenIssues).toHaveLength(0);
    });

    it("stays silent when screen has neither data-moment nor data-entrance", () => {
      const screens: MotionScreenInput[] = [
        {
          id: "plain-screen",
          html: `<div><p>Simple content</p></div>`,
          components: [],
          marketing: true,
        },
      ];
      const issues = validateMotion([], screens, null);
      const tokenIssues = issues.filter((i) => i.rule === "motion-tokens");
      expect(tokenIssues).toHaveLength(0);
    });

    it("non-marketing screens skip motion-tokens rule", () => {
      const screens: MotionScreenInput[] = [
        {
          id: "app-screen",
          html: `<div data-moment="chart" data-entrance="fade">Dashboard</div>`,
          components: [],
          marketing: false,
        },
      ];
      const issues = validateMotion([], screens, null);
      const tokenIssues = issues.filter((i) => i.rule === "motion-tokens");
      expect(tokenIssues).toHaveLength(0);
    });
  });
});
