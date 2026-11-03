import { describe, expect, it } from "vitest";
import { makeTarGz } from "./fixtures.js";
import { readTarGz } from "./tar.js";

describe("readTarGz", () => {
  it("reads files and strips the package/ prefix", () => {
    const files = readTarGz(makeTarGz({ "icons/a.svg": "<svg/>", "LICENSE": "MIT" }));
    expect([...files.keys()].sort()).toEqual(["LICENSE", "icons/a.svg"]);
    expect(Buffer.from(files.get("icons/a.svg") ?? []).toString()).toBe("<svg/>");
  });

  it("follows pax long names", () => {
    const long = `dist/${"x".repeat(120)}.js`;
    const files = readTarGz(makeTarGz({ [long]: "ok" }));
    expect(Buffer.from(files.get(long) ?? []).toString()).toBe("ok");
  });

  it("keeps only the files asked for", () => {
    const files = readTarGz(makeTarGz({ "a.svg": "1", "b.txt": "2" }), (p) => p.endsWith(".svg"));
    expect([...files.keys()]).toEqual(["a.svg"]);
  });

  it("reads files larger than one block", () => {
    const big = "y".repeat(1500);
    expect(Buffer.from(readTarGz(makeTarGz({ "big.txt": big, "next.txt": "n" })).get("next.txt") ?? []).toString()).toBe("n");
  });
});
