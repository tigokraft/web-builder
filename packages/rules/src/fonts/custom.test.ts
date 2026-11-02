import { describe, expect, it } from "vitest";
import {
  CustomizeOperationSchema,
  CustomizeOperationsSchema,
  describeOperation,
  isOpenLicense,
  orderOperations,
} from "./custom.js";

describe("CustomizeOperationsSchema", () => {
  it("sorts operations into pipeline order", () => {
    const ops = orderOperations(CustomizeOperationsSchema.parse([
      { op: "spacing", tracking: 10 },
      { op: "subset", subsets: ["latin"] },
      { op: "freeze", features: ["tnum"] },
      { op: "instance", axes: { wght: { min: 400, max: 700 }, opsz: 14 } },
    ]));
    expect(ops.map((o) => o.op)).toEqual(["instance", "freeze", "subset", "spacing"]);
  });

  it("refuses duplicate operations", () => {
    const r = CustomizeOperationsSchema.safeParse([
      { op: "freeze", features: ["tnum"] },
      { op: "freeze", features: ["ss01"] },
    ]);
    expect(r.success).toBe(false);
  });

  it("refuses an empty subset and a zero spacing", () => {
    expect(CustomizeOperationSchema.safeParse({ op: "subset" }).success).toBe(false);
    expect(CustomizeOperationSchema.safeParse({ op: "spacing", tracking: 0 }).success).toBe(false);
  });

  it("refuses bad tags and ranges", () => {
    expect(CustomizeOperationSchema.safeParse({ op: "freeze", features: ["TNUM"] }).success).toBe(false);
    expect(CustomizeOperationSchema.safeParse({ op: "instance", axes: { weight: 400 } }).success).toBe(false);
    expect(
      CustomizeOperationSchema.safeParse({ op: "instance", axes: { wght: { min: 700, max: 400 } } }).success
    ).toBe(false);
    expect(
      CustomizeOperationSchema.safeParse({ op: "instance", axes: { wght: { min: 400, max: 700, default: 800 } } })
        .success
    ).toBe(false);
  });

  it("refuses multi-character sidebearing keys", () => {
    expect(
      CustomizeOperationSchema.safeParse({ op: "spacing", sidebearings: { ab: { left: 5 } } }).success
    ).toBe(false);
  });
});

describe("describeOperation", () => {
  it("describes each operation in one line", () => {
    expect(describeOperation({ op: "instance", axes: { wght: { min: 400, max: 700 }, opsz: 14 } })).toBe(
      "instance wght=400..700, opsz=14"
    );
    expect(describeOperation({ op: "freeze", features: ["tnum", "ss01"] })).toBe("freeze tnum, ss01");
    expect(describeOperation({ op: "subset", subsets: ["latin"], text: "aab" })).toBe(
      "subset subsets latin; text (2 characters)"
    );
    expect(describeOperation({ op: "spacing", tracking: 20, sidebearings: { f: { right: -10 } } })).toBe(
      'spacing tracking +20/1000 em; "f" left 0 right -10'
    );
  });
});

describe("isOpenLicense", () => {
  it("accepts OFL, Apache and UFL only", () => {
    expect(isOpenLicense("OFL-1.1")).toBe(true);
    expect(isOpenLicense("Apache-2.0")).toBe(true);
    expect(isOpenLicense("UFL-1.0")).toBe(true);
    expect(isOpenLicense("proprietary")).toBe(false);
    expect(isOpenLicense("unknown")).toBe(false);
  });
});
