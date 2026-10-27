export type ViewportName = "desktop" | "mobile";

export interface Viewport {
  name: ViewportName;
  width: number;
  height: number;
}

export const VIEWPORTS: Record<ViewportName, Viewport> = {
  desktop: {
    name: "desktop",
    width: 1440,
    height: 900,
  },
  mobile: {
    name: "mobile",
    width: 390,
    height: 844,
  },
};

export type ElementKind = "text" | "control" | "container" | "media" | "other";

export interface ElementSample {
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
}

export type PageLinkArea = "nav" | "header" | "main" | "footer" | "other";

export interface PageLink {
  href: string;
  text: string;
  area: PageLinkArea;
}

export interface PageSample {
  url: string;
  viewport: Viewport;
  title: string;
  rootVars: Record<string, string>;
  elements: ElementSample[];
  links: PageLink[];
}

export interface ExtractedPage {
  title: string;
  rootVars: Record<string, string>;
  elements: ElementSample[];
  links: PageLink[];
}

export interface CaptureSkipped {
  url: string;
  reason: string;
}
