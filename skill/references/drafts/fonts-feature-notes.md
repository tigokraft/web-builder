# Font picking and customization: feature notes (draft)

Input for a spec. Scope: catalog with pairing metadata, pairing score, specimen board, fonts review gate, customization of open-licensed fonts, OFL-compliant renaming. No glyph generation.

Tags: `[GF-API]` etc. resolve in Sources. `(own analysis)` = inference, not sourced. `(unverified)` = could not confirm from a fetched page.

## 1. Catalog metadata

### 1.1 What each source provides

Google Fonts Developer API (`GET https://www.googleapis.com/webfonts/v1/webfonts`) [GF-API]
- Per family: `family`, `variants` (e.g. `regular`, `italic`, `700`), `subsets`, `version`, `lastModified` (yyyy-MM-dd), `files` (URL per variant), `category`, `menu` (family-name-only font file), `kind`.
- On request: `axes` (array of `{tag, start, end}`) with `capability=VF`; `tags` with `capability=FAMILY_TAGS` (docs inconsistent about this value); `color_capabilities`.
- `sort` accepts `alpha`, `date`, `popularity`, `style`, `trending`. `capability=WOFF2` returns WOFF2 files.
- No license, designer, x-height, width, or language fields. Language is only coarse via `subsets`.

Google Fonts repository metadata (`METADATA.pb` per family in github.com/google/fonts) [GF-METADATA]
- Read for Inter and Fraunces: `name`, `designer`, `license` (OFL), `category` (SANS_SERIF, SERIF), `date_added`, `subsets`, `minisite_url`, `source` (`repository_url`, `commit`, `files`), `axes` (`tag`, `min`, `max`), `fonts[]` (`style`, `weight`, `filename`, `post_script_name`, `full_name`, `copyright`).
- Inter: `opsz` 14 to 32, `wght` 100 to 900. Fraunces: `SOFT` 0 to 100, `WONK` 0 to 1, `opsz` 9 to 144, `wght` 100 to 900.
- `classifications`, `stroke`, `primary_script`, `languages` were absent in both files (unverified for other families; check the proto in `googlefonts/gftools` before relying on them).
- License lives here, so the catalog must ingest the repo, not only the API. Directory names (`ofl/`, `apache/`, `ufl/`) also encode license family (own analysis).

Font files (read with fontTools `ttLib.TTFont`; tables accessed by tag, e.g. `font['OS/2']`) [fontTools-ttLib]
- `head.unitsPerEm`.
- `OS/2`: `sxHeight`, `sCapHeight` (FWORD; present in OS/2 version 2 and later), `usWeightClass`, `usWidthClass`, plus typo/win metrics [OT-OS2].
- `fvar`: axis tag, min, default, max, flags (`HIDDEN_AXIS` = do not expose to users), named instances [OT-fvar]. Registered tags: `ital`, `opsz`, `slnt`, `wdth`, `wght`; foundry axes are uppercase tags, e.g. `SOFT`, `WONK` [OT-axisreg].
- `STAT`: axis and instance labels. Required in variable fonts [OT-fvar].
- `name`: ID 0 copyright, 9 designer, 13 license description, 14 license URL, 16/17 typographic family and subfamily, 25 variations PostScript prefix [OT-name].
- `GSUB` feature tags (`tnum`, `pnum`, `lnum`, `onum`, `smcp`, `zero`, `ss01` ...), `GPOS` (`kern`), `cmap` (coverage) (own analysis; table names standard).
- `post.isFixedPitch`, `post.italicAngle`, `hhea` ascent/descent/lineGap (own analysis).

### 1.2 Record schema (proposal)

