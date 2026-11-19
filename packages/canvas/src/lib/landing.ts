import {
  LANDING_PART_NAMES,
  partOptions,
  type LandingDeal,
  type LandingPartName,
} from "@design-agent/rules";

export interface DealPartVeto {
  option: string;
  reason: string;
}

export interface DealRow {
  part: LandingPartName;
  option: string;
  description: string;
  vetoes: DealPartVeto[];
}

export function dealRows(deal: LandingDeal): DealRow[] {
  return LANDING_PART_NAMES.map((part) => {
    const option = deal.parts[part] ?? "";
    let description = "";
    try {
      const options = partOptions(part, deal.kind);
      const match = options?.find((opt) => opt.id === option);
      if (match) {
        description = match.description;
      }
    } catch {
      description = "";
    }

    const vetoes: DealPartVeto[] = (deal.vetoes ?? [])
      .filter((v) => v.part === part)
      .map((v) => ({
        option: v.option,
        reason: v.reason,
      }));

    return {
      part,
      option,
      description,
      vetoes,
    };
  });
}
