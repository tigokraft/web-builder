import { z } from "zod";
import {
  BriefKindSchema,
  type BriefKind,
  type Issue,
} from "./schema.js";
import { parseHtml, findAll } from "./copy-html.js";

export const LANDING_PART_NAMES = [
  "hero",
  "nav",
  "footer",
  "close",
  "rhythm",
  "button",
] as const;

export type LandingPartName = (typeof LANDING_PART_NAMES)[number];

export interface LandingPartOption {
  readonly id: string;
  readonly description: string;
}

export const LANDING_PARTS = {
  hero: {
    software: [
      {
        id: "ui-full",
        description:
          "The product UI fills the first screen under a one-line headline.",
      },
      {
        id: "split-ui",
        description:
          "Headline and one action on the left, the live product UI on the right.",
      },
      {
        id: "ui-detail",
        description:
          "One cropped detail of the UI at large scale beside a short headline.",
      },
      {
        id: "ui-sequence",
        description:
          "Headline over three UI states in a row, one task from start to finish.",
      },
    ],
    product: [
      {
        id: "object",
        description:
          "The product large on a plain ground with its name and price.",
      },
      {
        id: "in-use",
        description:
          "The product in use, in its place, with the headline over the image.",
      },
      {
        id: "material",
        description:
          "A close-up of material or detail beside the headline.",
      },
      {
        id: "split-buy",
        description:
          "The product on the left, price and buy action on the right.",
      },
    ],
    service: [
      {
        id: "portrait",
        description:
          "Headline beside a portrait of the people who do the work.",
      },
      {
        id: "result",
        description:
          "A finished job fills the screen under the headline.",
      },
      {
        id: "split-book",
        description:
          "Headline on the left, booking or contact panel on the right.",
      },
      {
        id: "statement",
        description:
          "A large type statement of what you do and for whom, with the contact line and no image.",
      },
    ],
    place: [
      {
        id: "room",
        description:
          "The interior fills the screen with the name, today's hours and the address.",
      },
      {
        id: "street",
        description:
          "The entrance or street view with the address and directions.",
      },
      {
        id: "menu-first",
        description:
          "Today's menu or offer leads, with a strip of photographs.",
      },
      {
        id: "map-first",
        description:
          "Map, address and hours lead, with one photograph.",
      },
    ],
    game: [
      {
        id: "key-art",
        description:
          "Key art fills the screen with the logo and store buttons.",
      },
      {
        id: "gameplay",
        description:
          "A gameplay capture or looping clip leads, with the logo over it.",
      },
      {
        id: "character",
        description:
          "The main character over world art, with the logo and platforms.",
      },
      {
        id: "split-store",
        description:
          "Gameplay on the left, platforms and wishlist on the right.",
      },
    ],
  },
  nav: [
    {
      id: "bar-left",
      description:
        "Logo on the left, links on the right, one action at the end.",
    },
    {
      id: "bar-split",
      description: "Logo centred, links split on either side.",
    },
    {
      id: "minimal",
      description:
        "Logo and one action; other links behind a menu button.",
    },
    {
      id: "rail",
      description:
        "A vertical rail on the left edge at desktop, a top bar at mobile.",
    },
  ],
  footer: [
    {
      id: "columns",
      description: "Link columns with the legal line under them.",
    },
    {
      id: "single-line",
      description:
        "One row with the name, the legal line and a few links.",
    },
    {
      id: "wordmark",
      description: "An oversized wordmark with contact details.",
    },
    {
      id: "contact-card",
      description:
        "Address, hours and contact as a card; links come second.",
    },
  ],
  close: [
    {
      id: "action-band",
      description: "A full-width band with one line and one action.",
    },
    {
      id: "inline-form",
      description: "The signup, booking or order form inline on the page.",
    },
    {
      id: "contact-split",
      description:
        "Contact details on one side, a map or form on the other.",
    },
    {
      id: "last-answer",
      description:
        "A last answer to the most common doubt, then one action.",
    },
  ],
  rhythm: [
    {
      id: "alternating",
      description: "Text and media swap sides section by section.",
    },
    {
      id: "centred",
      description: "Every section in one centred column.",
    },
    {
      id: "editorial",
      description: "Asymmetric columns with a wide margin for labels.",
    },
    {
      id: "bands",
      description: "Sections sit on alternating background bands.",
    },
  ],
  button: [
    {
      id: "solid-pill",
      description: "Solid fill, fully rounded.",
    },
    {
      id: "solid-square",
      description: "Solid fill, corners from the radius token.",
    },
    {
      id: "outline",
      description: "Border only, filled on hover.",
    },
    {
      id: "text-arrow",
      description: "Text with an arrow, no box.",
    },
  ],
} as const satisfies {
  hero: Record<BriefKind, readonly LandingPartOption[]>;
} & Record<Exclude<LandingPartName, "hero">, readonly LandingPartOption[]>;

