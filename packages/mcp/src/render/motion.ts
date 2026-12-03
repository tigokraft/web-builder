import type { RenderedAnimation } from "@design-agent/rules";

/**
 * In-page collector for animations running after load. Serialized into the
 * page by page.evaluate, so every helper lives inside the function. Run it
 * before settleAnimations, which finishes or cancels everything.
 */
export function collectRenderedAnimations(): RenderedAnimation[] {
  const MAX = 60;
  const TIMING_KEYS = new Set(["offset", "computedOffset", "easing", "composite"]);
  const out: RenderedAnimation[] = [];

  function kebab(name: string): string {
    if (name === "cssFloat") return "float";
    return name.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);
  }

  function labelOf(el: Element): string {
    const aria = el.getAttribute("aria-label");
    if (aria && aria.trim()) return `"${aria.trim().slice(0, 40)}"`;
    const text = (el.textContent ?? "").trim().replace(/\s+/g, " ");
    if (text) return `"${text.length > 40 ? `${text.slice(0, 39)}…` : text}"`;
    return `<${el.tagName.toLowerCase()}>`;
  }

  let animations: Animation[] = [];
  try {
    animations = typeof document.getAnimations === "function" ? document.getAnimations() : [];
  } catch {
    animations = [];
  }

  for (const anim of animations) {
    if (out.length >= MAX) break;
    if (anim.playState !== "running" && anim.playState !== "paused") continue;
    const effect = anim.effect;
    if (!(effect instanceof KeyframeEffect)) continue;
    const target = effect.target;
    if (!target) continue;
    try {
      if (target.closest("[data-design-agent-chrome]")) continue;
    } catch {
      continue;
    }

    let kind: RenderedAnimation["kind"] = "script";
    let name = anim.id || "";
    if (typeof CSSAnimation !== "undefined" && anim instanceof CSSAnimation) {
      kind = "css-animation";
      name = anim.animationName;
    } else if (typeof CSSTransition !== "undefined" && anim instanceof CSSTransition) {
      kind = "css-transition";
      name = anim.transitionProperty;
    }

    const properties = new Set<string>();
    try {
      for (const frame of effect.getKeyframes()) {
        for (const key of Object.keys(frame)) {
          if (!TIMING_KEYS.has(key)) properties.add(kebab(key));
        }
      }
    } catch {
      // keyframes unreadable; keep what the transition names
    }
    if (kind === "css-transition" && name) properties.add(name);

    const timing = effect.getTiming();
    const duration = typeof timing.duration === "number" ? timing.duration : 0;
    const iterations =
      typeof timing.iterations === "number" && Number.isFinite(timing.iterations) ? timing.iterations : null;
    const rect = target.getBoundingClientRect();
    const svg = target.closest("svg");
    const svgRect = svg ? svg.getBoundingClientRect() : null;
    const icon = svgRect !== null && svgRect.width <= 64 && svgRect.height <= 64;
    const svgChild = svg !== null && svg !== target;
    let loading = false;
    for (let el: Element | null = target; el && !loading; el = el.parentElement) {
      const role = el.getAttribute("role");
      const marker = `${el.getAttribute("class") ?? ""} ${el.id}`;
      loading =
        role === "progressbar" ||
        el.getAttribute("aria-busy") === "true" ||
        /spin|load|progress|busy|pending|refresh|sync|live|record/i.test(marker);
    }
    if (/spin|load|progress|refresh|sync|live/i.test(name)) loading = true;
    let transformBox: string | undefined;
    let transformOrigin: string | undefined;
    if (svgChild) {
      const cs = getComputedStyle(target);
      transformBox = cs.transformBox;
      transformOrigin = cs.transformOrigin;
    }

    out.push({
      kind,
      name,
      target: labelOf(target),
      width: rect.width,
      height: rect.height,
      durationMs: duration,
      delayMs: typeof timing.delay === "number" ? timing.delay : 0,
      iterations,
      easing: typeof timing.easing === "string" ? timing.easing : "linear",
      properties: [...properties],
      icon,
      loading,
      svgChild,
      ...(transformBox !== undefined ? { transformBox } : {}),
      ...(transformOrigin !== undefined ? { transformOrigin } : {}),
    });
  }
  return out;
}
