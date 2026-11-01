# Reading list: layout, color, shape (draft)

Canonical sources for the playbook in `layout-color-shape.md`. Books are listed for the agent's maintainers to consult. Do not copy book text into skill files. "Free legal edition" means the publisher or author hosts it; "none found" means no legal free copy was found.

| # | Title | Author | Year | Why it matters | Free legal edition |
|---|---|---|---|---|---|
| 1 | Refactoring UI | Adam Wathan, Steve Schoger | 2018 | Practical tactics for hierarchy, spacing, and palettes in product UI. Source of the "build the palette from predefined shades" and "design in grayscale first" habits. | None found for the full book. Free preview chapters: https://www.refactoringui.com/previews/building-your-color-palette |
| 2 | Laws of UX | Jon Yablonski | 2020 (book); site earlier | Short, citable statements of proximity, common region, Von Restorff, Hick, and aesthetic-usability. Good for rule rationales. | Free on the web: https://lawsofux.com/ |
| 3 | Grid Systems in Graphic Design | Josef Muller-Brockmann | 1981 (English edition of the 1961 work) | The reference for modular grids, consistent spacing, and proportional layout. Read for method, not style. | None found. Publisher listing: https://thamesandhudson.com.au/?p=93182 |
| 4 | Interaction of Color | Josef Albers | 1963 (Yale 50th anniversary edition 2013) | Shows that a color's appearance depends on its neighbors. Basis for judging tokens on real surfaces, not in swatches. | None found. |
| 5 | Every Layout | Heydon Pickering, Andy Bell | 2019 | Intrinsic, content-driven layout primitives (stack, sidebar, cluster, switcher) and the measure axiom. Useful for responsive rules without fixed breakpoints. | Layout and axiom pages readable free: https://every-layout.dev/ ; the full book is paid. |
| 6 | Laws of Organization in Perceptual Forms | Max Wertheimer (English translation by W. Ellis) | 1923 (translation 1938) | Original statement of grouping by proximity and similarity, the basis of the spacing hierarchy rule. | Free: https://psychclassics.yorku.ca/Wertheimer/Forms/forms.htm |
| 7 | Material Design 3 guidelines | Google | ongoing | Shape scale, tonal color roles, window size classes, state layers. Primary source for the radius scale and elevation approach. | Free: https://m3.material.io/ |
| 8 | Human Interface Guidelines | Apple | ongoing | Layout, safe areas, concentric and continuous corners, and the capsule shape guidance in the WWDC25 design session. | Free: https://developer.apple.com/design/human-interface-guidelines/ ; session: https://developer.apple.com/videos/play/wwdc2025/356/ |
| 9 | Carbon Design System (2x Grid, Data table) | IBM | ongoing | A documented 8 px module grid, breakpoints, and five table row densities. Concrete numbers for dense products. | Free: https://carbondesignsystem.com/ |
| 10 | Radix Colors documentation | Radix UI team (WorkOS) | ongoing | A 12-step scale where each step has a job, with light and dark pairs. A model for semantic ramp design. | Free: https://www.radix-ui.com/colors/docs/overview/palette |
| 11 | A perceptual color space for image processing (Oklab) | Bjorn Ottosson | 2020 | The basis of OKLCH. Explains why lightness, chroma, and hue behave predictably. | Free: https://bottosson.github.io/posts/oklab/ |
| 12 | OKLCH in CSS: why we moved from RGB and HSL | Evil Martians | 2023 (verify date) | Practical OKLCH ranges, gamut fallbacks, relative color syntax, and dark-mode variable patterns. | Free: https://evilmartians.com/chronicles/oklch-in-css-why-quit-rgb-hsl |
| 13 | Predicting users' first impressions of website aesthetics with a quantification of perceived visual complexity and colorfulness | Katharina Reinecke et al. | 2013 | Evidence that visual complexity predicts first-impression appeal, in an inverted-U pattern. Context for any whitespace or density metric. | Free PDF: https://kgajos.seas.harvard.edu/papers/reinecke13aesthetics.pdf |
| 14 | Nielsen Norman Group articles: Visual Hierarchy, F-Shaped Pattern, Gestalt Proximity, Form white space | Nielsen Norman Group | various | Research-based guidance on hierarchy levels, scanning, and grouping, with form-layout examples. | Free: https://www.nngroup.com/articles/visual-hierarchy-ux-definition/ and the articles cited in the playbook |
| 15 | The Visual Display of Quantitative Information | Edward Tufte | 1983 | Data-ink thinking for dense dashboards: remove marks that carry no information. Counterweight to over-decorating data views. | None found. |

Notes
- Items 1 to 6 are the core for layout and color theory. Items 7 to 12 are the system documentation the agent's rules map to.
- Item 13 is the nearest published basis for automated aesthetics metrics. A follow-on paper, Miniukovich and De Angeli, Computation of Interface Aesthetics (CHI 2015), reports eight automatic aesthetic metrics; its record is at https://iris.unitn.it/handle/11572/116796 . Its metrics and open-access status were not checked.
- Not listed because out of scope: typography books.
