// Generates src/fonts/catalog.json from src/fonts/curated.json by reading
// google/fonts (pinned to the current main commit) and measuring font files.
// Dev tool: run with `node scripts/build-font-catalog.mjs`. Not shipped.
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import * as fontkitNs from "fontkit";

const fontkit = fontkitNs.default ?? fontkitNs;
const here = path.dirname(fileURLToPath(import.meta.url));
const curatedPath = path.resolve(here, "../src/fonts/curated.json");
const outPath = path.resolve(here, "../src/fonts/catalog.json");

const CONCURRENCY = 6;
const RETRIES = 4;

// Standard English letter frequencies (percent), a-z.
const LETTER_FREQ = {
  a: 8.167, b: 1.492, c: 2.782, d: 4.253, e: 12.702, f: 2.228, g: 2.015,
  h: 6.094, i: 6.966, j: 0.153, k: 0.772, l: 4.025, m: 2.406, n: 6.749,
  o: 7.507, p: 1.929, q: 0.095, r: 5.987, s: 6.327, t: 9.056, u: 2.758,
  v: 0.978, w: 2.36, x: 0.15, y: 1.974, z: 0.074,
};

const LICENSE_BY_TOP_DIR = {
  ofl: { id: "OFL-1.1", files: ["OFL.txt"] },
  apache: { id: "Apache-2.0", files: ["LICENSE.txt"] },
  ufl: { id: "UFL-1.0", files: ["UFL.txt", "LICENCE.txt", "LICENSE.txt"] },
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function fetchRetry(url, init, { allow404 = false, as = "text" } = {}) {
  let lastErr;
  for (let attempt = 0; attempt <= RETRIES; attempt++) {
    try {
      const res = await fetch(url, { ...init, signal: AbortSignal.timeout(90000) });
      if (res.status === 404 && allow404) return null;
      if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
      return as === "buffer" ? Buffer.from(await res.arrayBuffer()) : await res.text();
    } catch (err) {
      lastErr = err;
      if (attempt < RETRIES) await sleep(500 * 2 ** attempt);
    }
  }
  throw lastErr;
}

async function getHeadSha() {
  const headers = { Accept: "application/vnd.github.sha", "User-Agent": "design-agent-font-catalog" };
  if (process.env.GITHUB_TOKEN) headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
  const sha = (await fetchRetry("https://api.github.com/repos/google/fonts/commits/main", { headers })).trim();
  if (!/^[0-9a-f]{40}$/.test(sha)) throw new Error(`Unexpected commit SHA response: ${sha}`);
  return sha;
}

function rawUrl(sha, dir, filename) {
  const encoded = filename.split("/").map(encodeURIComponent).join("/");
  return `https://raw.githubusercontent.com/google/fonts/${sha}/${dir}/${encoded}`;
}

function parseMetadata(text) {
  const designer = /^designer:\s*"([^"]*)"/m.exec(text)?.[1];
  const category = /^category:\s*"([^"]*)"/m.exec(text)?.[1];
  if (designer === undefined || category === undefined) throw new Error("METADATA.pb missing designer or category");
  const subsets = [...text.matchAll(/^subsets:\s*"([^"]*)"/gm)].map((m) => m[1]);
  const axes = [];
  for (const m of text.matchAll(/^axes \{\n([\s\S]*?)^\}/gm)) {
    const body = m[1];
    const tag = /tag:\s*"([^"]*)"/.exec(body)?.[1];
    const min = /min_value:\s*(-?[\d.]+)/.exec(body)?.[1];
    const max = /max_value:\s*(-?[\d.]+)/.exec(body)?.[1];
    if (tag === undefined || min === undefined || max === undefined) throw new Error("METADATA.pb axes block incomplete");
    axes.push({ tag, min: Number(min), max: Number(max) });
  }
  const files = [];
  for (const m of text.matchAll(/^fonts \{\n([\s\S]*?)^\}/gm)) {
    const body = m[1];
    const style = /style:\s*"([^"]*)"/.exec(body)?.[1];
    const weight = /weight:\s*(\d+)/.exec(body)?.[1];
    const filename = /filename:\s*"([^"]*)"/.exec(body)?.[1];
    if (style === undefined || weight === undefined || filename === undefined) throw new Error("METADATA.pb fonts block incomplete");
    files.push({ filename, style, weight: Number(weight), italic: style === "italic" });
  }
  if (files.length === 0) throw new Error("METADATA.pb lists no font files");
  return { designer, category, subsets, axes, files };
}