```jsonc
{
  "id": "inter",                       // slug
  "family": "Inter",
  "source": "google-fonts",            // google-fonts | user-upload | local
  "license": { "id": "OFL-1.1", "rfn": ["Inter"] /* [] if none, null if unknown */, "licenseText": "path or url" },
  "designer": "Rasmus Andersson",
  "category": "SANS_SERIF",            // Google value
  "class": "neo-grotesque",            // curated, Vox-ATypI vocabulary, see typography.md
  "roles": ["text", "ui", "display"],  // curated
  "voice": ["neutral", "technical"],   // curated mood tags
  "styles": [{ "weight": 400, "italic": false }],
  "axes": [{ "tag": "wght", "min": 100, "default": 400, "max": 900 },
           { "tag": "opsz", "min": 14, "default": 14, "max": 32 }],
  "namedInstances": ["Regular", "Bold"],
  "weightRange": [100, 900],
  "widthClass": 5,
  "metrics": { "unitsPerEm": 2048, "xHeightRatio": 0.0, "capHeightRatio": 0.0,
               "avgCharWidthRatio": 0.0, "strokeContrast": 0.0 },
  "features": ["tnum", "pnum", "lnum", "onum", "zero", "ss01"],
  "numerals": { "defaultFigures": "lining|oldstyle", "defaultSpacing": "tabular|proportional" },
  "scripts": ["latin", "latin-ext", "cyrillic"],      // GF subsets
  "languages": ["en", "pt", "es"],                    // derived from cmap (see 1.3)
  "files": [{ "path": "...", "format": "woff2", "bytes": 0 }],
  "relations": { "superfamily": null, "sameDesigner": [] },
  "provenance": { "repo": "...", "commit": "...", "fetchedAt": "..." }
}
```

### 1.3 Derived fields

