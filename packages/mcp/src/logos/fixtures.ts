import type { LogoSource } from "@design-agent/rules";
import { makeTarGz } from "../icons/fixtures.js";
import type { LoadLogoSet, LogoSet } from "./source.js";

const mono = (d: string) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path d="${d}"/></svg>`;

export const simpleIconsFixture: LogoSet = {
  source: "simple-icons",
  version: "16.38.0",
  license: "CC0 1.0 Universal\n",
  logos: [
    { name: "stripe", title: "Stripe", aliases: [], svg: mono("M2 2h20v20H2z"), width: 24, height: 24, hex: "635BFF", guidelines: "https://stripe.com/newsroom/brand-assets" },
    { name: "github", title: "GitHub", aliases: ["GH"], svg: mono("M12 2a10 10 0 1 0 0 20"), width: 24, height: 24, hex: "181717" },
    { name: "chia", title: "Chia", aliases: [], svg: mono("M4 4h4v4H4z"), width: 24, height: 24, hex: "5ECE71", license: { type: "custom", url: "https://www.chia.net/trademark-policy" } },
    { name: "thirtysecondsofcode", title: "30 seconds of code", aliases: [], svg: mono("M1 1h2v2H1z"), width: 24, height: 24, hex: "5395FD", license: { type: "CC-BY-4.0" } },
  ],
};

export const svgLogosFixture: LogoSet = {
  source: "logos",
  version: "1.2.20",
  license: "CC0 1.0 Universal\n",
  logos: [
    { name: "stripe", title: "Stripe", aliases: [], svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 214"><path fill="#635BFF" d="M0 0h512v214H0z"/></svg>', width: 512, height: 214 },
    { name: "github-icon", title: "Github", aliases: [], svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 250"><path fill="#161614" d="M0 0h256v250H0z"/></svg>', width: 256, height: 250 },
  ],
};

export function fakeLoadLogoSet(sets: LogoSet[] = [simpleIconsFixture, svgLogosFixture]): LoadLogoSet & { calls: string[] } {
  const calls: string[] = [];
  const load = async (source: LogoSource): Promise<LogoSet> => {
    calls.push(source.id);
    const set = sets.find((s) => s.source === source.id);
    if (!set) throw new Error(`no fixture for ${source.id}`);
    return set;
  };
  return Object.assign(load, { calls });
}

/** A Simple Icons tarball in the package layout. */
export function simpleIconsTarball(): Uint8Array {
  return makeTarGz({
    "data/simple-icons.json": JSON.stringify([
      { title: "Stripe", slug: "stripe", hex: "635BFF", guidelines: "https://stripe.com/newsroom/brand-assets" },
      { title: ".NET", slug: "dotnet", hex: "512BD4", aliases: { aka: ["dotnet"] }, license: { type: "MIT" } },
      { title: "Missing", slug: "missing", hex: "000000" },
    ]),
    "icons/stripe.svg": '<svg role="img" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg"><title>Stripe</title><path d="M2 2h20v20H2z"/></svg>',
    "icons/dotnet.svg": '<svg role="img" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg"><title>.NET</title><path d="M4 4h16v16H4z"/></svg>',
    "LICENSE.md": "CC0 1.0 Universal",
    "index.js": "export {}",
  });
}

/** An Iconify JSON tarball of SVG Logos. */
export function svgLogosTarball(): Uint8Array {
  return makeTarGz({
    "icons.json": JSON.stringify({
      prefix: "logos",
      width: 256,
      height: 256,
      icons: {
        stripe: { body: '<path fill="#635BFF" d="M0 0h512v214H0z"/>', width: 512, height: 214 },
        "github-icon": { body: '<path fill="#161614" d="M0 0h256v250H0z"/>', height: 250 },
        old: { body: "<path/>", hidden: true },
      },
      aliases: { "gh-icon": { parent: "github-icon" }, wide: { parent: "stripe", width: 600 } },
    }),
    LICENSE: "CC0 1.0 Universal",
  });
}