function parseReservedFontNames(text) {
  // Only the copyright header names reserved fonts; the license body defines the term.
  const cut = text.search(/SIL OPEN FONT LICENSE Version|-{10,}/i);
  const flat = (cut > 0 ? text.slice(0, cut) : text).replace(/\s+/g, " ");
  const names = new Set();
  const quoted = /["“‘']([^"”’“‘']+)["”’']/g;
  const re = /Reserved Font Names?((?:\s*(?:,|and|&)?\s*["“‘'][^"”’“‘']+["”’'])+)/gi;
  for (const m of flat.matchAll(re)) {
    for (const q of m[1].matchAll(quoted)) {
      const name = q[1].trim();
      if (name && name.length <= 60 && !/^reserved font names?$|refers to|specified as such/i.test(name)) names.add(name);
    }
  }
  return [...names];
}

function pickMeasureFile(files) {
  const upright = files.filter((f) => !f.italic);
  if (upright.length === 0) throw new Error("no upright file");
  return [...upright].sort((a, b) => Math.abs(a.weight - 400) - Math.abs(b.weight - 400))[0];
}

function measure(font, fallbacks) {
  const upm = font.unitsPerEm;
  const os2 = font["OS/2"];
  const glyphTop = (ch) => font.glyphForCodePoint(ch.codePointAt(0)).bbox.maxY;
  let x = os2?.sxHeight ?? os2?.xHeight ?? 0;
  if (!(x > 0)) { x = glyphTop("x"); fallbacks.push("xHeight from glyph bbox"); }
  let cap = os2?.sCapHeight ?? os2?.capHeight ?? 0;
  if (!(cap > 0)) { cap = glyphTop("H"); fallbacks.push("capHeight from glyph bbox"); }
  let total = 0;
  let weightSum = 0;
  for (const [ch, freq] of Object.entries(LETTER_FREQ)) {
    total += font.glyphForCodePoint(ch.codePointAt(0)).advanceWidth * freq;
    weightSum += freq;
  }
  let widthClass = os2?.usWidthClass;
  if (typeof widthClass !== "number" || widthClass < 1) { widthClass = 5; fallbacks.push("usWidthClass defaulted to 5"); }
  const features = new Set();
  for (const table of [font.GSUB, font.GPOS]) {
    for (const f of table?.featureList ?? []) features.add(f.tag);
  }
  const r4 = (n) => Math.round(n * 10000) / 10000;
  return {
    metrics: {
      unitsPerEm: upm,
      xHeightRatio: r4(x / upm),
      capHeightRatio: r4(cap / upm),
      avgCharWidthRatio: r4(total / weightSum / upm),
      widthClass,
    },
    features: [...features].sort(),
  };
}

