import { describe, expect, it } from "vitest";
import { motionFromWords } from "./motion-words.js";

describe("motionFromWords", () => {
  it("turns a snappy dropdown opening into a decelerate curve with a paired exit", () => {
    const s = motionFromWords({ words: "snappy dropdown open" });
    expect(s).toMatchObject({ feel: "snappy", role: "enter", size: "medium", durationMs: 200, exitDurationMs: 140 });
    expect(s.reference.id).toBe("fluent-2.curveDecelerateMax");
    expect(s.easing).toBe("cubic-bezier(0.1, 0.9, 0.2, 1)");
    expect(s.tokens["motion.easing.enter"]).toEqual({ $type: "cubicBezier", $value: [0.1, 0.9, 0.2, 1] });
    expect(s.tokens["motion.easing.exit"]).toEqual({ $type: "cubicBezier", $value: [0.3, 0, 1, 1] });
    expect(s.tokens["motion.duration.medium"]).toEqual({ $type: "duration", $value: "200ms" });
  });

  it("shortens exits to 0.7x", () => {
    const s = motionFromWords({ words: "calm drawer close" });
    expect(s).toMatchObject({ feel: "smooth", role: "exit", size: "large", durationMs: 320 });
    expect(s.reference.id).toBe("carbon.expressive-exit");
  });

  it("uses springs for bouncy words and reports settle time", () => {
    const s = motionFromWords({ words: "playful toggle", role: "move" });
    expect(s.feel).toBe("bouncy");
    expect(s.easing).toMatch(/^linear\(/);
    expect(s.tokens["motion.easing.standard"]).toEqual({
      $type: "spring",
      $value: { type: "spring", duration: 0.35, bounce: 0.15 },
    });
    expect(s.durationMs).toBeGreaterThan(200);
    expect(s.notes.join(" ")).toMatch(/mot-effects-overshoot/);
  });

  it("defaults to productive and says which words it knows", () => {
    const s = motionFromWords({ words: "tooltip" });
    expect(s.feel).toBe("productive");
    expect(s.reference.id).toBe("carbon.productive-standard");
    expect(s.notes[0]).toMatch(/No feel word/);
  });

  it("caps on-screen moves at 400ms", () => {
    const s = motionFromWords({ words: "dramatic page", role: "move" });
    expect(s.durationMs).toBe(400);
  });
});