export function partOptions(
  part: LandingPartName,
  kind: BriefKind
): readonly LandingPartOption[] {
  if (part === "hero") {
    return LANDING_PARTS.hero[kind];
  }
  return LANDING_PARTS[part];
}

// Zod schemas with type and const aliases in the style of schema.ts
export const LandingVetoSchema = z.object({
  part: z.enum(LANDING_PART_NAMES),
  option: z.string(),
  reason: z.string().min(1),
  at: z.string(),
});
export type LandingVeto = z.infer<typeof LandingVetoSchema>;
export const LandingVeto = LandingVetoSchema;

export const LandingDealPartsSchema = z.object({
  hero: z.string(),
  nav: z.string(),
  footer: z.string(),
  close: z.string(),
  rhythm: z.string(),
  button: z.string(),
});
export type LandingDealParts = z.infer<typeof LandingDealPartsSchema>;
export const LandingDealParts = LandingDealPartsSchema;

export const LandingDealSchema = z.object({
  kind: BriefKindSchema,
  parts: LandingDealPartsSchema,
  vetoes: z.array(LandingVetoSchema),
  dealtAt: z.string(),
});
export type LandingDeal = z.infer<typeof LandingDealSchema>;
export const LandingDeal = LandingDealSchema;

export const LandingHistoryEntrySchema = z.object({
  project: z.string(),
  kind: BriefKindSchema,
  parts: LandingDealPartsSchema,
  dealtAt: z.string(),
});
export type LandingHistoryEntry = z.infer<typeof LandingHistoryEntrySchema>;
export const LandingHistoryEntry = LandingHistoryEntrySchema;

export const LandingHistoryFileSchema = z.object({
  entries: z.array(LandingHistoryEntrySchema),
});
export type LandingHistoryFile = z.infer<typeof LandingHistoryFileSchema>;
export const LandingHistoryFile = LandingHistoryFileSchema;

export interface DealLandingVeto {
  part: LandingPartName;
  reason: string;
}

export interface DealLandingInput {
  kind: BriefKind;
  history: readonly LandingHistoryEntry[];
  project: string;
  current?: LandingDeal | undefined;
  veto?: readonly DealLandingVeto[] | undefined;
  allowed?: Partial<Record<LandingPartName, readonly string[]>> | undefined;
  rng: () => number;
  now: string;
}

export function dealLanding(input: DealLandingInput): LandingDeal {
  const { kind, history, project, current, rng, now } = input;
  const requestedVetoes = input.veto ?? [];

  // Start from current when its kind matches, otherwise from nothing
  const matchesKind = current !== undefined && current.kind === kind;
  const currentParts = matchesKind ? current.parts : undefined;
  const accumulatedVetoes: LandingVeto[] = matchesKind
    ? [...current.vetoes]
    : [];

  // Append one veto per requested part using the currently dealt option
  // (a veto for a part with no current deal is an Error)
  const newlyVetoedParts = new Set<LandingPartName>();
  for (const req of requestedVetoes) {
    if (!currentParts) {
      throw new Error(`Cannot veto part "${req.part}" with no current deal`);
    }
    const currentOption = currentParts[req.part];
    if (!currentOption) {
      throw new Error(`Cannot veto part "${req.part}" with no current deal`);
    }
    newlyVetoedParts.add(req.part);
    accumulatedVetoes.push({
      part: req.part,
      option: currentOption,
      reason: req.reason,
      at: now,
    });
  }

  // Filter history: ignore this project and other kinds, sort by dealtAt descending
  const otherSameKindHistory = history
    .filter((entry) => entry.project !== project && entry.kind === kind)
    .slice()
    .sort((a, b) => {
      const timeA = Date.parse(a.dealtAt);
      const timeB = Date.parse(b.dealtAt);
      if (!Number.isNaN(timeA) && !Number.isNaN(timeB)) {
        return timeB - timeA;
      }
      return b.dealtAt.localeCompare(a.dealtAt);
    });

  const recentThree = otherSameKindHistory.slice(0, 3);

  const dealtParts: Record<LandingPartName, string> = {
    hero: "",
    nav: "",
    footer: "",
    close: "",
    rhythm: "",
    button: "",
  };

  for (const part of LANDING_PART_NAMES) {
    const vetoedOptionsForPart = new Set(
      accumulatedVetoes.filter((v) => v.part === part).map((v) => v.option)
    );

    const allowedForPart = input.allowed?.[part];
    const allowedSet =
      allowedForPart && allowedForPart.length > 0
        ? new Set(allowedForPart)
        : undefined;

    // Keep current option when it is not vetoed and allowed
    const canKeep =
      currentParts !== undefined &&
      !newlyVetoedParts.has(part) &&
      Boolean(currentParts[part]) &&
      !vetoedOptionsForPart.has(currentParts[part]) &&
      (allowedSet === undefined || allowedSet.has(currentParts[part]));

    if (canKeep) {
      dealtParts[part] = currentParts[part];
      continue;
    }

    // Pick new option
    const allOptions = partOptions(part, kind);
    const allowedOptions = allowedSet
      ? allOptions.filter((opt) => allowedSet.has(opt.id))
      : allOptions;
    const candidates = allowedOptions.filter(
      (opt) => !vetoedOptionsForPart.has(opt.id)
    );

    const exhaustedMessage = allowedSet
      ? `All options for part "${part}" are vetoed or excluded by the art direction`
      : `All options for part "${part}" are vetoed`;

    if (candidates.length === 0) {
      throw new Error(exhaustedMessage);
    }

    const recentOptions = new Set(
      recentThree.map((entry) => entry.parts[part]).filter(Boolean)
    );

    const preferred = candidates.filter((opt) => !recentOptions.has(opt.id));

    if (preferred.length > 0) {
      const raw = Math.floor(rng() * preferred.length);
      const idx = Math.max(0, Math.min(raw, preferred.length - 1));
      const picked = preferred[idx];
      if (!picked) {
        throw new Error(`Failed to pick preferred option for part "${part}"`);
      }
      dealtParts[part] = picked.id;
    } else {
      // Pick the candidate whose latest use is oldest (never used counts as oldest)
      const firstCandidate = candidates[0];
      if (!firstCandidate) {
        throw new Error(exhaustedMessage);
      }
      let bestCandidate = firstCandidate;
      let bestRank = -1;

      for (const candidate of candidates) {
        const firstIdx = otherSameKindHistory.findIndex(
          (entry) => entry.parts[part] === candidate.id
        );
        const rank = firstIdx === -1 ? Infinity : firstIdx;
        if (rank > bestRank) {
          bestRank = rank;
          bestCandidate = candidate;
        }
      }

      dealtParts[part] = bestCandidate.id;
    }
  }

  return {
    kind,
    parts: dealtParts,
    vetoes: accumulatedVetoes,
    dealtAt: now,
  };
}

