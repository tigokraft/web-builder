import { type IconLibrary, type IconLibraryId, IconLibrarySchema } from "./schema.js";

/**
 * The icon libraries the skill can use. Each source is an npm tarball pinned by
 * version and integrity; counts are for that version's free set.
 */
const LIBRARIES: IconLibrary[] = [
  {
    id: "neat",
    name: "Neat Icons",
    homepage: "https://neaticons.com",
    license: {
      id: "Neat-Icons-Free",
      commercial: true,
      notes:
        "Free for personal and commercial projects. Do not resell or redistribute the icons as an icon set. The free edition has 200 icons; the full set is paid.",
    },
    source: {
      package: "@neaticons/react",
      version: "1.1.0",
      tarball: "https://registry.npmjs.org/@neaticons/react/-/react-1.1.0.tgz",
      integrity:
        "sha512-mdeEQCXpw1x33HFdUKhhRQqKoy7Ud92pC/LbjqGeKjdU/wKEAfms1v9fbB4wi8sUeNAkBU0ikZSEs7vEdTvKHg==",
    },
    grid: 24,
    styles: [
      { id: "rounded-stroke", kind: "stroke", corners: "rounded", strokeWidth: 1.5, strokeAdjustable: true, count: 200 },
      { id: "rounded-solid", kind: "fill", corners: "rounded", strokeWidth: 1.5, strokeAdjustable: false, count: 200 },
      { id: "sharp-stroke", kind: "stroke", corners: "sharp", strokeWidth: 1.5, strokeAdjustable: true, count: 200 },
      { id: "sharp-solid", kind: "fill", corners: "sharp", strokeWidth: 1.5, strokeAdjustable: false, count: 200 },
    ],
    voice: ["calm", "elegant", "editorial", "neutral"],
    packages: { react: "@neaticons/react" },
    notes:
      "The only set here with sharp corners. Four matched styles on one grid; solid cut-outs are masks. Small free set: check coverage with icons_search before choosing.",
  },
  {
    id: "lucide",
    name: "Lucide",
    homepage: "https://lucide.dev",
    license: { id: "ISC", commercial: true, notes: "ISC; keep the license notice." },
    source: {
      package: "lucide-static",
      version: "1.67.0",
      tarball: "https://registry.npmjs.org/lucide-static/-/lucide-static-1.67.0.tgz",
      integrity:
        "sha512-Lu/Ntwfw1GOQiNgTC2iHd/PC4QbqzwktLVFHTB84tldlfUjFgQ+EBWiZc/UPrlNdX97O/KXWRn792hIdQh6nhA==",
    },
    grid: 24,
    styles: [
      { id: "outline", kind: "stroke", corners: "rounded", strokeWidth: 2, strokeAdjustable: true, count: 2296 },
    ],
    voice: ["neutral", "friendly", "geometric", "technical"],
    packages: {
      react: "lucide-react",
      vue: "@lucide/vue",
      svelte: "@lucide/svelte",
      "react-native": "lucide-react-native",
      static: "lucide-static",
    },
    notes: "Stroke only, round caps and joins, 2px default. No filled pair for active states.",
  },
  {
    id: "phosphor",
    name: "Phosphor",
    homepage: "https://phosphoricons.com",
    license: { id: "MIT", commercial: true, notes: "MIT; keep the license notice." },
    source: {
      package: "@phosphor-icons/core",
      version: "2.1.1",
      tarball: "https://registry.npmjs.org/@phosphor-icons/core/-/core-2.1.1.tgz",
      integrity:
        "sha512-v4ARvrip4qBCImOE5rmPUylOEK4iiED9ZyKjcvzuezqMaiRASCHKcRIuvvxL/twvLpkfnEODCOJp5dM4eZilxQ==",
    },
    grid: 24,
    styles: [
      { id: "thin", kind: "stroke", corners: "rounded", strokeWidth: 0.75, strokeAdjustable: false, count: 1512 },
      { id: "light", kind: "stroke", corners: "rounded", strokeWidth: 1.125, strokeAdjustable: false, count: 1512 },
      { id: "regular", kind: "stroke", corners: "rounded", strokeWidth: 1.5, strokeAdjustable: false, count: 1512 },
      { id: "bold", kind: "stroke", corners: "rounded", strokeWidth: 2.25, strokeAdjustable: false, count: 1512 },
      { id: "fill", kind: "fill", corners: "rounded", strokeWidth: 1.5, strokeAdjustable: false, count: 1512 },
      { id: "duotone", kind: "duotone", corners: "rounded", strokeWidth: 1.5, strokeAdjustable: false, count: 1512 },
    ],
    voice: ["friendly", "playful", "warm", "humanist"],
    packages: {
      react: "@phosphor-icons/react",
      vue: "@phosphor-icons/vue",
      svelte: "phosphor-svelte",
      "react-native": "phosphor-react-native",
      static: "@phosphor-icons/core",
    },
    notes:
      "Six weights of every icon on a 256 unit grid; lines are outlined paths, so pick the weight instead of changing stroke-width.",
  },
  {
    id: "hugeicons",
    name: "Hugeicons",
    homepage: "https://hugeicons.com",
    license: {
      id: "MIT",
      commercial: true,
      notes: "The free stroke-rounded set is MIT. Other styles are Pro and not available here.",
    },
    source: {
      package: "@hugeicons/core-free-icons",
      version: "4.4.0",
      tarball: "https://registry.npmjs.org/@hugeicons/core-free-icons/-/core-free-icons-4.4.0.tgz",
      integrity:
        "sha512-7Mz8bmGoY6tZ6l3C2TXwNMLVSr0I8HPwjjFIERAuJFj3rWwLxdF2ZLkDqdrVuEE1dx5b/VXyIsP4WoSU6Q40KQ==",
    },
    grid: 24,
    styles: [
      { id: "stroke-rounded", kind: "stroke", corners: "rounded", strokeWidth: 1.5, strokeAdjustable: true, count: 6100 },
    ],
    voice: ["friendly", "calm", "neutral", "humanist"],
    packages: {
      react: "@hugeicons/react",
      vue: "@hugeicons/vue",
      svelte: "@hugeicons/svelte",
      "react-native": "@hugeicons/react-native",
      static: "@hugeicons/core-free-icons",
    },
    notes: "Largest free set here; soft, rounded shapes. Names end in a number for variants (home-01, home-02).",
  },
  {
    id: "iconoir",
    name: "Iconoir",
    homepage: "https://iconoir.com",
    license: { id: "MIT", commercial: true, notes: "MIT; keep the license notice." },
    source: {
      package: "iconoir",
      version: "7.12.1",
      tarball: "https://registry.npmjs.org/iconoir/-/iconoir-7.12.1.tgz",
      integrity:
        "sha512-7ei4jd1bss0Ukyz/bbM9Zc96aLfZuwTEkSW8u5fx5h3X9912MsnmWwPw9LyTUtcf0ShfTzQeQ9oG7IslW3hrLg==",
    },
    grid: 24,
    styles: [
      { id: "regular", kind: "stroke", corners: "rounded", strokeWidth: 1.5, strokeAdjustable: true, count: 1383 },
      { id: "solid", kind: "fill", corners: "rounded", strokeWidth: 1.5, strokeAdjustable: false, count: 288 },
    ],
    voice: ["neutral", "calm", "elegant", "technical"],
    packages: {
      react: "iconoir-react",
      vue: "@iconoir/vue",
      "react-native": "iconoir-react-native",
      static: "iconoir",
    },
    notes: "Light 1.5px strokes. Only about a fifth of the icons have a solid version.",
  },
  {
    id: "tabler",
    name: "Tabler Icons",
    homepage: "https://tabler.io/icons",
    license: { id: "MIT", commercial: true, notes: "MIT; keep the license notice." },
    source: {
      package: "@tabler/icons",
      version: "3.50.0",
      tarball: "https://registry.npmjs.org/@tabler/icons/-/icons-3.50.0.tgz",
      integrity:
        "sha512-HflLxyrH1cqC7s7jzQGSjpsTAVIoaf7+/yHjbdM59rJQBMjliibp+LYhDPFxOMcwa1M8DNpOk6ENzQiWn9a1Dg==",
    },
    grid: 24,
    styles: [
      { id: "outline", kind: "stroke", corners: "rounded", strokeWidth: 2, strokeAdjustable: true, count: 5203 },
      { id: "filled", kind: "fill", corners: "rounded", strokeWidth: 2, strokeAdjustable: false, count: 1054 },
    ],
    voice: ["neutral", "technical", "geometric"],
    packages: {
      react: "@tabler/icons-react",
      vue: "@tabler/icons-vue",
      svelte: "@tabler/icons-svelte",
      "react-native": "@tabler/icons-react-native",
      static: "@tabler/icons",
    },
    notes: "Wide coverage for dashboards and tools; 2px strokes. About a fifth have a filled version.",
  },
  {
    id: "lineicons",
    name: "Lineicons",
    homepage: "https://lineicons.com",
    license: {
      id: "MIT",
      commercial: true,
      notes: "The free set is MIT. The Pro set is paid and not available here.",
    },
    source: {
      package: "@lineiconshq/free-icons",
      version: "1.0.7",
      tarball: "https://registry.npmjs.org/@lineiconshq/free-icons/-/free-icons-1.0.7.tgz",
      integrity:
        "sha512-HfD3qUojTD2PYLXpHBl58IhyZyfCQaLJUIjkTodXZVYXrMHoKjEKAalNRQ0IGWU50WsRoYI59W+Y3pcFGHFSVg==",
    },
    grid: 24,
    styles: [
      { id: "stroke", kind: "stroke", corners: "rounded", strokeWidth: 1.5, strokeAdjustable: true, count: 361 },
      { id: "outlined", kind: "stroke", corners: "rounded", strokeWidth: 1.5, strokeAdjustable: false, count: 855 },
      { id: "solid", kind: "fill", corners: "rounded", strokeWidth: 1.5, strokeAdjustable: false, count: 361 },
      { id: "duotone", kind: "duotone", corners: "rounded", strokeWidth: 1.5, strokeAdjustable: false, count: 361 },
      { id: "bulk", kind: "bulk", corners: "rounded", strokeWidth: 1.5, strokeAdjustable: false, count: 361 },
    ],
    voice: ["friendly", "bold", "neutral"],
    packages: { react: "@lineiconshq/free-icons", vue: "@lineiconshq/vue-lineicons" },
    notes:
      "Five styles of the same icons; outlined adds about 490 brand logos. Viewboxes vary slightly (some 24x25).",
  },
];

let validated: IconLibrary[] | null = null;

export function getIconLibraries(): IconLibrary[] {
  if (!validated) validated = LIBRARIES.map((l) => IconLibrarySchema.parse(l));
  return validated;
}

export function getIconLibrary(id: string): IconLibrary | undefined {
  const needle = id.trim().toLowerCase();
  return getIconLibraries().find(
    (l) => l.id === needle || l.name.toLowerCase() === needle || l.source.package === needle
  );
}

export function getIconStyle(library: IconLibrary, styleId: string): IconLibrary["styles"][number] | undefined {
  return library.styles.find((s) => s.id === styleId.trim().toLowerCase());
}

/** True for the ids of the curated libraries; every other valid id is an Iconify prefix. */
export function isCuratedIconLibrary(id: string): id is IconLibraryId {
  return getIconLibraries().some((l) => l.id === id);
}
