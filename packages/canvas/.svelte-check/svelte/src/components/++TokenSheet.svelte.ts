///<reference types="svelte" />
;
import { store } from "../lib/canvas-state.svelte";
import {
    flattenTokens,
    contrastRatio,
    resolveDarkMode,
  } from "../lib/types";
import type { FlattenedToken } from "../lib/types";
function $$render() {

  
  
  

  let flattenedTokens = $derived(
    store.state?.tokens ? flattenTokens(store.state.tokens) : []
  );

  let tokenMap = $derived(
    new Map<string, FlattenedToken>(flattenedTokens.map((t) => [t.path, t]))
  );

  function getTokenValue(t: FlattenedToken): string {
    if (store.theme === "dark") {
      const darkVal = resolveDarkMode(t.token, tokenMap);
      if (darkVal !== undefined) return String(darkVal);
    }
    return t.resolvedValue !== undefined ? String(t.resolvedValue) : "";
  }

  // Color tokens
  let colorTokens = $derived(
    flattenedTokens.filter(
      (t) => t.path.startsWith("color.") || t.path === "color"
    )
  );

  let firstSurfaceToken = $derived(
    flattenedTokens.find(
      (t) => t.path.startsWith("color.surface.") || t.path === "color.surface"
    )
  );

  let firstSurfaceColor = $derived(
    firstSurfaceToken ? getTokenValue(firstSurfaceToken) : ""
  );

  interface ColorGroup {
    name: string;
    tokens: FlattenedToken[];
  }

  let colorGroups = $derived.by(() => {
    const groups = new Map<string, FlattenedToken[]>();
    for (const token of colorTokens) {
      const parts = token.path.split(".");
      const groupName = parts[1] ?? "other";
      const existing = groups.get(groupName);
      if (existing) {
        existing.push(token);
      } else {
        groups.set(groupName, [token]);
      }
    }
    return Array.from(groups.entries()).map(
      ([name, tokens]): ColorGroup => ({ name, tokens })
    );
  });

  // For color.on.X, find the background token color.X (or its base/default/first token).
  function onBackgroundToken(name: string): FlattenedToken | undefined {
    const exact = flattenedTokens.find((t) => t.path === `color.${name}`);
    if (exact) return exact;
    const group = flattenedTokens.filter((t) =>
      t.path.startsWith(`color.${name}.`)
    );
    return (
      group.find((t) => t.path === `color.${name}.base`) ??
      group.find((t) => t.path === `color.${name}.default`) ??
      group[0]
    );
  }

  interface ContrastResult {
    text: string;
    status: "pass" | "fail" | "neutral";
    isDivider?: boolean;
  }

  function getContrast(
    token: FlattenedToken,
    groupName: string
  ): ContrastResult | null {
    const isTextOrOn =
      groupName === "text" ||
      groupName === "on" ||
      token.path.startsWith("color.text.") ||
      token.path.startsWith("color.on.");

    const isBorder =
      groupName === "border" ||
      token.path.startsWith("color.border.");

    const isDivider =
      groupName === "divider" ||
      token.path.startsWith("color.divider.");

    if (!isTextOrOn && !isBorder && !isDivider) {
      return null;
    }

    const colorVal = getTokenValue(token);
    if (!colorVal) return null;

    let bg = firstSurfaceColor;
    if (token.path.startsWith("color.on.")) {
      const base = onBackgroundToken(token.path.slice("color.on.".length));
      if (base) bg = getTokenValue(base);
    }
    if (!bg) return null;

    const ratio = contrastRatio(colorVal, bg);
    if (ratio === null) return null;

    const text = `${ratio.toFixed(2)}:1`;

    if (isDivider) {
      return {
        text,
        status: "neutral",
        isDivider: true,
      };
    }

    if (isBorder) {
      return {
        text,
        status: ratio >= 3.0 ? "pass" : "fail",
      };
    }

    return {
      text,
      status: ratio >= 4.5 ? "pass" : "fail",
    };
  }

  // Typography tokens
  let typographyTokens = $derived(
    flattenedTokens.filter(
      (t) => t.path.startsWith("font.size.") || t.path === "font.size"
    )
  );

  // Spacing tokens
  let spacingTokens = $derived(
    flattenedTokens.filter(
      (t) =>
        t.path.startsWith("space.") ||
        t.path === "space" ||
        t.path.startsWith("spacing.")
    )
  );

  function formatSpacing(val: string): string {
    const trimmed = val.trim();
    if (/^-?\d+(\.\d+)?$/.test(trimmed)) {
      return `${trimmed}px`;
    }
    return trimmed || "0px";
  }

  // Radius tokens
  let radiusTokens = $derived(
    flattenedTokens.filter(
      (t) => t.path.startsWith("radius.") || t.path === "radius"
    )
  );

  function formatRadius(val: string): string {
    const trimmed = val.trim().toLowerCase();
    if (trimmed === "full" || trimmed === "9999" || trimmed === "9999px") {
      return "9999px";
    }
    if (/^-?\d+(\.\d+)?$/.test(trimmed)) {
      return `${trimmed}px`;
    }
    return trimmed || "0px";
  }

  // Shadow tokens
  let shadowTokens = $derived(
    flattenedTokens.filter(
      (t) =>
        t.path.startsWith("shadow.") ||
        t.path === "shadow" ||
        t.path.startsWith("elevation.")
    )
  );

  // Motion tokens
  let motionTokens = $derived(
    flattenedTokens.filter(
      (t) =>
        t.path.startsWith("motion.") ||
        t.path === "motion" ||
        t.path.startsWith("transition.") ||
        t.path.startsWith("duration.") ||
        t.path.startsWith("easing.")
    )
  );

  // Other tokens
  let otherTokens = $derived(
    flattenedTokens.filter(
      (t) =>
        !t.path.startsWith("color.") &&
        t.path !== "color" &&
        !t.path.startsWith("font.size.") &&
        t.path !== "font.size" &&
        !t.path.startsWith("space.") &&
        t.path !== "space" &&
        !t.path.startsWith("spacing.") &&
        !t.path.startsWith("radius.") &&
        t.path !== "radius" &&
        !t.path.startsWith("shadow.") &&
        t.path !== "shadow" &&
        !t.path.startsWith("elevation.") &&
        !t.path.startsWith("motion.") &&
        t.path !== "motion" &&
        !t.path.startsWith("transition.") &&
        !t.path.startsWith("duration.") &&
        !t.path.startsWith("easing.")
    )
  );
;
async () => {

 { svelteHTML.createElement("div", {   "class":`token-sheet-wrapper`,...__sveltets_2_empty({"data-theme":store.theme}),});
  if(store.state?.cssVars){
     ``;
  }

  if(flattenedTokens.length === 0){
     { svelteHTML.createElement("div", { "class":`empty-tokens`,});
       { svelteHTML.createElement("p", { "class":`empty-text`,});     }
     }
  }else{
     { svelteHTML.createElement("div", { "class":`sections-container`,});
      
      if(colorTokens.length > 0){
         { svelteHTML.createElement("section", { "class":`token-section`,});
           { svelteHTML.createElement("header", { "class":`section-heading`,});
             { svelteHTML.createElement("h2", { "class":`section-title`,});  }
            if(firstSurfaceToken){
               { svelteHTML.createElement("span", { "class":`section-note`,});
                   firstSurfaceToken.path; firstSurfaceColor;
               }
            }
           }

           { svelteHTML.createElement("div", { "class":`color-groups`,});
               for(let group of __sveltets_2_ensureArray(colorGroups)){group.name;
               { svelteHTML.createElement("div", { "class":`color-group`,});
                 { svelteHTML.createElement("h3", { "class":`group-name`,});group.name; }
                 { svelteHTML.createElement("div", { "class":`token-table`,});
                     for(let token of __sveltets_2_ensureArray(group.tokens)){token.path;
                    const val = getTokenValue(token);
                    const contrast = getContrast(token, group.name);
                     { svelteHTML.createElement("div", {       "class":`token-row`,...__sveltets_2_empty({"data-target-kind":`token`}),...__sveltets_2_empty({"data-target-id":token.path}),});
                       { svelteHTML.createElement("div", {    "class":`color-preview`,});group.name === "divider" ||
                          token.path.startsWith("color.divider.");
                         { svelteHTML.createElement("div", {     "class":`swatch`,"style":`background-color: ${val};`,}); }
                        if(group.name === "divider" || token.path.startsWith("color.divider.")){
                           { svelteHTML.createElement("div", {       "class":`divider-line-sample`,"style":`background-color: ${val};`,"aria-hidden":`true`,}); }
                        }
                       }
                       { svelteHTML.createElement("span", { "class":`token-path`,});token.path; }
                       { svelteHTML.createElement("code", { "class":`token-value`,});val; }
                      if(contrast){
                         { svelteHTML.createElement("div", { "class":`contrast-group`,});
                          if(contrast.isDivider){
                             { svelteHTML.createElement("span", {  "class":`contrast-badge neutral`,});contrast.text; }
                             { svelteHTML.createElement("span", {  "class":`contrast-label`,});   }
                          }else{
                             { svelteHTML.createElement("span", {     "class":`contrast-badge`,});contrast.status === "pass";contrast.status === "fail";
                              contrast.text;
                             }
                          }
                         }
                      }
                     }
                  }
                 }
               }
            }
           }
         }
      }

      
      if(typographyTokens.length > 0){
         { svelteHTML.createElement("section", { "class":`token-section`,});
           { svelteHTML.createElement("header", { "class":`section-heading`,});
             { svelteHTML.createElement("h2", { "class":`section-title`,});  }
           }
           { svelteHTML.createElement("div", { "class":`token-table`,});
               for(let token of __sveltets_2_ensureArray(typographyTokens)){token.path;
              const val = getTokenValue(token);
               { svelteHTML.createElement("div", {       "class":`token-row type-row`,...__sveltets_2_empty({"data-target-kind":`token`}),...__sveltets_2_empty({"data-target-id":token.path}),});
                 { svelteHTML.createElement("div", { "class":`type-preview`,});
                   { svelteHTML.createElement("span", {   "class":`sample-line`,"style":`font-size: ${val};`,});  }
                 }
                 { svelteHTML.createElement("span", { "class":`token-path`,});token.path; }
                 { svelteHTML.createElement("code", { "class":`token-value`,});val; }
               }
            }
           }
         }
      }

      
      if(spacingTokens.length > 0){
         { svelteHTML.createElement("section", { "class":`token-section`,});
           { svelteHTML.createElement("header", { "class":`section-heading`,});
             { svelteHTML.createElement("h2", { "class":`section-title`,});  }
           }
           { svelteHTML.createElement("div", { "class":`token-table`,});
               for(let token of __sveltets_2_ensureArray(spacingTokens)){token.path;
              const val = getTokenValue(token);
              const sizeCss = formatSpacing(val);
               { svelteHTML.createElement("div", {       "class":`token-row spacing-row`,...__sveltets_2_empty({"data-target-kind":`token`}),...__sveltets_2_empty({"data-target-id":token.path}),});
                 { svelteHTML.createElement("div", { "class":`spacing-bar-cell`,});
                   { svelteHTML.createElement("div", {     "class":`spacing-bar`,"style":`width: ${sizeCss};`,}); }
                 }
                 { svelteHTML.createElement("span", { "class":`token-path`,});token.path; }
                 { svelteHTML.createElement("code", { "class":`token-value`,});val; }
               }
            }
           }
         }
      }

      
      if(radiusTokens.length > 0){
         { svelteHTML.createElement("section", { "class":`token-section`,});
           { svelteHTML.createElement("header", { "class":`section-heading`,});
             { svelteHTML.createElement("h2", { "class":`section-title`,});  }
           }
           { svelteHTML.createElement("div", { "class":`token-table`,});
               for(let token of __sveltets_2_ensureArray(radiusTokens)){token.path;
              const val = getTokenValue(token);
              const radiusCss = formatRadius(val);
               { svelteHTML.createElement("div", {       "class":`token-row radius-row`,...__sveltets_2_empty({"data-target-kind":`token`}),...__sveltets_2_empty({"data-target-id":token.path}),});
                 { svelteHTML.createElement("div", { "class":`radius-preview-cell`,});
                   { svelteHTML.createElement("div", {     "class":`radius-square`,"style":`border-radius: ${radiusCss};`,}); }
                 }
                 { svelteHTML.createElement("span", { "class":`token-path`,});token.path; }
                 { svelteHTML.createElement("code", { "class":`token-value`,});val; }
               }
            }
           }
         }
      }

      
      if(shadowTokens.length > 0){
         { svelteHTML.createElement("section", { "class":`token-section`,});
           { svelteHTML.createElement("header", { "class":`section-heading`,});
             { svelteHTML.createElement("h2", { "class":`section-title`,});  }
           }
           { svelteHTML.createElement("div", { "class":`token-table`,});
               for(let token of __sveltets_2_ensureArray(shadowTokens)){token.path;
              const val = getTokenValue(token);
               { svelteHTML.createElement("div", {       "class":`token-row`,...__sveltets_2_empty({"data-target-kind":`token`}),...__sveltets_2_empty({"data-target-id":token.path}),});
                 { svelteHTML.createElement("span", { "class":`token-path`,});token.path; }
                 { svelteHTML.createElement("code", { "class":`token-value`,});val; }
               }
            }
           }
         }
      }

      
      if(motionTokens.length > 0){
         { svelteHTML.createElement("section", { "class":`token-section`,});
           { svelteHTML.createElement("header", { "class":`section-heading`,});
             { svelteHTML.createElement("h2", { "class":`section-title`,});  }
           }
           { svelteHTML.createElement("div", { "class":`token-table`,});
               for(let token of __sveltets_2_ensureArray(motionTokens)){token.path;
              const val = getTokenValue(token);
               { svelteHTML.createElement("div", {       "class":`token-row`,...__sveltets_2_empty({"data-target-kind":`token`}),...__sveltets_2_empty({"data-target-id":token.path}),});
                 { svelteHTML.createElement("span", { "class":`token-path`,});token.path; }
                 { svelteHTML.createElement("code", { "class":`token-value`,});val; }
               }
            }
           }
         }
      }

      
      if(otherTokens.length > 0){
         { svelteHTML.createElement("section", { "class":`token-section`,});
           { svelteHTML.createElement("header", { "class":`section-heading`,});
             { svelteHTML.createElement("h2", { "class":`section-title`,});  }
           }
           { svelteHTML.createElement("div", { "class":`token-table`,});
               for(let token of __sveltets_2_ensureArray(otherTokens)){token.path;
              const val = getTokenValue(token);
               { svelteHTML.createElement("div", {       "class":`token-row`,...__sveltets_2_empty({"data-target-kind":`token`}),...__sveltets_2_empty({"data-target-id":token.path}),});
                 { svelteHTML.createElement("span", { "class":`token-path`,});token.path; }
                 { svelteHTML.createElement("code", { "class":`token-value`,});val; }
               }
            }
           }
         }
      }
     }
  }
 }


};
return { props: {} as Record<string, never>, exports: {}, bindings: __sveltets_$$bindings(''), slots: {}, events: {} }}
const TokenSheet__SvelteComponent_ = __sveltets_2_fn_component($$render());
/*Ωignore_startΩ*/type TokenSheet__SvelteComponent_ = ReturnType<typeof TokenSheet__SvelteComponent_>;
/*Ωignore_endΩ*/export default TokenSheet__SvelteComponent_;