export interface LandingDealInputScreen {
  id: string;
  html: string;
  marketing: boolean;
}

export interface LandingDealInputComponent {
  id: string;
  html: string;
}

export function validateLandingDeal(
  components: readonly LandingDealInputComponent[],
  screens: readonly LandingDealInputScreen[],
  deal: LandingDeal | null
): Issue[] {
  // a. deal null: one error per marketing screen (path screens.ID): no parts dealt; fix: call landing_deal at the guardrails stage. Return only these.
  if (!deal) {
    const issues: Issue[] = [];
    for (const screen of screens) {
      if (!screen.marketing) continue;
      issues.push({
        rule: "landing-deal",
        severity: "error",
        path: `screens.${screen.id}`,
        message: "no parts dealt",
        fix: "call landing_deal at the guardrails stage",
      });
    }
    return issues;
  }

  const issues: Issue[] = [];
  const validPartNames = new Set<string>(LANDING_PART_NAMES);

  // Components: elements check
  for (const comp of components) {
    const root = parseHtml(comp.html);
    const elements = findAll(root, (el) => el.tag !== "root");

    for (const el of elements) {
      if ("data-part" in el.attrs) {
        const partVal = el.attrs["data-part"]!;
        if (!validPartNames.has(partVal)) {
          // b. any element in a component or a marketing screen with data-part whose value is not a part name: warning
          issues.push({
            rule: "landing-deal",
            severity: "warning",
            path: `components.${comp.id}`,
            message: `Unknown data-part "${partVal}"`,
          });
        } else {
          // c. any element with data-part equal to a part name whose data-option differs from the dealt option (or is missing): error naming part, found and dealt options; fix: build the dealt option or veto it with landing_deal and a reason.
          const dealtOption = deal.parts[partVal as LandingPartName];
          const foundOption = el.attrs["data-option"];
          if (!foundOption || foundOption !== dealtOption) {
            issues.push({
              rule: "landing-deal",
              severity: "error",
              path: `components.${comp.id}`,
              message: `Part "${partVal}" has option "${foundOption ?? "missing"}", but dealt option is "${dealtOption}"`,
              fix: "build the dealt option or veto it with landing_deal and a reason",
            });
          }
        }
      }
    }
  }

  // d. components: when the kit has at least one component and no component has an element with data-part equal to one of hero, nav, footer, close, button: one warning per missing part (path components); fix: add a kit component for the dealt option.
  if (components.length > 0) {
    const kitPartsToCheck: readonly LandingPartName[] = [
      "hero",
      "nav",
      "footer",
      "close",
      "button",
    ];

    const partsInKit = new Set<string>();
    for (const comp of components) {
      const root = parseHtml(comp.html);
      const elements = findAll(root, (el) => el.tag !== "root");
      for (const el of elements) {
        if ("data-part" in el.attrs) {
          partsInKit.add(el.attrs["data-part"]!);
        }
      }
    }

    for (const part of kitPartsToCheck) {
      if (!partsInKit.has(part)) {
        issues.push({
          rule: "landing-deal",
          severity: "warning",
          path: "components",
          message: `Missing kit component for dealt part "${part}" (${deal.parts[part]})`,
          fix: "add a kit component for the dealt option",
        });
      }
    }
  }

  // Screens: non-marketing screens are not checked
  for (const screen of screens) {
    if (!screen.marketing) continue;

    const root = parseHtml(screen.html);
    const elements = findAll(root, (el) => el.tag !== "root");

    const screenParts = new Set<string>();
    let hasHeroSection = false;
    let hasCloseOrContactSection = false;

    for (const el of elements) {
      if ("data-section" in el.attrs) {
        const sectionVal = el.attrs["data-section"];
        if (sectionVal === "hero") {
          hasHeroSection = true;
        }
        if (sectionVal === "close" || sectionVal === "contact") {
          hasCloseOrContactSection = true;
        }
      }

      if ("data-part" in el.attrs) {
        const partVal = el.attrs["data-part"]!;
        screenParts.add(partVal);

        if (!validPartNames.has(partVal)) {
          // b. any element in a component or a marketing screen with data-part whose value is not a part name: warning
          issues.push({
            rule: "landing-deal",
            severity: "warning",
            path: `screens.${screen.id}`,
            message: `Unknown data-part "${partVal}"`,
          });
        } else {
          // c. any element with data-part equal to a part name whose data-option differs from the dealt option (or is missing): error naming part, found and dealt options; fix: build the dealt option or veto it with landing_deal and a reason.
          const dealtOption = deal.parts[partVal as LandingPartName];
          const foundOption = el.attrs["data-option"];
          if (!foundOption || foundOption !== dealtOption) {
            issues.push({
              rule: "landing-deal",
              severity: "error",
              path: `screens.${screen.id}`,
              message: `Part "${partVal}" has option "${foundOption ?? "missing"}", but dealt option is "${dealtOption}"`,
              fix: "build the dealt option or veto it with landing_deal and a reason",
            });
          }
        }
      }
    }

    // e. each marketing screen:
    // error for hero when screen has an element with data-section="hero" but no data-part="hero";
    if (hasHeroSection && !screenParts.has("hero")) {
      issues.push({
        rule: "landing-deal",
        severity: "error",
        path: `screens.${screen.id}`,
        message: 'Missing element with data-part="hero"',
        fix: 'Add an element with data-part="hero"',
      });
    }

    // error for each of nav, footer without an element carrying that data-part;
    for (const requiredPart of ["nav", "footer"] as const) {
      if (!screenParts.has(requiredPart)) {
        issues.push({
          rule: "landing-deal",
          severity: "error",
          path: `screens.${screen.id}`,
          message: `Missing element with data-part="${requiredPart}"`,
          fix: `Add an element with data-part="${requiredPart}"`,
        });
      }
    }

    // error for close when the screen has an element with data-section close or contact but no data-part close;
    if (hasCloseOrContactSection && !screenParts.has("close")) {
      issues.push({
        rule: "landing-deal",
        severity: "error",
        path: `screens.${screen.id}`,
        message: 'Screen has a close or contact section but is missing data-part="close"',
        fix: 'Add data-part="close" to the close section',
      });
    }

    // error when no element has data-rhythm, or its value differs from the dealt rhythm (fix: set data-rhythm on the screen root to the dealt rhythm).
    const rhythmElements = elements.filter((el) => "data-rhythm" in el.attrs);
    if (rhythmElements.length === 0) {
      issues.push({
        rule: "landing-deal",
        severity: "error",
        path: `screens.${screen.id}`,
        message: `No element has data-rhythm; expected "${deal.parts.rhythm}"`,
        fix: "set data-rhythm on the screen root to the dealt rhythm",
      });
    } else {
      for (const el of rhythmElements) {
        const foundRhythm = el.attrs["data-rhythm"];
        if (foundRhythm !== deal.parts.rhythm) {
          issues.push({
            rule: "landing-deal",
            severity: "error",
            path: `screens.${screen.id}`,
            message: `Screen data-rhythm "${foundRhythm}" does not match dealt rhythm "${deal.parts.rhythm}"`,
            fix: "set data-rhythm on the screen root to the dealt rhythm",
          });
        }
      }
    }
  }

  return issues;
}
