import * as fsPromises from "node:fs/promises";
import { createRequire } from "node:module";
import type { AxisSetting } from "@design-agent/rules";

/** The hb-subset exports this module calls (harfbuzzjs harfbuzz-subset.wasm). */
interface HbExports {
  memory: WebAssembly.Memory;
  _initialize(): void;
  malloc(size: number): number;
  free(ptr: number): void;
  hb_blob_create(data: number, length: number, mode: number, user: number, destroy: number): number;
  hb_blob_destroy(blob: number): void;
  hb_blob_get_data(blob: number, length: number): number;
  hb_blob_get_length(blob: number): number;
  hb_face_create(blob: number, index: number): number;
  hb_face_destroy(face: number): void;
  hb_face_reference_blob(face: number): number;
  hb_set_add(set: number, value: number): void;
  hb_set_clear(set: number): void;
  hb_set_invert(set: number): void;
  hb_subset_input_create_or_fail(): number;
  hb_subset_input_destroy(input: number): void;
  hb_subset_input_set(input: number, which: number): number;
  hb_subset_input_unicode_set(input: number): number;
  hb_subset_input_glyph_set(input: number): number;
  hb_subset_input_get_flags(input: number): number;
  hb_subset_input_set_flags(input: number, flags: number): void;
  hb_subset_input_pin_axis_location(input: number, face: number, tag: number, value: number): number;
  hb_subset_input_set_axis_range(
    input: number,
    face: number,
    tag: number,
    min: number,
    max: number,
    def: number
  ): number;
  hb_subset_or_fail(face: number, input: number): number;
}

const HB_MEMORY_MODE_WRITABLE = 2;
const HB_SUBSET_SETS_NAME_ID = 4;
const HB_SUBSET_SETS_NAME_LANG_ID = 5;
const HB_SUBSET_SETS_LAYOUT_FEATURE_TAG = 6;
const HB_SUBSET_FLAGS_NAME_LEGACY = 0x10;
const HB_SUBSET_FLAGS_NOTDEF_OUTLINE = 0x40;

let loaded: Promise<HbExports> | undefined;

function loadHarfbuzz(): Promise<HbExports> {
  loaded ??= (async () => {
    const require = createRequire(import.meta.url);
    const wasmPath = require.resolve("harfbuzzjs/dist/harfbuzz-subset.wasm");
    const { instance } = await WebAssembly.instantiate(await fsPromises.readFile(wasmPath));
    const hb = instance.exports as unknown as HbExports;
    hb._initialize();
    return hb;
  })();
  return loaded;
}

export function hbTag(tag: string): number {
  let v = 0;
  for (const ch of tag.padEnd(4, " ").slice(0, 4)) v = (v << 8) | ch.charCodeAt(0);
  return v >>> 0;
}

export interface HbSubsetOptions {
  /** Codepoints to keep, or "all" to keep every glyph. */
  unicodes: Set<number> | "all";
  /** Pin (number) or narrow (range) variation axes. */
  axes?: Record<string, AxisSetting>;
}

/**
 * Runs hb-subset on a TrueType/OpenType font. Every layout feature, name ID,
 * name language and legacy name record is kept, so license strings and GSUB
 * survive; only glyph coverage and the variation space change.
 */
export async function hbSubset(font: Uint8Array, options: HbSubsetOptions): Promise<Buffer> {
  const hb = await loadHarfbuzz();
  const heap = (): Uint8Array => new Uint8Array(hb.memory.buffer);
  const input = hb.hb_subset_input_create_or_fail();
  if (input === 0) throw new Error("harfbuzz could not create a subset input");
  const fontPtr = hb.malloc(font.byteLength);
  heap().set(font, fontPtr);
  const blob = hb.hb_blob_create(fontPtr, font.byteLength, HB_MEMORY_MODE_WRITABLE, 0, 0);
  const face = hb.hb_face_create(blob, 0);
  hb.hb_blob_destroy(blob);
  try {
    for (const which of [HB_SUBSET_SETS_LAYOUT_FEATURE_TAG, HB_SUBSET_SETS_NAME_ID, HB_SUBSET_SETS_NAME_LANG_ID]) {
      const set = hb.hb_subset_input_set(input, which);
      hb.hb_set_clear(set);
      hb.hb_set_invert(set);
    }
    hb.hb_subset_input_set_flags(
      input,
      hb.hb_subset_input_get_flags(input) |
        HB_SUBSET_FLAGS_NAME_LEGACY | HB_SUBSET_FLAGS_NOTDEF_OUTLINE
    );

    if (options.unicodes === "all") {
      const glyphs = hb.hb_subset_input_glyph_set(input);
      hb.hb_set_clear(glyphs);
      hb.hb_set_invert(glyphs);
      const unicodes = hb.hb_subset_input_unicode_set(input);
      hb.hb_set_clear(unicodes);
      hb.hb_set_invert(unicodes);
    } else {
      const unicodes = hb.hb_subset_input_unicode_set(input);
      for (const cp of options.unicodes) hb.hb_set_add(unicodes, cp);
    }

    for (const [tag, setting] of Object.entries(options.axes ?? {})) {
      const ok =
        typeof setting === "number"
          ? hb.hb_subset_input_pin_axis_location(input, face, hbTag(tag), setting)
          : hb.hb_subset_input_set_axis_range(
              input,
              face,
              hbTag(tag),
              setting.min,
              setting.max,
              setting.default ?? Number.NaN
            );
      if (!ok) throw new Error(`harfbuzz refused axis ${tag}; the font may not have it`);
    }

    const subset = hb.hb_subset_or_fail(face, input);
    if (subset === 0) throw new Error("harfbuzz subsetting failed");
    const result = hb.hb_face_reference_blob(subset);
    const ptr = hb.hb_blob_get_data(result, 0);
    const length = hb.hb_blob_get_length(result);
    const out = Buffer.from(heap().slice(ptr, ptr + length));
    hb.hb_blob_destroy(result);
    hb.hb_face_destroy(subset);
    if (length === 0) throw new Error("harfbuzz returned an empty font");
    return out;
  } finally {
    hb.hb_subset_input_destroy(input);
    hb.hb_face_destroy(face);
    hb.free(fontPtr);
  }
}
