///<reference types="svelte" />
;
import { onMount } from "svelte";
import { getInspirationCapture, subscribe } from "../lib/api";
import { flattenTokens } from "../lib/types";
import type { Inspiration, InspirationCapture } from "../lib/types";
import IssueList from "./IssueList.svelte";
;

  interface InspirationCardProps {
    item: Inspiration;
  };function $$render() {

  
  
  
  
  


  let { item }: InspirationCardProps = $props();

  let capture = $state<InspirationCapture | null>(null);
  let showIssues = $state(false);

  function getHost(it: Inspiration): string {
    if (it.kind !== "url") {
      return it.source;
    }
    try {
      const src =
        it.source.startsWith("http://") || it.source.startsWith("https://")
          ? it.source
          : `https://${it.source}`;
      const u = new URL(src);
      return u.hostname.replace(/^www\./, "");
    } catch {
      return it.source;
    }
  }

  let host = $derived(getHost(item));

  function loadCapture(): void {
    if (item.status === "failed") return;
    void getInspirationCapture(item.id)
      .then((data) => {
        capture = data;
      })
      .catch(() => {
        // Defensive fallback if capture fetch fails
      });
  }

  onMount(() => {
    loadCapture();
    const unsub = subscribe(() => {
      if (!capture && item.status !== "failed") {
        loadCapture();
      }
    });
    return () => {
      unsub();
    };
  });

  function getScreenshotUrl(path?: string): string {
    if (!path) return "";
    const basename = path.split("/").pop() ?? path;
    return `/inspiration/${encodeURIComponent(basename)}`;
  }

  const DESKTOP_DIMS = { width: 1440, height: 900 };
  const MOBILE_DIMS = { width: 390, height: 844 };

  function getShotDimensions(viewport?: string): {
    width: number;
    height: number;
  } {
    if (viewport === "mobile") {
      return MOBILE_DIMS;
    }
    return DESKTOP_DIMS;
  }

  let screenshots = $derived(
    item.screenshots ?? capture?.screenshots ?? []
  );

  let desktopShot = $derived(
    screenshots.find((s) => s.viewport === "desktop") ??
      (screenshots.length > 0 && screenshots[0]?.viewport !== "mobile"
        ? screenshots[0]
        : undefined)
  );

  let mobileShot = $derived(
    screenshots.find((s) => s.viewport === "mobile")
  );

  let extraShots = $derived(
    screenshots.filter((s) => s !== desktopShot && s !== mobileShot)
  );

  function getPageTitle(
    shot: { path?: string; url?: string; viewport?: string },
    idx: number
  ): string {
    const page = capture?.pages?.find(
      (p) => p.url === shot.url && p.viewport === shot.viewport
    );
    return page?.title || `Page ${idx + 1}`;
  }

  let traits = $derived(
    item.traits && item.traits.length > 0
      ? item.traits
      : capture?.traits ?? []
  );

  let measured = $derived(capture?.measured);

  function formatShare(share?: number): string {
    if (share === undefined) return "";
    const val = share > 1 ? share : share * 100;
    return `${Math.round(val)}%`;
  }

  let expandedRoles = $state<Record<string, boolean>>({});

  function toggleRoleExpanded(role: string): void {
    expandedRoles[role] = !expandedRoles[role];
  }

  const ROLES = ["text", "surface", "accent", "border"] as const;

  let colorGroups = $derived.by(() => {
    const colors = measured?.colors ?? [];
    const map = new Map<string, Map<string, { hex: string; share?: number }>>();
    for (const r of ROLES) {
      map.set(r, new Map());
    }

    for (const c of colors) {
      if (!c.hex) continue;
      const roles = c.roles ?? [];
      for (const r of roles) {
        const roleKey = r.role?.toLowerCase();
        if (roleKey && map.has(roleKey)) {
          const roleMap = map.get(roleKey)!;
          const existing = roleMap.get(c.hex);
          if (!existing || (r.share ?? 0) > (existing.share ?? 0)) {
            roleMap.set(c.hex, { hex: c.hex, share: r.share });
          }
        }
      }
    }

    return ROLES.map((role) => {
      const colors = Array.from(map.get(role)?.values() ?? []);
      colors.sort((a, b) => (b.share ?? 0) - (a.share ?? 0));
      return {
        role,
        colors,
      };
    }).filter((g) => g.colors.length > 0);
  });

  let sortedSizes = $derived.by(() => {
    const sizes = measured?.fonts?.sizes ?? [];
    return [...sizes].sort((a, b) => (a.px ?? 0) - (b.px ?? 0));
  });

  let suggested = $derived(capture?.suggested);
  let tokenCount = $derived.by(() => {
    const tokens = suggested?.tokens;
    if (!tokens || typeof tokens !== "object") return 0;
    try {
      return flattenTokens(
        tokens as import("@design-agent/rules").TokensFile
      ).length;
    } catch {
      return 0;
    }
  });
  let issues = $derived(suggested?.validation?.issues ?? []);
  let errorCount = $derived(
    issues.filter((i) => i.severity === "error").length
  );
  let warningCount = $derived(
    issues.filter((i) => i.severity === "warning").length
  );
;
async () => {

 { svelteHTML.createElement("div", { "class":`card-content`,});
  if(item.status === "failed" || item.error){
     { svelteHTML.createElement("div", {       "class":`state-box failed-box`,...__sveltets_2_empty({"data-target-kind":`inspiration`}),...__sveltets_2_empty({"data-target-id":item.id}),});
       { svelteHTML.createElement("p", { "class":`error-text`,});item.error || "Capture failed"; }
     }
  } else if (item.status === "pending"){
     { svelteHTML.createElement("div", {       "class":`state-box pending-box`,...__sveltets_2_empty({"data-target-kind":`inspiration`}),...__sveltets_2_empty({"data-target-id":item.id}),});
       { svelteHTML.createElement("p", { "class":`pending-text`,});  }
     }
  }else{
    
    if(screenshots.length > 0){
       { svelteHTML.createElement("div", { "class":`screenshots-section`,});
         { svelteHTML.createElement("div", { "class":`main-shots-row`,});
          if(desktopShot){
            const dims = getShotDimensions(desktopShot.viewport ?? "desktop");
             { svelteHTML.createElement("div", {  "class":`desktop-shot-col`,});!!mobileShot;
               { svelteHTML.createElement("img", {             "loading":`lazy`,"src":getScreenshotUrl(desktopShot.path),"alt":`Screenshot of ${host} at desktop width`,"width":dims.width,"height":dims.height,"class":`screenshot-img`,});}
             }
          }

          if(mobileShot){
            const dims = getShotDimensions(mobileShot.viewport ?? "mobile");
             { svelteHTML.createElement("div", { "class":`mobile-shot-col`,});
               { svelteHTML.createElement("img", {             "loading":`lazy`,"src":getScreenshotUrl(mobileShot.path),"alt":`Screenshot of ${host} at mobile width`,"width":dims.width,"height":dims.height,"class":`screenshot-img`,});}
             }
          }
         }

        if(extraShots.length > 0){
           { svelteHTML.createElement("div", { "class":`extra-shots-row`,});
                for(let shot of __sveltets_2_ensureArray(extraShots)){let idx = 1;shot.path ?? idx;
              const dims = getShotDimensions(shot.viewport);
               { svelteHTML.createElement("div", { "class":`extra-shot-item`,});
                 { svelteHTML.createElement("img", {             "loading":`lazy`,"src":getScreenshotUrl(shot.path),"alt":getPageTitle(shot, idx),"width":dims.width,"height":dims.height,"class":`extra-img`,});}
                 { svelteHTML.createElement("span", { "class":`extra-title`,});getPageTitle(shot, idx); }
               }
            }
           }
        }
       }
    }

    
    if(traits.length > 0){
       { svelteHTML.createElement("div", { "class":`section-group`,});
         { svelteHTML.createElement("h3", { "class":`section-title`,});  }
         { svelteHTML.createElement("div", { "class":`traits-list`,});
             for(let trait of __sveltets_2_ensureArray(traits)){trait;
             { svelteHTML.createElement("div", {       "class":`trait-row`,...__sveltets_2_empty({"data-target-kind":`inspiration`}),...__sveltets_2_empty({"data-target-id":item.id}),});
              trait;
             }
          }
         }
       }
    }

    
    if(measured){
       { svelteHTML.createElement("div", { "class":`section-group`,});
         { svelteHTML.createElement("h3", { "class":`section-title`,});  }

        
        if((measured.fonts?.families?.length ?? 0) > 0){
           { svelteHTML.createElement("div", { "class":`subsection`,});
             { svelteHTML.createElement("span", { "class":`sub-label`,});  }
             { svelteHTML.createElement("div", { "class":`chips-wrap`,});
                 for(let fam of __sveltets_2_ensureArray(measured.fonts?.families ?? [])){fam.family;
                const sharePct = formatShare(fam.share);
                 { svelteHTML.createElement("span", {       "class":`data-chip`,...__sveltets_2_empty({"data-target-kind":`inspiration`}),...__sveltets_2_empty({"data-target-id":item.id}),});
                  fam.family;sharePct ? ` ${sharePct}` : "";
                 }
              }
             }
           }
        }

        
        if(sortedSizes.length > 0){
           { svelteHTML.createElement("div", { "class":`subsection`,});
             { svelteHTML.createElement("span", { "class":`sub-label`,});  }
             { svelteHTML.createElement("div", { "class":`chips-wrap`,});
                 for(let s of __sveltets_2_ensureArray(sortedSizes)){s.px;
                 { svelteHTML.createElement("span", {       "class":`data-chip size-chip`,...__sveltets_2_empty({"data-target-kind":`inspiration`}),...__sveltets_2_empty({"data-target-id":item.id}),});
                  s.px;
                 }
              }
             }
           }
        }

        
        if(colorGroups.length > 0){
           { svelteHTML.createElement("div", { "class":`subsection`,});
             { svelteHTML.createElement("span", { "class":`sub-label`,});  }
             { svelteHTML.createElement("div", { "class":`color-roles-col`,});
                 for(let group of __sveltets_2_ensureArray(colorGroups)){group.role;
                const isExpanded = !!expandedRoles[group.role];
                const displayedColors = isExpanded
                  ? group.colors
                  : group.colors.slice(0, 6);
                 { svelteHTML.createElement("div", { "class":`color-role-row`,});
                   { svelteHTML.createElement("span", {  "class":`role-name`,});group.role === "border"
                      ? "Borders and dividers"
                      : group.role.charAt(0).toUpperCase() +
                        group.role.slice(1); }
                   { svelteHTML.createElement("div", { "class":`swatches-wrap`,});
                       for(let col of __sveltets_2_ensureArray(displayedColors)){col.hex;
                       { svelteHTML.createElement("div", {       "class":`color-swatch-item`,...__sveltets_2_empty({"data-target-kind":`inspiration`}),...__sveltets_2_empty({"data-target-id":item.id}),});
                         { svelteHTML.createElement("div", {     "class":`swatch-box`,"style":`background-color: ${col.hex};`,}); }
                         { svelteHTML.createElement("span", { "class":`hex-label`,});col.hex; }
                        if(col.share !== undefined){
                           { svelteHTML.createElement("span", { "class":`share-label`,});formatShare(col.share); }
                        }
                       }
                    }

                    if(group.colors.length > 6){
                       { svelteHTML.createElement("button", {     "class":`toggle-role-btn`,"onclick":() => toggleRoleExpanded(group.role),});
                        isExpanded
                          ? "Show fewer"
                          : `Show all ${group.colors.length}`;
                       }
                    }
                   }
                 }
              }
             }
           }
        }

        
        if((measured.radii?.length ?? 0) > 0){
           { svelteHTML.createElement("div", { "class":`subsection`,});
             { svelteHTML.createElement("span", { "class":`sub-label`,});  }
             { svelteHTML.createElement("div", { "class":`chips-wrap`,});
                 for(let rad of __sveltets_2_ensureArray(measured.radii ?? [])){rad.value;
                const isFull = rad.value === "full";
                const radVal = isFull ? "9999px" : `${rad.value ?? 0}px`;
                 { svelteHTML.createElement("div", {       "class":`data-chip radius-chip`,...__sveltets_2_empty({"data-target-kind":`inspiration`}),...__sveltets_2_empty({"data-target-id":item.id}),});
                   { svelteHTML.createElement("div", {      "class":`radius-preview`,"style":`border-radius: ${radVal};`,});isFull; }
                   { svelteHTML.createElement("span", { "class":`chip-text`,});
                    isFull ? "Full" : `${rad.value}px`;
                   }
                 }
              }
             }
           }
        }

        
        if(measured.spacing){
           { svelteHTML.createElement("div", { "class":`subsection`,});
             { svelteHTML.createElement("span", { "class":`sub-label`,});  }
             { svelteHTML.createElement("div", { "class":`spacing-content`,});
              if(measured.spacing.onGridShare !== undefined){
                 { svelteHTML.createElement("span", { "class":`grid-share-label`,});
                  formatShare(measured.spacing.onGridShare);  
                 }
              }
              if((measured.spacing.commonSteps?.length ?? 0) > 0){
                 { svelteHTML.createElement("div", { "class":`spacing-bars-wrap`,});
                     for(let step of __sveltets_2_ensureArray(measured.spacing.commonSteps ?? [])){step;
                     { svelteHTML.createElement("div", {       "class":`spacing-step-item`,...__sveltets_2_empty({"data-target-kind":`inspiration`}),...__sveltets_2_empty({"data-target-id":item.id}),});
                       { svelteHTML.createElement("div", {     "class":`spacing-bar`,"style":`width: ${step}px;`,}); }
                       { svelteHTML.createElement("span", { "class":`step-num`,});step;  }
                     }
                  }
                 }
              }
             }
           }
        }

        
        if(measured.controls?.medianHeight !== undefined){
           { svelteHTML.createElement("div", { "class":`subsection`,});
             { svelteHTML.createElement("span", { "class":`sub-label`,});  }
             { svelteHTML.createElement("div", {       "class":`data-chip`,...__sveltets_2_empty({"data-target-kind":`inspiration`}),...__sveltets_2_empty({"data-target-id":item.id}),});
               measured.controls.medianHeight;
             }
           }
        }
       }
    }

    
    if(suggested){
       { svelteHTML.createElement("div", { "class":`section-group`,});
         { svelteHTML.createElement("h3", { "class":`section-title`,});  }
         { svelteHTML.createElement("div", { "class":`suggested-row`,});
           { svelteHTML.createElement("span", { "class":`suggested-count`,});
            tokenCount; tokenCount === 1 ? "token" : "tokens";
           }
          if(issues.length > 0){
             { svelteHTML.createElement("span", { "class":`issues-summary`,});
              errorCount; errorCount === 1 ? "error" : "errors"; warningCount; warningCount === 1 ? "warning" : "warnings";
             }
             { svelteHTML.createElement("button", {     "class":`link-btn`,"onclick":() => (showIssues = !showIssues),});
              showIssues ? "Hide issues" : "Show issues";
             }
          }else{
             { svelteHTML.createElement("span", { "class":`issues-clean`,});  }
          }
         }

        if(showIssues && issues.length > 0){
           { svelteHTML.createElement("div", { "class":`inline-issues-box`,});
             { const $$_tsiLeussI3C = __sveltets_2_ensureComponent(IssueList); new $$_tsiLeussI3C({ target: __sveltets_2_any(), props: { issues,}});}
           }
        }
       }
    }
  }
 }


};
return { props: {} as any as InspirationCardProps, exports: {}, bindings: __sveltets_$$bindings(''), slots: {}, events: {} }}
const InspirationCard__SvelteComponent_ = __sveltets_2_fn_component($$render());
/*Ωignore_startΩ*/type InspirationCard__SvelteComponent_ = ReturnType<typeof InspirationCard__SvelteComponent_>;
/*Ωignore_endΩ*/export default InspirationCard__SvelteComponent_;