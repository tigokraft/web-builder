import type {
  UsabilityAction,
  UsabilityColumnTotal,
  UsabilityFindings,
  UsabilityLabelKind,
  UsabilityNumericCell,
} from "@design-agent/rules";

/**
 * In-page collector for rendered usability checks: field labels, checked
 * opt-ins, prose links, open dialogs, heading spacing, label text, action
 * placement, numeric table cells, target sizes, broken images and style
 * ratios. Serialized into the page by page.evaluate, so every helper and
 * constant lives inside the function. Elements inside
 * data-design-agent-chrome are harness chrome and never reported.
 */
export function collectUsabilityFindings(): UsabilityFindings {
  const MAX_ITEMS = 300;
  const MAX_TARGETS = 600;
  const SAMPLE = 40;
  const MIN_TARGET = 24;
  const FIELD_SKIP_TYPES = new Set([
    "hidden",
    "submit",
    "button",
    "reset",
    "image",
  ]);
  const TARGET_SELECTOR = [
    "a[href]",
    "button",
    "input:not([type=hidden])",
    "select",
    "textarea",
    "summary",
    "[role=button]",
    "[role=link]",
    "[role=checkbox]",
    "[role=radio]",
    "[role=switch]",
    "[role=tab]",
    "[role=menuitem]",
    "[role=option]",
  ].join(",");

  const findings: UsabilityFindings = {
    viewport: { width: window.innerWidth || 0, height: window.innerHeight || 0 },
    fields: [],
    checkedBoxes: [],
    proseLinks: [],
    modals: [],
    headings: [],
    labels: [],
    actions: [],
    numericCells: [],
    columns: [],
    smallTargets: [],
    brokenImages: [],
    runtimeErrors: [],
    elementCount: 0,
    inlineStyleCount: 0,
    absoluteCount: 0,
  };

  const root =
    document.querySelector<HTMLElement>("[data-design-agent-root]") ??
    document.body;
  if (!root) return findings;

  function collapse(raw: string | null | undefined): string {
    return (raw ?? "").replace(/\s+/g, " ").trim();
  }

  function sample(raw: string | null | undefined, max = SAMPLE): string {
    const text = collapse(raw);
    return text.length <= max ? text : `${text.slice(0, max - 1)}…`;
  }

  function isChrome(el: Element): boolean {
    return el.closest("[data-design-agent-chrome]") !== null;
  }

  function isVisible(el: Element): boolean {
    if (isChrome(el)) return false;
    const style = getComputedStyle(el);
    if (style.display === "none" || style.visibility !== "visible") return false;
    if (
      typeof el.checkVisibility === "function" &&
      !el.checkVisibility({ opacityProperty: true, visibilityProperty: true })
    ) {
      return false;
    }
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  }

  function within(selector: string): Element[] {
    return Array.from(root.querySelectorAll(selector)).filter(
      (el) => !isChrome(el)
    );
  }

  const canvas = document.createElement("canvas");
  canvas.width = 1;
  canvas.height = 1;
  const ctx2d = canvas.getContext("2d", { willReadFrequently: true });

  function rgbOf(color: string): [number, number, number] | null {
    if (!ctx2d) return null;
    ctx2d.clearRect(0, 0, 1, 1);
    ctx2d.fillStyle = "#000";
    ctx2d.fillStyle = color;
    ctx2d.fillRect(0, 0, 1, 1);
    const d = ctx2d.getImageData(0, 0, 1, 1).data;
    const r = d[0];
    const g = d[1];
    const b = d[2];
    if (r === undefined || g === undefined || b === undefined) return null;
    return [r, g, b];
  }

  function luminance(rgb: [number, number, number]): number {
    const lin = rgb.map((c) => {
      const s = c / 255;
      return s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
    });
    return 0.2126 * (lin[0] ?? 0) + 0.7152 * (lin[1] ?? 0) + 0.0722 * (lin[2] ?? 0);
  }

  function contrast(a: string, b: string): number {
    const ra = rgbOf(a);
    const rb = rgbOf(b);
    if (!ra || !rb) return 21;
    const la = luminance(ra);
    const lb = luminance(rb);
    return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
  }

  function labelTextOf(el: Element): string {
    const labelled = el.getAttribute("aria-labelledby");
    if (labelled) {
      const text = labelled
        .split(/\s+/)
        .map((id) => document.getElementById(id)?.textContent ?? "")
        .join(" ");
      if (collapse(text).length > 0) return collapse(text);
    }
    const input = el as HTMLInputElement;
    if (input.labels && input.labels.length > 0) {
      const text = Array.from(input.labels)
        .map((l) => l.textContent ?? "")
        .join(" ");
      if (collapse(text).length > 0) return collapse(text);
    }
    const aria = el.getAttribute("aria-label");
    if (aria && collapse(aria).length > 0) return collapse(aria);
    return collapse(el.parentElement?.textContent);
  }

  function hasVisibleText(el: Element | null): boolean {
    return el !== null && collapse(el.textContent).length > 0 && isVisible(el);
  }

  // Fields without a visible associated label.
  for (const el of within("input, select, textarea")) {
    if (findings.fields.length >= MAX_ITEMS) break;
    const tag = el.tagName.toLowerCase();
    const type =
      tag === "input" ? ((el as HTMLInputElement).type || "text").toLowerCase() : tag;
    if (FIELD_SKIP_TYPES.has(type) || !isVisible(el)) continue;
    const input = el as HTMLInputElement;
    const labels = input.labels ? Array.from(input.labels) : [];
    const labelledBy = (el.getAttribute("aria-labelledby") ?? "")
      .split(/\s+/)
      .filter((id) => id.length > 0)
      .map((id) => document.getElementById(id));
    const hasVisibleLabel =
      labels.some((l) => hasVisibleText(l)) ||
      labelledBy.some((l) => hasVisibleText(l));
    if (hasVisibleLabel) continue;
    const placeholder = collapse(el.getAttribute("placeholder"));
    const hasAccessibleName =
      labels.length > 0 ||
      labelledBy.some((l) => l !== null) ||
      collapse(el.getAttribute("aria-label")).length > 0 ||
      collapse(el.getAttribute("title")).length > 0;
    let hasNearbyText = false;
    const prev = el.previousElementSibling;
    if (prev && hasVisibleText(prev) && collapse(prev.textContent).length <= 60) {
      hasNearbyText = true;
    } else if (el.parentElement && !el.previousElementSibling) {
      const parentPrev = el.parentElement.previousElementSibling;
      hasNearbyText =
        parentPrev !== null &&
        hasVisibleText(parentPrev) &&
        collapse(parentPrev.textContent).length <= 60;
    }
    findings.fields.push({
      kind: type,
      text: sample(
        placeholder || el.getAttribute("name") || el.getAttribute("id") || ""
      ),
      hasPlaceholder: placeholder.length > 0,
      hasAccessibleName,
      hasNearbyText,
      isSearch: type === "search" || el.closest("[role=search], search") !== null,
    });
  }

  // Checked opt-ins.
  for (const el of within(
    "input[type=checkbox], [role=checkbox], [role=switch]"
  )) {
    if (findings.checkedBoxes.length >= MAX_ITEMS) break;
    const checked =
      el instanceof HTMLInputElement
        ? el.checked
        : el.getAttribute("aria-checked") === "true";
    if (!checked) continue;
    const label = el.closest("label") ?? el.parentElement;
    if (!isVisible(el) && !(label && isVisible(label))) continue;
    findings.checkedBoxes.push({ label: sample(labelTextOf(el), 120) });
  }

  // Links inside running text with no non-color cue.
  for (const el of within("a[href]")) {
    if (findings.proseLinks.length >= MAX_ITEMS) break;
    if (!isVisible(el) || el.closest("nav, [role=navigation], button")) continue;
    const style = getComputedStyle(el);
    if (!style.display.startsWith("inline") || style.display === "inline-flex") {
      continue;
    }
    let block = el.parentElement;
    while (block && getComputedStyle(block).display.startsWith("inline")) {
      block = block.parentElement;
    }
    if (!block) continue;
    const linkText = collapse(el.textContent);
    const around = collapse(block.textContent).length - linkText.length;
    if (linkText.length === 0 || around < 20) continue;
    const blockStyle = getComputedStyle(block);
    const cueOn = (s: CSSStyleDeclaration): boolean =>
      s.textDecorationLine.includes("underline") ||
      (parseFloat(s.borderBottomWidth) > 0 && s.borderBottomStyle !== "none") ||
      s.boxShadow !== "none" ||
      s.backgroundImage !== "none";
    const child = el.firstElementChild;
    const hasCue =
      cueOn(style) ||
      (child !== null && cueOn(getComputedStyle(child))) ||
      Math.abs(Number(style.fontWeight) - Number(blockStyle.fontWeight)) >= 200 ||
      style.fontStyle !== blockStyle.fontStyle ||
      (style.backgroundColor !== blockStyle.backgroundColor &&
        style.backgroundColor !== "rgba(0, 0, 0, 0)");
    if (hasCue) continue;
    findings.proseLinks.push({
      text: sample(linkText),
      contrastWithText: Math.round(contrast(style.color, blockStyle.color) * 100) / 100,
    });
  }

  // Open dialogs.
  const dialogs = within(
    "dialog[open], [role=dialog], [role=alertdialog], [aria-modal=true]"
  ).filter(isVisible);
  for (const el of dialogs) {
    if (findings.modals.length >= 20) break;
    if (dialogs.some((other) => other !== el && other.contains(el) && other.tagName === el.tagName)) {
      continue;
    }
    const r = el.getBoundingClientRect();
    const title =
      el.querySelector("h1, h2, h3, h4, [role=heading]")?.textContent ??
      el.getAttribute("aria-label") ??
      "";
    findings.modals.push({
      text: sample(title),
      x: r.x,
      y: r.y,
      width: r.width,
      height: r.height,
    });
  }

  // Heading spacing.
  function visibleSibling(el: Element, dir: "prev" | "next"): Element | null {
    let s = dir === "prev" ? el.previousElementSibling : el.nextElementSibling;
    while (s) {
      const pos = getComputedStyle(s).position;
      if (isVisible(s) && pos !== "absolute" && pos !== "fixed") return s;
      s = dir === "prev" ? s.previousElementSibling : s.nextElementSibling;
    }
    return null;
  }

  function fontSizeOf(el: Element): number {
    return parseFloat(getComputedStyle(el).fontSize) || 0;
  }

  function isGroupLead(el: Element, heading: Element): boolean {
    const r = el.getBoundingClientRect();
    const text = collapse(el.textContent);
    if (text.length === 0) {
      return r.height <= 64;
    }
    const lineHeight = parseFloat(getComputedStyle(el).lineHeight) || fontSizeOf(el) * 1.2;
    return (
      text.length <= 60 &&
      r.height <= lineHeight * 1.5 &&
      fontSizeOf(el) < fontSizeOf(heading)
    );
  }

  function overlapsX(a: DOMRect, b: DOMRect): boolean {
    return a.left < b.right && b.left < a.right;
  }

  for (const el of within("h1, h2, h3, h4, h5, h6, [role=heading]")) {
    if (findings.headings.length >= MAX_ITEMS) break;
    if (!isVisible(el) || el.closest("nav, table, button, a, summary, [role=menu]")) {
      continue;
    }
    const parent = el.parentElement;
    if (parent) {
      const ps = getComputedStyle(parent);
      if (
        (ps.display.includes("flex") && !ps.flexDirection.startsWith("column")) ||
        (ps.display.includes("grid") && ps.gridTemplateColumns.trim().split(/\s+/).length > 1)
      ) {
        continue;
      }
    }
    const hr = el.getBoundingClientRect();
    let top = hr;
    let prev = visibleSibling(el, "prev");
    if (prev && isGroupLead(prev, el)) {
      top = prev.getBoundingClientRect();
      prev = visibleSibling(prev, "prev");
    }
    const next = visibleSibling(el, "next");
    if (!prev || !next) continue;
    const pr = prev.getBoundingClientRect();
    const nr = next.getBoundingClientRect();
    if (pr.bottom > top.top + 1 || nr.top < hr.bottom - 1) continue;
    if (!overlapsX(pr, hr) || !overlapsX(nr, hr)) continue;
    const levelAttr = el.getAttribute("aria-level");
    const level = /^h[1-6]$/i.test(el.tagName)
      ? Number(el.tagName.slice(1))
      : Number(levelAttr ?? 2);
    findings.headings.push({
      text: sample(el.textContent),
      level,
      spaceAbove: Math.round((top.top - pr.bottom) * 10) / 10,
      spaceBelow: Math.round((nr.top - hr.bottom) * 10) / 10,
    });
  }

  // Short UI labels for letter case.
  const LABEL_SELECTORS: Array<[string, UsabilityLabelKind]> = [
    ["h1, h2, h3, h4, h5, h6, [role=heading]", "heading"],
    ["button, [role=button], input[type=submit], input[type=button]", "button"],
    ["[role=tab]", "tab"],
    ["label, legend", "label"],
    ["th, [role=columnheader]", "header-cell"],
    ["a[href]", "link"],
  ];
  const labelled = new Set<Element>();
  for (const [selector, kind] of LABEL_SELECTORS) {
    for (const el of within(selector)) {
      if (findings.labels.length >= MAX_ITEMS) break;
      if (!isVisible(el)) continue;
      let covered = false;
      for (let a = el.parentElement; a; a = a.parentElement) {
        if (labelled.has(a)) {
          covered = true;
          break;
        }
      }
      if (covered) continue;
      const raw =
        el instanceof HTMLInputElement
          ? el.value
          : (el as HTMLElement).innerText ?? el.textContent;
      const text = collapse(raw);
      if (text.length === 0 || text.length > 120) continue;
      labelled.add(el);
      const style = getComputedStyle(el);
      const size = parseFloat(style.fontSize) || 0;
      const spacing = parseFloat(style.letterSpacing);
      findings.labels.push({
        kind,
        text,
        size,
        letterSpacingEm: Number.isFinite(spacing) && size > 0 ? spacing / size : 0,
      });
    }
  }

  // Actions with short labels, grouped by their nearest ancestors.
  const groupIds = new Map<Element, number>();
  function groupId(el: Element): number {
    let id = groupIds.get(el);
    if (id === undefined) {
      id = groupIds.size + 1;
      groupIds.set(el, id);
    }
    return id;
  }
  for (const el of within(
    "button, [role=button], input[type=submit], input[type=button], a[href]"
  )) {
    if (findings.actions.length >= MAX_ITEMS) break;
    if (!isVisible(el)) continue;
    const text = collapse(
      el instanceof HTMLInputElement ? el.value : (el as HTMLElement).innerText
    );
    if (text.length === 0 || text.length > SAMPLE) continue;
    const groups: number[] = [];
    for (let a = el.parentElement, i = 0; a && i < 3; a = a.parentElement, i++) {
      groups.push(groupId(a));
    }
    const r = el.getBoundingClientRect();
    const style = getComputedStyle(el);
    const action: UsabilityAction = {
      text,
      groups,
      x: r.x,
      y: r.y,
      width: r.width,
      height: r.height,
      fill: style.backgroundColor,
      color: style.color,
    };
    findings.actions.push(action);
  }

  // Numeric table cells and where their text sits.
  const tables = within("table, [role=table], [role=grid]");
  const columnTotals = new Map<string, UsabilityColumnTotal>();
  tables.forEach((table, tableIndex) => {
    if (!isVisible(table)) return;
    const rows = Array.from(table.querySelectorAll("tr, [role=row]")).filter(
      (row) => row.closest("table, [role=table], [role=grid]") === table
    );
    const headers: string[] = [];
    for (const row of rows) {
      const cells = Array.from(row.children).filter((c) =>
        /^(td|th)$/i.test(c.tagName) ||
        ["cell", "gridcell", "columnheader", "rowheader"].includes(c.getAttribute("role") ?? "")
      );
      const isHeaderRow =
        row.closest("thead") !== null ||
        (cells.length > 0 &&
          cells.every((c) => c.tagName === "TH" || c.getAttribute("role") === "columnheader"));
      cells.forEach((cell, column) => {
        if (isHeaderRow) {
          headers[column] = sample(cell.textContent);
          return;
        }
        if (cell.tagName === "TH" || cell.getAttribute("role") === "rowheader") return;
        const key = `${tableIndex}:${column}`;
        const total = columnTotals.get(key) ?? {
          table: tableIndex,
          column,
          header: headers[column] ?? "",
          cells: 0,
        };
        total.cells += 1;
        columnTotals.set(key, total);
        const text = collapse(cell.textContent);
        if (text.length === 0 || text.length > 24 || !/\d/.test(text)) return;
        if (findings.numericCells.length >= MAX_ITEMS || !isVisible(cell)) return;
        const range = document.createRange();
        range.selectNodeContents(cell);
        const tr = range.getBoundingClientRect();
        const cr = cell.getBoundingClientRect();
        const cs = getComputedStyle(cell);
        const left = cr.left + parseFloat(cs.paddingLeft) + parseFloat(cs.borderLeftWidth);
        const right = cr.right - parseFloat(cs.paddingRight) - parseFloat(cs.borderRightWidth);
        const gapLeft = tr.left - left;
        const gapRight = right - tr.right;
        let align: UsabilityNumericCell["align"];
        if (gapLeft <= 2 && gapRight <= 2) align = "fill";
        else if (gapRight <= 2) align = "right";
        else if (gapLeft <= 2) align = "left";
        else if (Math.abs(gapLeft - gapRight) <= 2) align = "center";
        else align = gapLeft < gapRight ? "left" : "right";
        findings.numericCells.push({ table: tableIndex, column, text, align });
      });
    }
  });
  findings.columns = Array.from(columnTotals.values());

  // Interactive targets under 24 × 24 px with no WCAG 2.5.8 exception.
  interface Target {
    el: Element;
    r: DOMRect;
    small: boolean;
  }
  const targets: Target[] = [];
  for (const el of within(TARGET_SELECTOR)) {
    if (targets.length >= MAX_TARGETS) break;
    if (!isVisible(el)) continue;
    if (
      (el as HTMLButtonElement).disabled === true ||
      el.getAttribute("aria-disabled") === "true"
    ) {
      continue;
    }
    if (el instanceof HTMLInputElement && (el.type === "checkbox" || el.type === "radio")) {
      if (el.labels && Array.from(el.labels).some((l) => isVisible(l))) continue;
    }
    const style = getComputedStyle(el);
    if (el.tagName === "A" && style.display === "inline") {
      const parent = el.parentElement;
      const linkText = collapse(el.textContent);
      if (parent && collapse(parent.textContent).length - linkText.length >= 20) continue;
    }
    const r = el.getBoundingClientRect();
    targets.push({ el, r, small: r.width < MIN_TARGET - 0.5 || r.height < MIN_TARGET - 0.5 });
  }
  const centerOf = (r: DOMRect): [number, number] => [r.x + r.width / 2, r.y + r.height / 2];
  for (const t of targets) {
    if (!t.small || findings.smallTargets.length >= MAX_ITEMS) continue;
    const [cx, cy] = centerOf(t.r);
    let crowded = false;
    for (const o of targets) {
      if (o === t || o.el.contains(t.el) || t.el.contains(o.el)) continue;
      if (o.small) {
        const [ox, oy] = centerOf(o.r);
        if (Math.hypot(ox - cx, oy - cy) < MIN_TARGET) {
          crowded = true;
          break;
        }
      } else {
        const dx = Math.max(o.r.left - cx, 0, cx - o.r.right);
        const dy = Math.max(o.r.top - cy, 0, cy - o.r.bottom);
        if (Math.hypot(dx, dy) < MIN_TARGET / 2) {
          crowded = true;
          break;
        }
      }
    }
    if (!crowded) continue;
    findings.smallTargets.push({
      text: sample(
        (t.el as HTMLElement).innerText ||
          t.el.getAttribute("aria-label") ||
          t.el.getAttribute("title") ||
          ""
      ),
      width: Math.round(t.r.width * 10) / 10,
      height: Math.round(t.r.height * 10) / 10,
    });
  }

  // Broken images.
  for (const el of within("img")) {
    if (findings.brokenImages.length >= MAX_ITEMS) break;
    const img = el as HTMLImageElement;
    const src = img.currentSrc || img.getAttribute("src") || "";
    if (src.length > 0 && img.complete && img.naturalWidth === 0) {
      findings.brokenImages.push(src);
    }
  }

  // Style ratios.
  for (const el of Array.from(root.querySelectorAll("*"))) {
    if (el.closest("svg") !== null && el.tagName.toLowerCase() !== "svg") continue;
    if (isChrome(el)) continue;
    const tag = el.tagName.toLowerCase();
    if (tag === "script" || tag === "style" || tag === "template") continue;
    findings.elementCount += 1;
    if (collapse(el.getAttribute("style")).length > 0) findings.inlineStyleCount += 1;
    const pos = getComputedStyle(el).position;
    if (pos === "absolute" || pos === "fixed") findings.absoluteCount += 1;
  }

  return findings;
}
