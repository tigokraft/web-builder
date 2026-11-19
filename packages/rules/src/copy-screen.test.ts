import { describe, it, expect } from "vitest";
import type { Brief } from "./schema.js";
import {
  figuresIn,
  isBriefFact,
  lintScreenCopy,
} from "./copy-screen.js";

const sampleBrief: Brief = {
  kind: "software",
  facts: [
    "Over 10,000 teams",
    "99.9% uptime guaranteed",
    "24/7 customer support",
    "Pricing starts at $49/mo",
    "Founded in 2020",
  ],
  people: ["Ada Lovelace", "Alan Turing"],
};

describe("copy-screen", () => {
  describe("figuresIn", () => {
    it("extracts figure tokens with currency, units, ranges, and suffixes", () => {
      const text =
        "Pay $100 or €50 or £20.50. We grew 10x with 500+ users and 99.9% uptime. Available 8-16 daily or 24hrs.";
      const figs = figuresIn(text);
      expect(figs).toContain("$100");
      expect(figs).toContain("€50");
      expect(figs).toContain("£20.50");
      expect(figs).toContain("10x");
      expect(figs).toContain("500+");
      expect(figs).toContain("99.9%");
      expect(figs).toContain("8-16");
      expect(figs).toContain("24hrs");
    });

    it("drops bare integers 0 to 12 by default", () => {
      const text = "We have 0 downtime, 5 features, 12 integrations, and 13 templates.";
      const figs = figuresIn(text);
      expect(figs).not.toContain("0");
      expect(figs).not.toContain("5");
      expect(figs).not.toContain("12");
      expect(figs).toContain("13");
    });

    it("keeps bare small integers when includeBareSmallIntegers is true", () => {
      const text = "Choose from 3 plans and 7 options.";
      const figs = figuresIn(text, { includeBareSmallIntegers: true });
      expect(figs).toEqual(["3", "7"]);
    });

    it("keeps small integers when they have a currency, suffix, or range", () => {
      const text = "Costs $5, boosts 3x, saves 10%, runs 8-12 daily.";
      const figs = figuresIn(text);
      expect(figs).toContain("$5");
      expect(figs).toContain("3x");
      expect(figs).toContain("10%");
      expect(figs).toContain("8-12");
    });

    it("captures figures with x suffix directly after digits but not words starting with x after space", () => {
      const text = "Boosts 2.5x and 10x, but 10 xylophones and 5 x-rays are not figures.";
      const figs = figuresIn(text);
      expect(figs).toContain("2.5x");
      expect(figs).toContain("10x");
      expect(figs).not.toContain("10 xylophones");
      expect(figs).not.toContain("10 x");
      expect(figs).not.toContain("5 x");
    });

    it("treats 24/7 and fractions like 3/4 as one figure token", () => {
      const text = "Available 24/7 with 3/4 majority and 1/2 off.";
      const figs = figuresIn(text);
      expect(figs).toContain("24/7");
      expect(figs).toContain("3/4");
      expect(figs).toContain("1/2");
    });
  });

  describe("isBriefFact", () => {
    it("normalises spaces, commas, and case to match facts", () => {
      const facts = ["Over 10,000 teams", "99.9% uptime", "Starts at $49 / month"];
      expect(isBriefFact("10000", facts)).toBe(true);
      expect(isBriefFact("10,000", facts)).toBe(true);
      expect(isBriefFact("99.9%", facts)).toBe(true);
      expect(isBriefFact("$49", facts)).toBe(true);
      expect(isBriefFact("$99", facts)).toBe(false);
    });

    it("compares whole figure tokens so substrings do not falsely pass", () => {
      const facts = ["Over 10,000 teams", "100% uptime guaranteed"];
      expect(isBriefFact("1,000", facts)).toBe(false);
      expect(isBriefFact("0%", facts)).toBe(false);
      expect(isBriefFact("10,000", facts)).toBe(true);
      expect(isBriefFact("100%", facts)).toBe(true);
    });
  });

  describe("Rule a: fragment-heading", () => {
    it("one fragment heading alone passes", () => {
      const html = "<h1>Fast. Private. Yours.</h1><p>Our platform is built for speed.</p>";
      const issues = lintScreenCopy(html, {
        label: "home",
        marketing: true,
        brief: sampleBrief,
      });
      const fragmentIssues = issues.filter((i) => i.rule === "fragment-heading");
      expect(fragmentIssues).toHaveLength(0);
    });

    it("flags multiple fragment headings on the screen capped at 1 issue", () => {
      const html = `
        <h1>Fast. Private. Yours.</h1>
        <h2>Simple. Elegant. Powerful.</h2>
        <h3>Built. Tested. Ready.</h3>
      `;
      const issues = lintScreenCopy(html, {
        label: "home",
        marketing: true,
        brief: sampleBrief,
      });
      const fragmentIssues = issues.filter((i) => i.rule === "fragment-heading");
      expect(fragmentIssues).toHaveLength(1);
      const issue = fragmentIssues[0];
      expect(issue).toBeDefined();
      if (!issue) throw new Error("Expected issue");
      expect(issue.severity).toBe("warning");
      expect(issue.message).toContain("3");
      expect(issue.excerpt).toBe("Fast. Private. Yours.");
      expect(issue.fix).toBe("Write the heading as one plain sentence.");
    });

    it("counts headings as fragments even without a trailing full stop", () => {
      const html = `
        <h1>Fast. Private. Yours</h1>
        <h2>Simple. Elegant. Powerful</h2>
      `;
      const issues = lintScreenCopy(html, {
        label: "home",
        marketing: true,
        brief: sampleBrief,
      });
      const fragmentIssues = issues.filter((i) => i.rule === "fragment-heading");
      expect(fragmentIssues).toHaveLength(1);
      expect(fragmentIssues[0]?.excerpt).toBe("Fast. Private. Yours");
    });

    it("strips leading indices like 1. or 01 before testing fragment headings", () => {
      const html = `
        <h1>1. Fast. Private. Yours.</h1>
        <h2>02. Simple. Elegant. Powerful</h2>
      `;
      const issues = lintScreenCopy(html, {
        label: "home",
        marketing: true,
        brief: sampleBrief,
      });
      const fragmentIssues = issues.filter((i) => i.rule === "fragment-heading");
      expect(fragmentIssues).toHaveLength(1);
    });

    it("stays silent for normal sentence headings with or without leading numbers", () => {
      const html = `
        <h1>1. Build better software with our developer tools.</h1>
        <h2>2. Deploy instantly across global regions.</h2>
      `;
      const issues = lintScreenCopy(html, {
        label: "home",
        marketing: true,
        brief: sampleBrief,
      });
      expect(issues.filter((i) => i.rule === "fragment-heading")).toHaveLength(0);
    });
  });

  describe("Rule b: number-pair-heading", () => {
    it("flags headings with two or more figure tokens", () => {
      const html = "<h1>Save 50% across 2 accounts today</h1>";
      const issues = lintScreenCopy(html, {
        label: "home",
        marketing: true,
        brief: sampleBrief,
      });
      const pairIssues = issues.filter((i) => i.rule === "number-pair-heading");
      expect(pairIssues).toHaveLength(1);
      const issue = pairIssues[0];
      expect(issue).toBeDefined();
      if (!issue) throw new Error("Expected issue");
      expect(issue.severity).toBe("warning");
      expect(issue.excerpt).toBe("Save 50% across 2 accounts today");
      expect(issue.fix).toBe(
        "Lead with one claim and put figures in the body where they can be sourced."
      );
    });

    it("stays silent for headings with a single figure", () => {
      const html = "<h1>Save 50% on all plans</h1>";
      const issues = lintScreenCopy(html, {
        label: "home",
        marketing: true,
        brief: sampleBrief,
      });
      expect(issues.filter((i) => i.rule === "number-pair-heading")).toHaveLength(0);
    });
  });

  describe("Rule c: proof-figure and Rule d: invented-figure", () => {
    it("flags unsourced figures ending in %, +, or x as proof-figure warnings", () => {
      const html = "<p>Get 5x performance, 100+ integrations, and 85% cost savings.</p>";
      const issues = lintScreenCopy(html, {
        label: "home",
        marketing: true,
        brief: sampleBrief,
      });
      const proofIssues = issues.filter((i) => i.rule === "proof-figure");
      expect(proofIssues.map((i) => i.excerpt)).toEqual(["5x", "100+", "85%"]);
      expect(proofIssues[0]?.severity).toBe("warning");
      expect(proofIssues[0]?.fix).toBe("Use a figure from the brief facts or drop it.");
    });

    it("allows proof figures that are sourced from brief facts", () => {
      const html = "<p>Enjoy 99.9% uptime SLA with our proven architecture.</p>";
      const issues = lintScreenCopy(html, {
        label: "home",
        marketing: true,
        brief: sampleBrief,
      });
      expect(issues.filter((i) => i.rule === "proof-figure")).toHaveLength(0);
    });

    it("flags other unsourced figures as invented-figure warnings", () => {
      const html = "<p>Standard plan is $199 per year with 50 seats.</p>";
      const issues = lintScreenCopy(html, {
        label: "home",
        marketing: true,
        brief: sampleBrief,
      });
      const inventedIssues = issues.filter((i) => i.rule === "invented-figure");
      expect(inventedIssues.map((i) => i.excerpt)).toEqual(["$199", "50"]);
      expect(inventedIssues[0]?.severity).toBe("warning");
      expect(inventedIssues[0]?.fix).toBe(
        "Add it to brief facts if it is true, or drop it."
      );
    });

    it("copyright year not flagged as an invented figure", () => {
      const html = `
        <p>Start building now.</p>
        <footer>
          <p>© 2024 Acme Inc. All rights reserved.</p>
          <p>Copyright 2023 Acme Global.</p>
          <p>(c) 2022-2025 Acme Services.</p>
          <p>© Acme Inc. 2024</p>
          <p>© 2020, 2024 Acme</p>
        </footer>
      `;
      const issues = lintScreenCopy(html, {
        label: "home",
        marketing: true,
        brief: sampleBrief,
      });
      const inventedIssues = issues.filter((i) => i.rule === "invented-figure");
      expect(inventedIssues).toHaveLength(0);
    });
  });

  describe("Rule e: invented-name", () => {
    it("attribution with a role and company after the comma only checks the name", () => {
      const html = `
        <figure>
          <blockquote>Our development speed doubled.</blockquote>
          <figcaption>Ada Lovelace, Head of Architecture at Cyberdyne</figcaption>
        </figure>
      `;
      const issues = lintScreenCopy(html, {
        label: "home",
        marketing: true,
        brief: sampleBrief,
      });
      expect(issues.filter((i) => i.rule === "invented-name")).toHaveLength(0);
    });

    it("flags unsourced names in attribution spots as errors", () => {
      const html = `
        <figure>
          <blockquote>Transformational product.</blockquote>
          <figcaption>Grace Hopper, Pioneer</figcaption>
        </figure>
        <blockquote>
          <p>Best infrastructure we have used.</p>
          <footer>Charles Babbage – Computing Lead</footer>
        </blockquote>
        <p>Quote from <cite>Margaret Hamilton · Apollo Team</cite></p>
      `;
      const issues = lintScreenCopy(html, {
        label: "home",
        marketing: true,
        brief: sampleBrief,
      });
      const nameIssues = issues.filter((i) => i.rule === "invented-name");
      expect(nameIssues).toHaveLength(3);
      expect(nameIssues.map((i) => i.excerpt)).toEqual([
        "Grace Hopper",
        "Charles Babbage",
        "Margaret Hamilton",
      ]);
      expect(nameIssues[0]?.severity).toBe("error");
      expect(nameIssues[0]?.fix).toBe(
        "Use a name from brief.people, add the person or publication to brief.people if it is real, or remove the attribution."
      );
    });

    it("matches against project name when provided", () => {
      const html = "<cite>WebBuilder Team, Core Developers</cite>";
      const issues = lintScreenCopy(html, {
        label: "home",
        marketing: true,
        brief: sampleBrief,
        projectName: "WebBuilder",
      });
      expect(issues.filter((i) => i.rule === "invented-name")).toHaveLength(0);
    });

    it("ignores attribution names with fewer than 2 words", () => {
      const html = "<cite>Anonymous, Verified User</cite>";
      const issues = lintScreenCopy(html, {
        label: "home",
        marketing: true,
        brief: sampleBrief,
      });
      expect(issues.filter((i) => i.rule === "invented-name")).toHaveLength(0);
    });

    it("does not scan regular page footer outside blockquotes for names", () => {
      const html = "<footer>Created by Grace Hopper for the community</footer>";
      const issues = lintScreenCopy(html, {
        label: "home",
        marketing: true,
        brief: sampleBrief,
      });
      expect(issues.filter((i) => i.rule === "invented-name")).toHaveLength(0);
    });

    it("treats figcaption as an attribution spot only when its figure contains a blockquote", () => {
      const html = `
        <figure>
          <img src="diagram.png" alt="Architecture diagram">
          <figcaption>System Architecture Overview</figcaption>
        </figure>
      `;
      const issues = lintScreenCopy(html, {
        label: "home",
        marketing: true,
        brief: sampleBrief,
      });
      expect(issues.filter((i) => i.rule === "invented-name")).toHaveLength(0);
    });

    it("splits attribution names on space-hyphen-space but preserves hyphenated names", () => {
      const html = `
        <figure>
          <blockquote>Great platform.</blockquote>
          <figcaption>Mary-Jane Watson - Design Lead</figcaption>
        </figure>
      `;
      const issues = lintScreenCopy(html, {
        label: "home",
        marketing: true,
        brief: {
          ...sampleBrief,
          people: ["Mary-Jane Watson"],
        },
      });
      expect(issues.filter((i) => i.rule === "invented-name")).toHaveLength(0);
    });

    it("uses token-based matching so substrings do not falsely pass", () => {
      const html = `
        <p><cite>Claire Smith - VP Product</cite></p>
        <p><cite>Daniel Jones - Tech Lead</cite></p>
      `;
      const issues = lintScreenCopy(html, {
        label: "home",
        marketing: true,
        brief: {
          ...sampleBrief,
          people: ["Ai", "Dan"],
        },
      });
      const nameIssues = issues.filter((i) => i.rule === "invented-name");
      expect(nameIssues).toHaveLength(2);
      expect(nameIssues.map((i) => i.excerpt)).toEqual(["Claire Smith", "Daniel Jones"]);
    });
  });

  describe("Rule f: stat-strip", () => {
    it("flags stat strips containing unverified figures as errors", () => {
      const html = `
        <div class="stats-grid">
          <div><span class="value">99.9%</span> uptime</div>
          <div><span class="value">50k</span> active users</div>
          <div><span class="value">24/7</span> support</div>
        </div>
      `;
      const issues = lintScreenCopy(html, {
        label: "home",
        marketing: true,
        brief: sampleBrief,
      });
      const stripIssues = issues.filter((i) => i.rule === "stat-strip");
      expect(stripIssues).toHaveLength(1);
      const issue = stripIssues[0];
      expect(issue).toBeDefined();
      if (!issue) throw new Error("Expected issue");
      expect(issue.severity).toBe("error");
      expect(issue.fix).toBe(
        "Drop the strip, or use only figures listed in brief facts."
      );
    });

    it("a stat strip with all figures in facts passes", () => {
      const html = `
        <div class="metrics">
          <div><span>10,000</span> teams</div>
          <div><span>99.9%</span> uptime</div>
          <div><span>24/7</span> support</div>
        </div>
      `;
      const issues = lintScreenCopy(html, {
        label: "home",
        marketing: true,
        brief: sampleBrief,
      });
      expect(issues.filter((i) => i.rule === "stat-strip")).toHaveLength(0);
    });

    it("ignores elements that do not match stat strip structure", () => {
      const html = `
        <div class="articles">
          <div>Article 1 with a very long title and many words that exceed six words in total</div>
          <div>Article 2 with a very long title and many words that exceed six words in total</div>
          <div>Article 3 with a very long title and many words that exceed six words in total</div>
        </div>
      `;
      const issues = lintScreenCopy(html, {
        label: "home",
        marketing: true,
        brief: sampleBrief,
      });
      expect(issues.filter((i) => i.rule === "stat-strip")).toHaveLength(0);
    });

    it("does not treat numbered steps 1, 2, 3 as a stat strip", () => {
      const html = `
        <div class="steps">
          <div>1 Book a table</div>
          <div>2 Order at the bar</div>
          <div>3 Stay as long as you like</div>
        </div>
      `;
      const issues = lintScreenCopy(html, {
        label: "home",
        marketing: true,
        brief: undefined,
      });
      expect(issues.filter((i) => i.rule === "stat-strip")).toHaveLength(0);
    });

    it("does not treat zero-padded steps 01, 02, 03 as a stat strip", () => {
      const html = `
        <div class="steps">
          <div>01 Book a table</div>
          <div>02 Order at the bar</div>
          <div>03 Stay as long as you like</div>
        </div>
      `;
      const issues = lintScreenCopy(html, {
        label: "home",
        marketing: true,
        brief: undefined,
      });
      expect(issues.filter((i) => i.rule === "stat-strip")).toHaveLength(0);
    });

    it("does not treat numbered steps holding further numbers as a stat strip", () => {
      const html = `
        <div class="steps">
          <div>Step 1: Choose from 5 templates</div>
          <div>Step 2: Add 10 team members</div>
          <div>Step 3: Launch in 24hrs</div>
        </div>
      `;
      const issues = lintScreenCopy(html, {
        label: "home",
        marketing: true,
        brief: undefined,
      });
      expect(issues.filter((i) => i.rule === "stat-strip")).toHaveLength(0);
    });

    it("treats a candidate row whose figures are all currency amounts as pricing rather than stat strip", () => {
      const html = `
        <div class="pricing-grid">
          <div>$19 starter</div>
          <div>$49 pro</div>
          <div>$99 enterprise</div>
        </div>
      `;
      const issues = lintScreenCopy(html, {
        label: "home",
        marketing: true,
        brief: sampleBrief,
      });
      // Should not flag stat-strip error, but invented-figure warning still catches unsourced $19, $99
      expect(issues.filter((i) => i.rule === "stat-strip")).toHaveLength(0);
      const inventedIssues = issues.filter((i) => i.rule === "invented-figure");
      expect(inventedIssues.map((i) => i.excerpt)).toEqual(["$19", "$99"]);
    });

    it("does not treat an ol of three short numbered items as a stat strip", () => {
      const html = `
        <ol>
          <li>10 items to choose from</li>
          <li>20 days trial</li>
          <li>30 seats included</li>
        </ol>
      `;
      const issues = lintScreenCopy(html, {
        label: "home",
        marketing: true,
        brief: undefined,
      });
      expect(issues.filter((i) => i.rule === "stat-strip")).toHaveLength(0);
    });

    it("treats a real strip like 12 years, 4 roasts, 3 shops without facts as an error", () => {
      const html = `
        <div class="stats">
          <div>12 years</div>
          <div>4 roasts</div>
          <div>3 shops</div>
        </div>
      `;
      const issues = lintScreenCopy(html, {
        label: "home",
        marketing: true,
        brief: undefined,
      });
      const stripIssues = issues.filter((i) => i.rule === "stat-strip");
      expect(stripIssues).toHaveLength(1);
      expect(stripIssues[0]?.severity).toBe("error");
    });
  });

  describe("data-sample subtree skipped", () => {
    it("skips figures, names, and stat strips inside data-sample subtrees", () => {
      const html = `
        <main>
          <p>Verified: 99.9% uptime.</p>
          <div data-sample="true">
            <div class="stats-preview">
              <div>999k users</div>
              <div>150x faster</div>
              <div>$1,000,000 revenue</div>
            </div>
            <figcaption>John Doe, CTO</figcaption>
            <p>Sample metric: 75% completed</p>
          </div>
        </main>
      `;
      const issues = lintScreenCopy(html, {
        label: "home",
        marketing: true,
        brief: sampleBrief,
      });
      expect(issues.filter((i) => i.rule === "proof-figure")).toHaveLength(0);
      expect(issues.filter((i) => i.rule === "invented-figure")).toHaveLength(0);
      expect(issues.filter((i) => i.rule === "invented-name")).toHaveLength(0);
      expect(issues.filter((i) => i.rule === "stat-strip")).toHaveLength(0);
    });
  });

  describe("non-marketing screens get only rules a and b", () => {
    it("runs rules a and b on non-marketing screens but ignores rules c to f", () => {
      const html = `
        <h1>Fast. Private. Yours.</h1>
        <h2>Simple. Elegant. Powerful.</h2>
        <h3>Save $50 on 2 licenses</h3>
        <p>Unverified figure: 100x and $9999</p>
        <cite>Unverified Person</cite>
        <div class="stats">
          <div>100k users</div>
          <div>200x speed</div>
          <div>300% growth</div>
        </div>
      `;
      const issues = lintScreenCopy(html, {
        label: "settings",
        marketing: false,
        brief: sampleBrief,
      });
      const rules = issues.map((i) => i.rule);
      expect(rules).toContain("fragment-heading");
      expect(rules).toContain("number-pair-heading");
      expect(rules).not.toContain("proof-figure");
      expect(rules).not.toContain("invented-figure");
      expect(rules).not.toContain("invented-name");
      expect(rules).not.toContain("stat-strip");
    });
  });

  describe("brief is undefined", () => {
    it("treats facts and people as empty when brief is undefined", () => {
      const html = `
        <p>Costs $100 and yields 10x ROI.</p>
        <cite>Sarah Connor, Engineer</cite>
      `;
      const issues = lintScreenCopy(html, {
        label: "home",
        marketing: true,
        brief: undefined,
      });
      const rules = issues.map((i) => i.rule);
      expect(rules).toContain("proof-figure");
      expect(rules).toContain("invented-figure");
      expect(rules).toContain("invented-name");
    });
  });
});