- `xHeightRatio = OS/2.sxHeight / head.unitsPerEm`. If `sxHeight` is 0 or the table is version < 2, measure the glyph `x` bounds from outlines (fontTools pens; own analysis).
- `capHeightRatio = OS/2.sCapHeight / unitsPerEm`, same fallback with glyph `H`.
- `avgCharWidthRatio`: advance widths from `hmtx` of lowercase a to z, weighted by letter frequency, divided by `unitsPerEm`. Used to convert measure from characters to pixels (own analysis).
- `strokeContrast`: ratio of vertical to horizontal stem thickness measured on `o` or `n` (own analysis; heuristic, validate against hand-labelled low/high contrast faces).
- `languages`: test `cmap` coverage against per-language required characters. Tool choice open (unverified; evaluate Google's language data and Shaperglot before building your own).
- `class` and `roles`: curate for the shortlist the product actually offers. Starting set: Typewolf's 40 Google Fonts list (DM Sans, Inter, Space Grotesk, Work Sans, Fraunces, Source Serif Pro, Lora, Spectral, IBM Plex Sans, Manrope and others) [Typewolf-GF] and the fonts the kb already uses.
- Catalog size: ship a curated 60 to 150 families, not all of Google Fonts (own analysis); search over thousands produces weak picks and a heavy review gate.

## 2. Pairing score heuristic

Inputs: brief (voice tags, languages, product type), two candidate records (A = heading/display, B = body/UI), or one record for single-family.

Steps
1. Gate (fail = reject, no score):
   - license id is OFL, Apache-2.0, or UFL and not "unknown";
   - B covers brief languages (`languages` ⊇ brief);
   - B role includes `text` or `ui`; B has regular, italic (or `ital`/`slnt` axis), and bold, or `wght` range covering 400 to 700 [Typewolf-GF];
   - B is not display-only, script, or blackletter;
   - estimated first-load WOFF2 bytes of A + B at most 150 KB (see `typography.md` `font-payload`).
2. Single-family shortcut: if one family has `roles` ⊇ {display, text} and wght range ≥ 300 to 700, score the pair as A = B and skip steps 3 to 5; add the superfamily bonus in step 6.
3. Contrast of class (0 to 30):
   - different group (serif vs sans, or text vs display, or sans vs mono): 30;
   - same group, different sub-class with clear difference (e.g. geometric sans + humanist sans): 15;
   - same sub-class, different family: 0 (reads as a near-miss) (own analysis; consistent with Google's "different enough, not too different" framing [GF-Pairing, search summary]).
4. Proportion match (0 to 25):
   - `d = |xHeightRatio_A − xHeightRatio_B| / max(...)`: d ≤ 0.04 gives 25; ≤ 0.08 gives 18; ≤ 0.15 gives 8; more gives 0 and set `needsSizeAdjust = true` with the factor `xB/xA` for `font-size-adjust`/`size-adjust` [MDN-size-adjust];
   - subtract 5 if |widthClass difference| ≥ 2;
   - subtract 5 if both have high stroke contrast.
5. Role fit (0 to 15): B stroke contrast low to moderate, large counters, adequate x-height [Typewolf-GF] (+8); A or B has an `opsz` axis or distinct Text/Display cuts (+4); A reaches weight ≥ 600 (+3).
6. Shared origin (0 to 10): same family 10; same superfamily 10; same designer or foundry 6 [GF-Pairing, search summary]; otherwise 0.
7. Voice match (0 to 15): overlap between brief voice tags and the union of A/B `voice`, scaled.
8. Penalties: −10 if third text/display family; −5 if either lacks `tnum` and the brief is data-heavy; −5 if variable range unused (file bigger than needed).
9. Output: total 0 to 100 plus ordered reasons. ≥ 70 accept; 50 to 69 accept with `needsSizeAdjust` or a warning; < 50 reject and propose the best-scoring alternative.

Notes
- Weights are initial. Calibrate on a gold set of 30 to 50 pairs from Typewolf and Fonts In Use [Typewolf-GF, FontsInUse]. Record accept/reject by a human and fit weights.
- The score ranks candidates; the review gate (section 5) decides.
- The specimen board shows the final pair rendered at real sizes, since final judgement is visual [GF-xheight, search summary].

## 3. OFL rules for modified fonts

Source of rules: license text [OFL-text] and FAQ [OFL-FAQ]. FAQ numbers below are the entries cited in the fetched summary; confirm entry numbers when writing legal-facing copy. Not legal advice.

Always
- Keep copyright notices; add your own line (FAQ 3.1). Keep trademark notices (3.7).
- Ship the license text with every distributed copy, as a separate file, readable header, or user-visible metadata [OFL-text]. A license URL in metadata alone is legally sufficient but discouraged (FAQ 1.10).
- Modified and unmodified fonts stay under OFL when redistributed; no other license on the font software [OFL-text] (FAQ 3.5).
- Do not sell the font on its own. Selling inside a larger bundle or product is allowed [OFL-text] (FAQ 1.5, 1.6). Template/kit output that contains the font as a part is a bundle (own analysis; confirm with counsel).
- Do not use original authors' names to promote or endorse the modified font. Crediting contributions is allowed [OFL-text] (FAQ 1.19).

Reserved Font Names (RFN)
- Authors choose RFNs; nothing is reserved by default (FAQ 5.6, 5.7). Detect them by searching the copyright notice (name ID 0), license description (ID 13), and `OFL.txt` for "Reserved Font Name".
- If RFNs are declared: a Modified Version must use a different public and internal name, even for a tiny change (FAQ 3.1). Public commits or branches count as redistribution (3.8). Rebuilding with changed font data is a modification (5.9).
- A derivative may not use an RFN as a full word; fragments are allowed but discouraged (5.4). RFNs cannot identify the derivative to users, including in font menus (5.3).
- If no RFN is declared: renaming is not required by the license (own analysis from FAQ 5.7). Policy: rename anyway, to avoid clashing with a user-installed original and to avoid implying the original.
- Authors can grant separate written permission to use RFNs (5.8). We never assume it.

What counts as modification
- Instancing, feature freezing, spacing edits, and metric edits all change font data and count as Modified Versions.
- Subsetting a web font is a modification; RFNs usually cannot be kept (FAQ 2.6). Optimizations that preserve Functional Equivalence may keep them (2.7, 2.8). WOFF conversion keeps the name only if the data is unchanged apart from compression and metadata matches (2.2).
- Serving via CSS `@font-face` is distribution, not embedding (2.1, 2.10), so web delivery of the file triggers the same conditions.
- Customization done purely in CSS (`font-variation-settings`, `font-feature-settings`, `letter-spacing`, `size-adjust`) leaves the file unmodified, so no rename applies (own analysis). Prefer CSS for anything that does not need a baked file.

Renaming policy (proposal)
- Public name: `<Slug> <Role>` with no word from the original name and no RFN word, e.g. `Acme Text`. Put the original credit in the license/credits file, not in the font name.
- Keep name IDs 0, 13, 14 and OFL text; append own copyright to ID 0; set ID 5 to a new `Version x.y` string; ID 8/9/11/12 stay unless owner.
- Provenance file next to each derived font: original family, version, source URL, commit, operations applied, tool versions, RFN list, date.

## 4. Customization feasibility with fontTools

| Customization | Feasible | Tool or module | Notes |
|---|---|---|---|
| Pin axes to one value (static instance) | Yes | `fontTools.varLib.instancer`, `instantiateVariableFont(font, {"wght": 450, "wdth": 90})`; CLI `fonttools varLib.instancer font.ttf wght=450 wdth=90` | All axes pinned gives a font with no `fvar`. Unmentioned axes stay variable unless `static=True` / `--static` [fontTools-instancer] |
| Restrict axis range (smaller file) | Yes | same, tuple `(min, max)` or CLI `wght=400:700` | Drops variation regions outside range (instancing level L3) [fontTools-instancer] |
| Move axis default | Yes | same, tuple `(min, default, max)` | Level L4 [fontTools-instancer] |
| Drop an axis at its default | Yes | same, value `None` or `axis=drop` | Level L1 [fontTools-instancer] |
| Keep `opsz` | Yes | leave unspecified | Preferred for text/display range |
| Freeze OpenType features into defaults (`onum`, `tnum`, `smcp`, `zero`, `ss01`) | Partly | `pyftfeatfreeze` from PyPI `opentype-feature-freezer`; flags `-f` tags, `-s` script, `-l` language, `-S` add name suffix, `-U` custom suffix, `-R 'old,new'` rename strings, `-i` update version string | Only GSUB single (type 1) and alternate (type 3) substitutions, also inside extension lookups; ligature, multiple, chaining are not processed. Works by remapping `cmap`. Apache-2.0 [Freezer] |
| Freeze on a variable font | Unverified | Instance first (`instancer`), then freeze | The README does not state variable support; own analysis recommends this order |
| Subset glyphs and layout features | Yes | `fontTools.subset` / `pyftsubset`: `--unicodes=`, `--layout-features[+\|-]=`, `--flavor=woff2`, `--name-IDs[+\|-]=`, `--drop-tables[+\|-]=`, `--glyph-names`, `--desubroutinize` | Defaults keep `calt, kern, liga, mark, mkmk`; keep `tnum`, `onum` etc. explicitly. Default name table keeps only IDs 0 to 6 unless `--name-IDs` widened, so license IDs 13 and 14 are dropped by default: pass `--name-IDs='*'` or add 13,14 [fontTools-subset] |
| WOFF2 output | Yes | `pyftsubset --flavor=woff2` (needs Brotli) | [fontTools-subset] |
| Rename family | Yes | `TTFont['name']` table: `setName(string, nameID, platformID, platEncID, langID)`, `removeNames(...)` | Set IDs 1, 2, 3, 4, 6, 16, 17 on all platform records (3/1/0x409 and 1/0/0), and ID 25 for variable fonts [fontTools-name, OT-name] |
| Rename a variable font | Yes | same, plus the `fvar` named-instance name IDs and `STAT` labels | `instancer(..., updateFontNames=True)` updates `name` and style bits from STAT; raises `ValueError` if STAT or the needed axis value table is missing [fontTools-instancer] |
| Overlap handling in static instances | Yes | `instancer` `overlap=OverlapMode.REMOVE` (needs `skia-pathops`), default `KEEP_AND_SET_FLAGS` | Overlap flags matter on some Apple renderers [fontTools-instancer] |
| Spacing tweak baked in (tracking, sidebearings) | Custom code | `fontTools.ttLib`: edit `hmtx` advances and shift glyph coordinates in `glyf`/CFF; scale `GPOS` kerning values | No stock CLI found. Higher risk (hinting, composites, mark positioning) (own analysis). Prefer CSS `letter-spacing` |
| Vertical metrics (line gap, ascent, descent) | Yes | edit `hhea` and `OS/2` fields; or CSS `ascent-override` / `descent-override` / `line-gap-override` | CSS route needs no font modification [MDN-size-adjust] (override descriptors named, page not read) |
| Scale unitsPerEm | Possible | `fontTools.ttLib.scaleUpem` (unverified) | Rarely needed |
| Change x-height or glyph shapes | No | n/a | Out of scope: no glyph editing or generation |
| Merge two fonts | Possible, out of scope | `fonttools merge` / `pyftmerge` [fontTools-index] | Skip |
| Inspect/debug | Yes | `ttx`, `TTFont.saveXML` [fontTools-index, fontTools-ttLib] | For review-gate reports |

Recommended pipeline (own analysis)
1. Prefer CSS-only customization. If it suffices, ship the original files and stop (no rename).
2. If a baked file is needed: `instancer` (pin/restrict axes) → feature freeze (only if CSS cannot do it) → `pyftsubset` (languages from the brief, `--flavor=woff2`, keep required features and name IDs 0 to 14) → rename via `name` table → write provenance + license files → run validation.
3. Validate: reopen with `TTFont`; assert no remaining RFN word in name IDs 1, 2, 3, 4, 6, 16, 17, 25 and in `fvar`/`STAT` labels; assert name IDs 0 and 13/14 survive; assert expected axes/features present; render specimen.

## 5. Fonts review gate (proposal)

Runs after the specimen board and before the UI kit stage, like the existing gates.

Check automatically
- License gate: id allowed; RFN list parsed; if derived, RFN absent from every public name; license file shipped.
- Coverage: all brief languages and all characters in the brief copy render without fallback.
- Payload: files, bytes, `font-display`, WOFF2, fallback metrics (see `typography.md` rule ids `font-display`, `font-woff2`, `font-payload`, `font-files`, `fallback-metrics`).
- Features requested by tokens exist (`tabular-nums` → `tnum`, etc.): `numeral-feature-support`.
- Pair score ≥ 70, or accepted with a recorded size-adjust.
- Axis sanity: `opsz` not pinned (`optical-size-auto`).

Show on the specimen board (human check)
- Pair at body, heading, display, label and caption sizes, light and dark.
- Numerals in a table, uppercase tracked label, bold/italic runs, long paragraph at the target measure.
- The brief's real strings, including longest words and accented characters for the brief languages.
- Before/after for any customization, with the list of operations applied.

## 6. Open questions
- Which languages tool derives `languages` from `cmap`?
- Are `classifications` and `stroke` present in other `METADATA.pb` files, and what is their vocabulary? Two files checked had neither.
- Does `pyftfeatfreeze` accept variable fonts? Test before documenting.
- Curated catalog size and who maintains `class`, `roles`, `voice`.
- Whether user-uploaded fonts are in scope; if yes, license detection must handle non-OFL licenses and refuse modification.
- Legal read on whether exported UI kits count as a "larger bundle" under OFL 1.5/1.6.

## Sources
- [GF-API] https://developers.google.com/fonts/docs/developer_api
- [GF-CSS2] https://developers.google.com/fonts/docs/css2
- [GF-METADATA] https://raw.githubusercontent.com/google/fonts/main/ofl/inter/METADATA.pb and https://raw.githubusercontent.com/google/fonts/main/ofl/fraunces/METADATA.pb
- [GF-xheight] https://fonts.google.com/knowledge/choosing_type/exploring_x_height_the_em_square (search summary only)
- [GF-Pairing] https://fonts.google.com/knowledge/choosing_type/pairing_typefaces (search summary only)
- [Typewolf-GF] https://www.typewolf.com/google-fonts
- [FontsInUse] https://fontsinuse.com/about
- [MDN-size-adjust] https://developer.mozilla.org/en-US/docs/Web/CSS/@font-face/size-adjust
- [OFL-text] https://openfontlicense.org/open-font-license-official-text/
- [OFL-FAQ] https://openfontlicense.org/ofl-faq/
- [fontTools-instancer] https://fonttools.readthedocs.io/en/latest/varLib/instancer.html
- [fontTools-subset] https://fonttools.readthedocs.io/en/latest/subset/index.html
- [fontTools-ttLib] https://fonttools.readthedocs.io/en/latest/ttLib/ttFont.html
- [fontTools-name] https://fonttools.readthedocs.io/en/latest/ttLib/tables/_n_a_m_e.html
- [fontTools-index] https://fonttools.readthedocs.io/en/latest/index.html
- [Freezer] https://github.com/twardoch/fonttools-opentype-feature-freezer (also https://pypi.org/project/opentype-feature-freezer/)
- [OT-OS2] https://learn.microsoft.com/en-us/typography/opentype/spec/os2
- [OT-name] https://learn.microsoft.com/en-us/typography/opentype/spec/name
- [OT-fvar] https://learn.microsoft.com/en-us/typography/opentype/spec/fvar
- [OT-axisreg] https://learn.microsoft.com/en-us/typography/opentype/spec/dvaraxisreg
