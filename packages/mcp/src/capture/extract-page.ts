export function extractPage(maxElements: number): {
  title: string;
  rootVars: Record<string, string>;
  elements: Array<{
    tag: string;
    role: string | null;
    kind: "text" | "control" | "container" | "media" | "other";
    width: number;
    height: number;
    textLength: number;
    fontFamily: string;
    fontSize: number;
    fontWeight: number;
    lineHeight: number | null;
    letterSpacing: number;
    color: string;
    backgroundColor: string;
    hasBackgroundImage: boolean;
    borderRadius: [number, number, number, number];
    borderWidth: number;
    borderColor: string;
    boxShadow: string | null;
    padding: [number, number, number, number];
    marginTop: number;
    marginBottom: number;
    gap: number | null;
    opacity: number;
  }>;
  links: Array<{
    href: string;
    text: string;
    area: "nav" | "header" | "main" | "footer" | "other";
  }>;
} {
  const title = document.title || "";

  const rootVars: Record<string, string> = {};
  const rootStyle = window.getComputedStyle(document.documentElement);
  let rootVarCount = 0;
  for (let i = 0; i < rootStyle.length; i++) {
    if (rootVarCount >= 300) {
      break;
    }
    const prop = rootStyle.item(i);
    if (prop && prop.startsWith("--")) {
      const val = rootStyle.getPropertyValue(prop).trim();
      if (val) {
        rootVars[prop] = val;
        rootVarCount++;
      }
    }
  }

  const isTransparentColor = (color: string): boolean => {
    if (!color || color === "transparent") return true;
    if (color === "rgba(0, 0, 0, 0)") return true;
    if (/rgba?\s*\([^)]*?,\s*0(?:\.0+)?\s*\)/i.test(color)) return true;
    if (/rgba?\s*\([^/)]+\/\s*0(?:\.0+)?\s*\)/i.test(color)) return true;
    return false;
  };

  const SKIP_TAGS = new Set(["script", "style", "noscript", "template", "head"]);
  const CONTROL_TAGS = new Set(["button", "a", "input", "select", "textarea", "summary"]);
  const CONTROL_ROLES = new Set(["button", "link", "tab", "switch", "checkbox", "menuitem"]);
  const MEDIA_TAGS = new Set(["img", "svg", "video", "canvas", "picture"]);

  type ElementKind = "text" | "control" | "container" | "media" | "other";
  type ExtractedElement = {
    tag: string;
    role: string | null;
    kind: ElementKind;
    width: number;
    height: number;
    textLength: number;
    fontFamily: string;
    fontSize: number;
    fontWeight: number;
    lineHeight: number | null;
    letterSpacing: number;
    color: string;
    backgroundColor: string;
    hasBackgroundImage: boolean;
    borderRadius: [number, number, number, number];
    borderWidth: number;
    borderColor: string;
    boxShadow: string | null;
    padding: [number, number, number, number];
    marginTop: number;
    marginBottom: number;
    gap: number | null;
    opacity: number;
  };

  const elements: ExtractedElement[] = [];

  if (document.body && maxElements > 0) {
    const walker = document.createTreeWalker(
      document.body,
      NodeFilter.SHOW_ELEMENT,
      {
        acceptNode(node: Node): number {
          const el = node as Element;
          const tag = el.tagName.toLowerCase();
          if (SKIP_TAGS.has(tag)) {
            return NodeFilter.FILTER_REJECT;
          }
          if (tag !== "svg" && el.closest("svg") !== null) {
            return NodeFilter.FILTER_REJECT;
          }
          return NodeFilter.FILTER_ACCEPT;
        },
      }
    );

    let currentNode: Node | null = walker.nextNode();
    while (currentNode && elements.length < maxElements) {
      const el = currentNode as HTMLElement;

      const rect = el.getBoundingClientRect();
      if (rect.width < 1 || rect.height < 1) {
        currentNode = walker.nextNode();
        continue;
      }

      const style = window.getComputedStyle(el);
      if (style.display === "none" || style.visibility !== "visible") {
        currentNode = walker.nextNode();
        continue;
      }

      const parsedOpacity = parseFloat(style.opacity);
      const opacity = isNaN(parsedOpacity) ? 1 : parsedOpacity;
      if (opacity <= 0) {
        currentNode = walker.nextNode();
        continue;
      }

      let textLength = 0;
      for (let child = el.firstChild; child !== null; child = child.nextSibling) {
        if (child.nodeType === 3 /* Node.TEXT_NODE */) {
          const val = child.nodeValue ?? "";
          const trimmed = val.trim();
          if (trimmed.length > 0) {
            textLength += trimmed.length;
          }
        }
      }

      const tag = el.tagName.toLowerCase();
      const roleAttr = el.getAttribute("role");
      const role = roleAttr ? roleAttr.trim() : null;
      const roleLower = role ? role.toLowerCase() : null;

      const isControl =
        CONTROL_TAGS.has(tag) ||
        (tag === "label" && Boolean(el.getAttribute("for")?.trim())) ||
        (roleLower !== null && CONTROL_ROLES.has(roleLower));

      const isMedia = MEDIA_TAGS.has(tag);

      const smallerSide = Math.min(rect.width, rect.height);
      const parseRadiusCorner = (val: string): number => {
        if (!val) return 0;
        const first = val.split("/")[0]?.trim().split(/\s+/)[0] ?? "0";
        if (first.endsWith("%")) {
          const pct = parseFloat(first);
          return isNaN(pct) ? 0 : (pct / 100) * smallerSide;
        }
        const px = parseFloat(first);
        return isNaN(px) ? 0 : px;
      };

      const borderRadius: [number, number, number, number] = [
        parseRadiusCorner(style.borderTopLeftRadius),
        parseRadiusCorner(style.borderTopRightRadius),
        parseRadiusCorner(style.borderBottomRightRadius),
        parseRadiusCorner(style.borderBottomLeftRadius),
      ];

      const topW = parseFloat(style.borderTopWidth) || 0;
      const rightW = parseFloat(style.borderRightWidth) || 0;
      const bottomW = parseFloat(style.borderBottomWidth) || 0;
      const leftW = parseFloat(style.borderLeftWidth) || 0;
      const borderWidth = Math.max(topW, rightW, bottomW, leftW);

      let borderColor = style.borderTopColor || "transparent";
      let maxBorderSideW = topW;
      if (rightW > maxBorderSideW) {
        maxBorderSideW = rightW;
        borderColor = style.borderRightColor;
      }
      if (bottomW > maxBorderSideW) {
        maxBorderSideW = bottomW;
        borderColor = style.borderBottomColor;
      }
      if (leftW > maxBorderSideW) {
        maxBorderSideW = leftW;
        borderColor = style.borderLeftColor;
      }

      const boxShadow =
        style.boxShadow && style.boxShadow !== "none" ? style.boxShadow : null;

      const hasBackgroundImage =
        style.backgroundImage !== "none" && style.backgroundImage !== "";
      const hasNonTransparentBg =
        !isTransparentColor(style.backgroundColor) || hasBackgroundImage;
      const hasBorder = borderWidth > 0;
      const hasShadow = boxShadow !== null;
      const hasRadius =
        borderRadius[0] > 0 ||
        borderRadius[1] > 0 ||
        borderRadius[2] > 0 ||
        borderRadius[3] > 0;

      const area = rect.width * rect.height;
      const isContainer =
        area >= 2000 &&
        (hasNonTransparentBg || hasBorder || hasShadow || hasRadius);

      let kind: ElementKind;
      if (isControl) {
        kind = "control";
      } else if (textLength > 0) {
        kind = "text";
      } else if (isMedia) {
        kind = "media";
      } else if (isContainer) {
        kind = "container";
      } else {
        kind = "other";
      }

      if (kind === "other" && textLength === 0) {
        currentNode = walker.nextNode();
        continue;
      }

      const rawFont = style.fontFamily || "";
      const firstFont = rawFont.split(",")[0] ?? "";
      const fontFamily = firstFont.replace(/['"]/g, "").trim();

      const fontSize = parseFloat(style.fontSize) || 0;

      let fontWeight = parseFloat(style.fontWeight);
      if (isNaN(fontWeight)) {
        if (style.fontWeight === "bold") {
          fontWeight = 700;
        } else if (style.fontWeight === "normal") {
          fontWeight = 400;
        } else {
          fontWeight = 400;
        }
      }

      let lineHeight: number | null = null;
      if (style.lineHeight && style.lineHeight !== "normal") {
        const parsedLh = parseFloat(style.lineHeight);
        if (!isNaN(parsedLh)) {
          lineHeight = parsedLh;
        }
      }

      let letterSpacing = 0;
      if (style.letterSpacing && style.letterSpacing !== "normal") {
        const parsedLs = parseFloat(style.letterSpacing);
        if (!isNaN(parsedLs)) {
          letterSpacing = parsedLs;
        }
      }

      const padding: [number, number, number, number] = [
        parseFloat(style.paddingTop) || 0,
        parseFloat(style.paddingRight) || 0,
        parseFloat(style.paddingBottom) || 0,
        parseFloat(style.paddingLeft) || 0,
      ];

      const marginTop = parseFloat(style.marginTop) || 0;
      const marginBottom = parseFloat(style.marginBottom) || 0;

      let gap: number | null = null;
      const display = style.display;
      const isFlexOrGrid =
        display === "flex" ||
        display === "inline-flex" ||
        display === "grid" ||
        display === "inline-grid";

      if (isFlexOrGrid) {
        const rawGap = style.gap || style.rowGap || style.columnGap;
        if (rawGap && rawGap !== "normal") {
          const parsedGap = parseFloat(rawGap);
          if (!isNaN(parsedGap)) {
            gap = parsedGap;
          }
        }
      }

      elements.push({
        tag,
        role,
        kind,
        width: rect.width,
        height: rect.height,
        textLength,
        fontFamily,
        fontSize,
        fontWeight,
        lineHeight,
        letterSpacing,
        color: style.color || "",
        backgroundColor: style.backgroundColor || "",
        hasBackgroundImage,
        borderRadius,
        borderWidth,
        borderColor,
        boxShadow,
        padding,
        marginTop,
        marginBottom,
        gap,
        opacity,
      });

      currentNode = walker.nextNode();
    }
  }

  type PageLinkArea = "nav" | "header" | "main" | "footer" | "other";
  type ExtractedLink = {
    href: string;
    text: string;
    area: PageLinkArea;
  };

  const links: ExtractedLink[] = [];
  const seenHrefs = new Set<string>();

  const anchors = document.querySelectorAll<HTMLAnchorElement>("a[href]");
  for (let i = 0; i < anchors.length; i++) {
    const a = anchors[i];
    if (!a) continue;

    if (a.host !== window.location.host) {
      continue;
    }

    if (a.protocol !== "http:" && a.protocol !== "https:") {
      continue;
    }

    let cleanHref = a.href;
    const hashIndex = cleanHref.indexOf("#");
    if (hashIndex !== -1) {
      cleanHref = cleanHref.slice(0, hashIndex);
    }

    if (!cleanHref || seenHrefs.has(cleanHref)) {
      continue;
    }
    seenHrefs.add(cleanHref);

    const rawText = a.textContent ?? "";
    const trimmedText = rawText.trim().replace(/\s+/g, " ");
    const text = trimmedText.length > 80 ? trimmedText.slice(0, 80) : trimmedText;

    let area: PageLinkArea = "other";
    if (a.closest("nav, [role='navigation']")) {
      area = "nav";
    } else if (a.closest("header, [role='banner']")) {
      area = "header";
    } else if (a.closest("footer, [role='contentinfo']")) {
      area = "footer";
    } else if (a.closest("main, [role='main']")) {
      area = "main";
    }

    links.push({
      href: cleanHref,
      text,
      area,
    });
  }

  return {
    title,
    rootVars,
    elements,
    links,
  };
}