async function buildFamily(entry, ctx) {
  const { sha, fetchedAt, tmp } = ctx;
  const topDir = entry.dir.split("/")[0];
  const lic = LICENSE_BY_TOP_DIR[topDir];
  if (!lic) throw new Error(`unknown license folder "${topDir}"`);

  const meta = parseMetadata(await fetchRetry(rawUrl(sha, entry.dir, "METADATA.pb")));

  let licenseText = null;
  for (const name of lic.files) {
    const text = await fetchRetry(rawUrl(sha, entry.dir, name), undefined, { allow404: true });
    if (text !== null) { licenseText = text; break; }
  }
  if (licenseText === null) throw new Error(`license file ${lic.files.join("/")} not found`);
  const rfn = lic.id === "Apache-2.0" ? [] : parseReservedFontNames(licenseText);

  const target = pickMeasureFile(meta.files);
  const buf = await fetchRetry(rawUrl(sha, entry.dir, target.filename), undefined, { as: "buffer" });
  const tmpFile = path.join(tmp, `${entry.id}${path.extname(target.filename)}`);
  await writeFile(tmpFile, buf);
  let font = fontkit.openSync(tmpFile);
  if (font.fonts) font = font.fonts[0];

  const fallbacks = [];
  const { metrics, features } = measure(font, fallbacks);

  const fvar = font.variationAxes ?? {};
  const axes = meta.axes.map((a) => {
    const def = fvar[a.tag]?.default;
    if (typeof def !== "number") {
      fallbacks.push(`axis ${a.tag} default missing from fvar`);
      return { tag: a.tag, min: a.min, default: Math.min(Math.max(a.tag === "wght" ? 400 : a.min, a.min), a.max), max: a.max };
    }
    return { tag: a.tag, min: a.min, default: def, max: a.max };
  });

  const seen = new Set();
  const styles = [];
  for (const f of meta.files) {
    const key = `${f.weight}/${f.italic}`;
    if (seen.has(key)) continue;
    seen.add(key);
    styles.push({ weight: f.weight, italic: f.italic });
  }
  styles.sort((a, b) => a.weight - b.weight || Number(a.italic) - Number(b.italic));

  const wght = axes.find((a) => a.tag === "wght");
  const weights = styles.map((s) => s.weight);
  const weightRange = wght ? [wght.min, wght.max] : [Math.min(...weights), Math.max(...weights)];
  const hasItalic = styles.some((s) => s.italic) || axes.some((a) => a.tag === "ital" || a.tag === "slnt");

  return {
    record: {
      id: entry.id,
      family: entry.family,
      dir: entry.dir,
      class: entry.class,
      roles: entry.roles,
      voice: entry.voice,
      notes: entry.notes,
      license: { id: lic.id, rfn },
      designer: meta.designer,
      category: meta.category,
      axes,
      styles,
      weightRange,
      hasItalic,
      metrics,
      features,
      subsets: meta.subsets,
      files: meta.files,
      provenance: { commit: sha, fetchedAt },
    },
    fallbacks,
  };
}

async function main() {
  const curated = JSON.parse(await readFile(curatedPath, "utf8"));
  const sha = await getHeadSha();
  const fetchedAt = new Date().toISOString();
  console.log(`google/fonts @ ${sha}, ${curated.families.length} families`);
  const tmp = await mkdtemp(path.join(tmpdir(), "font-catalog-"));
  await mkdir(tmp, { recursive: true });

  const results = new Array(curated.families.length);
  const failures = [];
  let next = 0;
  async function worker() {
    while (next < curated.families.length) {
      const i = next++;
      const entry = curated.families[i];
      try {
        results[i] = await buildFamily(entry, { sha, fetchedAt, tmp });
        console.log(`ok ${entry.id}`);
        for (const fb of results[i].fallbacks) console.warn(`fallback: ${entry.id}: ${fb}`);
      } catch (err) {
        failures.push(`${entry.id} (${entry.dir}): ${err instanceof Error ? err.message : err}`);
      }
    }
  }
  try {
    await Promise.all(Array.from({ length: CONCURRENCY }, worker));
  } finally {
    await rm(tmp, { recursive: true, force: true });
  }

  if (failures.length > 0) {
    console.error(`\n${failures.length} families failed:`);
    for (const f of failures) console.error(`  - ${f}`);
    process.exit(1);
  }

  const families = results.map((r) => r.record).sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const catalog = { version: 1, generatedAt: fetchedAt, families };
  await writeFile(outPath, `${JSON.stringify(catalog, null, 2)}\n`);
  console.log(`wrote ${families.length} families to ${path.relative(process.cwd(), outPath)}`);
}

await main();
