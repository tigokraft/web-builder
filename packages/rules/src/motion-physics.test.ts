import { describe, it, expect } from "vitest";
import {
  SpringEasingValueSchema,
  motionPhysicsIssues,
  overshootPercent,
  parseEasing,
  parseMotionDeclarations,
  settleTime,
  springEasingCss,
  springFromDurationBounce,
  springFromStiffnessZeta,
  springPosition,
  springToLinear,
} from "./motion-physics.js";
import { resolveArtDirection } from "./art-direction.js";
import { validateMotion } from "./motion.js";

describe("motion-physics", () => {
  describe("spring formulas and overshoot", () => {
    it("SwiftUI smooth (T = 0.5, b = 0) has zeta 1, overshoot 0, and k near 157.9", () => {
      const spring = springFromDurationBounce(0.5, 0);
      expect(spring.mass).toBe(1);
      expect(spring.zeta).toBe(1);
      expect(spring.stiffness).toBeCloseTo(157.9137, 2);
      expect(spring.damping).toBeCloseTo(8 * Math.PI, 4);
      expect(overshootPercent(spring.zeta)).toBe(0);
    });

    it("SwiftUI snappy (T = 0.5, b = 0.15) has overshoot near 0.63%", () => {
      const spring = springFromDurationBounce(0.5, 0.15);
      expect(spring.zeta).toBeCloseTo(0.85, 6);
      expect(overshootPercent(spring.zeta)).toBeCloseTo(0.63, 2);
    });

    it("M3 expressive fast (k = 1400, zeta = 0.6) has overshoot near 9.48%", () => {
      const spring = springFromStiffnessZeta(1400, 0.6);
      expect(spring.mass).toBe(1);
      expect(spring.zeta).toBe(0.6);
      expect(overshootPercent(spring.zeta)).toBeCloseTo(9.48, 2);
    });
  });

  describe("springPosition and settleTime", () => {
    it("starts at 0 and converges to 1 across underdamped, critically damped, and overdamped cases", () => {
      const under = springFromStiffnessZeta(1400, 0.6);
      const critical = springFromStiffnessZeta(1400, 1);
      const over = springFromStiffnessZeta(1400, 1.8);

      for (const s of [under, critical, over]) {
        expect(springPosition(s, 0)).toBe(0);
        expect(springPosition(s, -0.1)).toBe(0);
        expect(springPosition(s, 5)).toBeCloseTo(1, 5);
      }

      // Critically damped and overdamped stay monotonic in [0, 1]
      for (const s of [critical, over]) {
        let prev = 0;
        for (let t = 0.01; t <= 1.0; t += 0.01) {
          const pos = springPosition(s, t);
          expect(pos).toBeGreaterThanOrEqual(prev);
          expect(pos).toBeLessThanOrEqual(1);
          prev = pos;
        }
      }

      // Underdamped peak matches overshootPercent
      const omega0 = Math.sqrt(under.stiffness / under.mass);
      const omegaD = omega0 * Math.sqrt(1 - under.zeta * under.zeta);
      const peakPos = springPosition(under, Math.PI / omegaD);
      expect(peakPos).toBeCloseTo(1 + overshootPercent(0.6) / 100, 4);
    });

    it("orders settle times by stiffness, duration, damping regime, and tolerance", () => {
      const fast = springFromStiffnessZeta(3800, 1);
      const med = springFromStiffnessZeta(1600, 1);
      const slow = springFromStiffnessZeta(800, 1);
      expect(settleTime(fast)).toBeLessThan(settleTime(med));
      expect(settleTime(med)).toBeLessThan(settleTime(slow));

      const shortSmooth = springFromDurationBounce(0.25, 0);
      const longSmooth = springFromDurationBounce(0.5, 0);
      expect(settleTime(shortSmooth)).toBeLessThan(settleTime(longSmooth));

      const over = springFromStiffnessZeta(1400, 2.0);
      const crit = springFromStiffnessZeta(1400, 1.0);
      const bouncy = springFromStiffnessZeta(1400, 0.6);
      const mild = springFromStiffnessZeta(1400, 0.9);
      expect(settleTime(crit)).toBeLessThan(settleTime(over));
      expect(settleTime(mild)).toBeLessThan(settleTime(bouncy));

      expect(settleTime(med, 0.001)).toBeGreaterThan(settleTime(med, 0.01));
    });
  });

  describe("springToLinear", () => {
    it("compiles critically damped spring starting at 0, ending at 1, monotonically, within maxPoints", () => {
      const smooth = springFromDurationBounce(0.5, 0);
      const result = springToLinear(smooth);

      expect(result.css.startsWith("linear(0, ")).toBe(true);
      expect(result.css.endsWith(", 1)")).toBe(true);
      expect(result.durationMs).toBe(Math.round(settleTime(smooth) * 1000));

      const parsed = parseEasing(result.css);
      expect(parsed.kind).toBe("linear-function");
      if (parsed.kind === "linear-function") {
        expect(parsed.values.length).toBeLessThanOrEqual(40);
        expect(parsed.values[0]).toBe(0);
        expect(parsed.values[parsed.values.length - 1]).toBe(1);
        expect(parsed.overshoots).toBe(false);
        for (let i = 1; i < parsed.values.length; i++) {
          expect(parsed.values[i]!).toBeGreaterThanOrEqual(parsed.values[i - 1]!);
        }
      }
    });

    it("exceeds 1 for zeta 0.6 and respects custom maxPoints", () => {
      const expressive = springFromStiffnessZeta(1400, 0.6);
      const result = springToLinear(expressive, { maxPoints: 12 });

      const parsed = parseEasing(result.css);
      expect(parsed.kind).toBe("linear-function");
      if (parsed.kind === "linear-function") {
        expect(parsed.values.length).toBeLessThanOrEqual(12);
        expect(parsed.overshoots).toBe(true);
        expect(Math.max(...parsed.values)).toBeGreaterThan(1.05);
      }
    });

    it("validates SpringEasingValueSchema and compiles via springEasingCss", () => {
      const durBounce = SpringEasingValueSchema.parse({
        type: "spring",
        duration: 0.5,
        bounce: 0.15,
      });
      const stiffZeta = SpringEasingValueSchema.parse({
        type: "spring",
        stiffness: 1400,
        zeta: 0.6,
      });

      expect(springEasingCss(durBounce)).toMatch(/^linear\(0, .*, 1\)$/);
      expect(springEasingCss(stiffZeta)).toMatch(/^linear\(0, .*, 1\)$/);
      expect(
        SpringEasingValueSchema.safeParse({
          type: "spring",
          duration: -0.5,
          bounce: 0.1,
        }).success
      ).toBe(false);
    });
  });

  describe("parseEasing", () => {
    it("parses cubic-bezier, linear(), keywords, steps, and unknown", () => {
      expect(parseEasing("cubic-bezier(0.2, 0, 0.38, 0.9)")).toEqual({
        kind: "cubic-bezier",
        points: [0.2, 0, 0.38, 0.9],
        overshoots: false,
      });
      expect(parseEasing("cubic-bezier(0.42, 1.67, 0.21, 0.9)")).toEqual({
        kind: "cubic-bezier",
        points: [0.42, 1.67, 0.21, 0.9],
        overshoots: true,
      });
      expect(parseEasing("cubic-bezier(0.2, -0.2, 0.5, 1)").overshoots).toBe(
        true
      );

      expect(parseEasing("linear(0, 0.5 50%, 1)")).toEqual({
        kind: "linear-function",
        values: [0, 0.5, 1],
        overshoots: false,
      });
      expect(parseEasing("linear(0, 1.0948 35%, 1)").overshoots).toBe(true);

      for (const kw of [
        "linear",
        "ease",
        "ease-in",
        "ease-out",
        "ease-in-out",
      ] as const) {
        expect(parseEasing(kw)).toEqual({
          kind: "keyword",
          keyword: kw,
          overshoots: false,
        });
      }

      expect(parseEasing("steps(4, end)")).toEqual({
        kind: "steps",
        overshoots: false,
      });
      expect(parseEasing("step-start")).toEqual({
        kind: "steps",
        overshoots: false,
      });

      expect(parseEasing("var(--motion-easing-standard)")).toEqual({
        kind: "unknown",
        overshoots: false,
      });
      expect(parseEasing("not-an-easing")).toEqual({
        kind: "unknown",
        overshoots: false,
      });
    });
  });

  describe("parseMotionDeclarations", () => {
    it("handles shorthands in any order, comma lists, s/ms units, all keyword, keyframes, @media, and reduced-motion exclusion", () => {
      const css = `
        .btn {
          transition: 0.2s ease-out opacity 40ms, 300ms transform cubic-bezier(0.42, 1.67, 0.21, 0.9);
        }
        .box {
          transition-property: all, background-color;
          transition-duration: 150ms, 0.25s;
          transition-timing-function: ease-in;
        }
        .hero {
          animation: infinite 1.2s linear pulse, 350ms 50ms ease-out slideUp;
        }
        @keyframes slideUp {
          from { opacity: 0; transform: translateY(16px); }
          to { opacity: 1; transform: translateY(0); }
        }
        @media (min-width: 768px) {
          .drawer { transition: transform 240ms cubic-bezier(0.2, 0, 0.38, 0.9); }
        }
        @media (prefers-reduced-motion: reduce) {
          .btn { transition: width 2000ms cubic-bezier(0.4, 2, 0.2, 1); }
        }
        @media (prefers-reduced-motion: no-preference) {
          .opt { animation: float 2000ms linear; }
        }
      `;

      const parsed = parseMotionDeclarations(css);

      expect(parsed.transitions).toHaveLength(5);
      expect(parsed.transitions[0]).toEqual({
        selector: ".btn",
        properties: ["opacity"],
        durationMs: 200,
        delayMs: 40,
        easing: { kind: "keyword", keyword: "ease-out", overshoots: false },
      });
      expect(parsed.transitions[1]).toEqual({
        selector: ".btn",
        properties: ["transform"],
        durationMs: 300,
        delayMs: 0,
        easing: {
          kind: "cubic-bezier",
          points: [0.42, 1.67, 0.21, 0.9],
          overshoots: true,
        },
      });
      expect(parsed.transitions[2]?.properties).toEqual(["all"]);
      expect(parsed.transitions[2]?.durationMs).toBe(150);
      expect(parsed.transitions[3]?.properties).toEqual(["background-color"]);
      expect(parsed.transitions[3]?.durationMs).toBe(250);
      expect(parsed.transitions[4]?.selector).toBe(".drawer");
      expect(parsed.transitions[4]?.durationMs).toBe(240);

      expect(parsed.animations).toHaveLength(2);
      expect(parsed.animations[0]).toMatchObject({
        selector: ".hero",
        name: "pulse",
        durationMs: 1200,
        iterationInfinite: true,
      });
      expect(parsed.animations[1]).toMatchObject({
        selector: ".hero",
        name: "slideUp",
        properties: ["opacity", "transform"],
        durationMs: 350,
        delayMs: 50,
        iterationInfinite: false,
      });
    });
  });

  describe("motionPhysicsIssues", () => {
    it("mot-effects-overshoot: errors on opacity/color overshoot, silent on non-overshooting effects", () => {
      const fail = motionPhysicsIssues({
        path: "components.card",
        css: `.card { transition: opacity 200ms cubic-bezier(0.4, 1.6, 0.2, 1); }`,
      });
      expect(fail.filter((i) => i.rule === "mot-effects-overshoot")).toHaveLength(1);
      expect(fail[0]?.severity).toBe("error");

      const pass = motionPhysicsIssues({
        path: "components.card",
        css: `
          .card { transition: opacity 150ms cubic-bezier(0.34, 0.8, 0.34, 1), transform 350ms cubic-bezier(0.42, 1.67, 0.21, 0.9); }
        `,
      });
      expect(pass.filter((i) => i.rule === "mot-effects-overshoot")).toHaveLength(0);
    });

    it("mot-layout-property and mot-transition-all: flags layout properties and transition all", () => {
      const fail = motionPhysicsIssues({
        path: "components.accordion",
        css: `
          .panel { transition: width 200ms ease, all 200ms ease; }
          @keyframes expand { from { height: 0; margin-top: 0; } to { height: 100px; margin-top: 8px; } }
        `,
      });
      const layoutIssues = fail.filter((i) => i.rule === "mot-layout-property");
      const allIssues = fail.filter((i) => i.rule === "mot-transition-all");
      expect(layoutIssues.length).toBeGreaterThanOrEqual(2);
      expect(layoutIssues[0]?.severity).toBe("error");
      expect(allIssues).toHaveLength(1);
      expect(allIssues[0]?.severity).toBe("warning");

      const pass = motionPhysicsIssues({
        path: "components.accordion",
        css: `
          .panel { transition: transform 200ms ease, opacity 200ms ease; }
          @keyframes fade { from { opacity: 0; } to { opacity: 1; } }
        `,
      });
      expect(pass.filter((i) => i.rule === "mot-layout-property")).toHaveLength(0);
      expect(pass.filter((i) => i.rule === "mot-transition-all")).toHaveLength(0);
    });

    it("mot-duration: enforces >1000ms cap and interactive 400ms warn / 500ms error", () => {
      const issues = motionPhysicsIssues({
        path: "components.controls",
        css: `
          .banner { transition: opacity 1200ms ease; }
          .spinner { animation: spin 2000ms linear infinite; }
          button { transition: transform 450ms ease; }
          a:hover { transition: opacity 600ms ease; }
          .btn:focus-visible { transition: opacity 200ms ease; }
        `,
      });
      const durIssues = issues.filter((i) => i.rule === "mot-duration");
      expect(durIssues).toHaveLength(3);
      expect(durIssues.map((i) => i.severity)).toEqual([
        "error",
        "warning",
        "error",
      ]);

      const pass = motionPhysicsIssues({
        path: "components.controls",
        css: `
          button { transition: transform 240ms ease; }
          a:hover { transition: opacity 150ms ease; }
          .card { transition: transform 600ms ease; }
        `,
      });
      expect(pass.filter((i) => i.rule === "mot-duration")).toHaveLength(0);
    });

    it("mot-exit-ratio: flags exit/enter ratios outside 0.50..0.75 (or resolved exitToEnterRatio) and names both selectors and durations", () => {
      const fail = motionPhysicsIssues({
        path: "components.modal",
        css: `
          .modal[data-state="open"] { transition: opacity 200ms ease; }
          .modal[data-state="closed"] { transition: opacity 200ms ease; }
        `,
      });
      const ratioIssues = fail.filter((i) => i.rule === "mot-exit-ratio");
      expect(ratioIssues).toHaveLength(1);
      expect(ratioIssues[0]?.severity).toBe("warning");
      expect(ratioIssues[0]?.message).toContain('.modal[data-state="open"]');
      expect(ratioIssues[0]?.message).toContain('.modal[data-state="closed"]');
      expect(ratioIssues[0]?.message).toContain("200ms");

      const pass = motionPhysicsIssues({
        path: "components.modal",
        css: `
          .dialog-entering { transition: opacity 200ms ease; }
          .dialog-leaving { transition: opacity 120ms ease; }
        `,
      });
      expect(pass.filter((i) => i.rule === "mot-exit-ratio")).toHaveLength(0);
    });

    it("mot-stagger: flags per-step delay outside 20..50ms or cumulative > 500ms", () => {
      const badStep = motionPhysicsIssues({
        path: "screens.list",
        css: `
          .item { transition: transform 200ms ease; }
          .item:nth-child(1) { transition-delay: 0ms; }
          .item:nth-child(2) { transition-delay: 80ms; }
        `,
      });
      expect(badStep.filter((i) => i.rule === "mot-stagger")).toHaveLength(1);

      const badCumulative = motionPhysicsIssues({
        path: "screens.list",
        css: `
          .item { transition: transform 300ms ease; }
          .item:nth-child(1) { transition-delay: 0ms; }
          .item:nth-child(2) { transition-delay: 40ms; }
          .item:nth-child(7) { transition-delay: 240ms; }
        `,
      });
      expect(
        badCumulative.filter((i) => i.rule === "mot-stagger")
      ).toHaveLength(1);

      const pass = motionPhysicsIssues({
        path: "screens.list",
        css: `
          .item { transition: transform 200ms ease; }
          .item:nth-child(1) { transition-delay: 0ms; }
          .item:nth-child(2) { transition-delay: 40ms; }
          .item:nth-child(3) { transition-delay: 80ms; }
        `,
      });
      expect(pass.filter((i) => i.rule === "mot-stagger")).toHaveLength(0);
    });

    it("mot-expressive-leak: flags overshooting spatial easings on dashboard/swiss/utilitarian or exceeding expressiveMomentsMax", () => {
      const dashboardFail = motionPhysicsIssues({
        path: "screens.app",
        profile: "dashboard",
        css: `.card { transition: transform 300ms cubic-bezier(0.42, 1.67, 0.21, 0.9); }`,
      });
      expect(
        dashboardFail.filter((i) => i.rule === "mot-expressive-leak")
      ).toHaveLength(1);

      const swissResolved = resolveArtDirection({
        version: 1,
        meta: { posture: "classical_swiss" },
      });
      const swissFail = motionPhysicsIssues({
        path: "screens.home",
        profile: "marketing",
        resolved: swissResolved,
        css: `.hero { transition: scale 300ms linear(0, 1.1 50%, 1); }`,
      });
      expect(
        swissFail.filter((i) => i.rule === "mot-expressive-leak")
      ).toHaveLength(1);

      const editorialResolved = resolveArtDirection({
        version: 1,
        meta: { posture: "editorial_print" },
      }); // expressiveMomentsMax: 1
      const tooManyAnimations = motionPhysicsIssues({
        path: "screens.editorial",
        profile: "marketing",
        resolved: editorialResolved,
        css: `
          @keyframes popA { from { transform: scale(0.9); } to { transform: scale(1); } }
          @keyframes popB { from { translate: 0 8px; } to { translate: 0 0; } }
          .a { animation: popA 300ms cubic-bezier(0.4, 1.5, 0.2, 1); }
          .b { animation: popB 300ms cubic-bezier(0.4, 1.5, 0.2, 1); }
        `,
      });
      expect(
        tooManyAnimations.filter((i) => i.rule === "mot-expressive-leak")
      ).toHaveLength(1);

      const expressiveResolved = resolveArtDirection({
        version: 1,
        meta: { posture: "expressive_consumer" },
      }); // expressiveMomentsMax: 2
      const pass = motionPhysicsIssues({
        path: "screens.consumer",
        profile: "marketing",
        resolved: expressiveResolved,
        css: `
          @keyframes popA { from { transform: scale(0.9); } to { transform: scale(1); } }
          .a { animation: popA 350ms cubic-bezier(0.42, 1.67, 0.21, 0.9); }
        `,
      });
      expect(
        pass.filter((i) => i.rule === "mot-expressive-leak")
      ).toHaveLength(0);
    });

    it("caps at 5 issues per rule and passes Carbon productive curves", () => {
      const capped = motionPhysicsIssues({
        path: "components.many",
        css: [1, 2, 3, 4, 5, 6, 7]
          .map((n) => `.c${n} { transition: all 150ms ease; }`)
          .join("\n"),
      });
      expect(capped.filter((i) => i.rule === "mot-transition-all")).toHaveLength(
        5
      );

      const swissResolved = resolveArtDirection({
        version: 1,
        meta: { posture: "classical_swiss" },
      });
      const carbonIssues = motionPhysicsIssues({
        path: "screens.carbon",
        profile: "dashboard",
        resolved: swissResolved,
        css: `
          button {
            transition: background-color 110ms cubic-bezier(0.2, 0, 0.38, 0.9),
                        transform 150ms cubic-bezier(0.2, 0, 0.38, 0.9);
          }
          .drawer-enter { transition: transform 240ms cubic-bezier(0, 0, 0.38, 0.9); }
          .drawer-exit { transition: transform 150ms cubic-bezier(0.2, 0, 1, 0.9); }
          @media (prefers-reduced-motion: reduce) {
            * { transition: none; }
          }
        `,
      });
      expect(carbonIssues).toHaveLength(0);
    });
  });

  describe("validateMotion integration", () => {
    it("includes motionPhysicsIssues for components and screens with profile and optional resolved art direction", () => {
      const utilitarian = resolveArtDirection({
        version: 1,
        meta: { posture: "utilitarian_dense" },
      });

      const issues = validateMotion(
        [
          {
            id: "bad-comp",
            html: `<style>.box { transition: width 200ms ease, opacity 200ms cubic-bezier(0.4, 1.6, 0.2, 1); }</style>`,
          },
        ],
        [
          {
            id: "dash-screen",
            html: `<style>.card { transition: transform 300ms linear(0, 1.1 50%, 1); }</style>`,
            components: [],
            marketing: false,
            profile: "dashboard",
          },
        ],
        null,
        utilitarian
      );

      expect(
        issues.some(
          (i) =>
            i.rule === "mot-layout-property" && i.path === "components.bad-comp"
        )
      ).toBe(true);
      expect(
        issues.some(
          (i) =>
            i.rule === "mot-effects-overshoot" &&
            i.path === "components.bad-comp"
        )
      ).toBe(true);
      expect(
        issues.some(
          (i) =>
            i.rule === "mot-expressive-leak" && i.path === "screens.dash-screen"
        )
      ).toBe(true);
    });
  });
});
