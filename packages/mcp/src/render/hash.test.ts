import { describe, expect, it } from "vitest";
import type { Component, ComponentsFile, TokensFile } from "@design-agent/rules";
import type { Screen } from "../storage.js";
import { versionHash } from "./hash.js";

describe("versionHash", () => {
  const baseTokens: TokensFile = {
    color: {
      text: {
        primary: { $value: "#111111" },
      },
    },
  };

  const btnComponent: Component = {
    id: "btn",
    name: "Button",
    description: "Button component",
    variants: ["primary"],
    states: ["default"],
    tokens: ["color.text.primary"],
    html: "<button>Click</button>",
  };

  const cardComponent: Component = {
    id: "card",
    name: "Card",
    description: "Card component",
    variants: ["elevated"],
    states: ["default"],
    tokens: [],
    html: "<div>Card body</div>",
  };

  const baseComponents: ComponentsFile = {
    components: [btnComponent, cardComponent],
  };

  const homeScreen: Screen = {
    id: "home",
    name: "Home",
    html: "<main><h1>Home</h1><button>Click</button></main>",
    components: ["btn"],
  };

  const baseScreens: Screen[] = [homeScreen];

  it("produces a stable 16-character hex hash", () => {
    const hash1 = versionHash(
      "component",
      "btn",
      baseTokens,
      baseComponents,
      baseScreens
    );
    const hash2 = versionHash(
      "component",
      "btn",
      baseTokens,
      baseComponents,
      baseScreens
    );

    expect(hash1).toBe(hash2);
    expect(hash1).toMatch(/^[0-9a-f]{16}$/);

    const kitHash1 = versionHash(
      "kit",
      undefined,
      baseTokens,
      baseComponents,
      baseScreens
    );
    const kitHash2 = versionHash(
      "kit",
      undefined,
      baseTokens,
      baseComponents,
      baseScreens
    );
    expect(kitHash1).toBe(kitHash2);
    expect(kitHash1).toMatch(/^[0-9a-f]{16}$/);

    const screenHash1 = versionHash(
      "screen",
      "home",
      baseTokens,
      baseComponents,
      baseScreens
    );
    const screenHash2 = versionHash(
      "screen",
      "home",
      baseTokens,
      baseComponents,
      baseScreens
    );
    expect(screenHash1).toBe(screenHash2);
    expect(screenHash1).toMatch(/^[0-9a-f]{16}$/);
  });

  it("changes hash when component html is edited", () => {
    const originalHash = versionHash(
      "component",
      "btn",
      baseTokens,
      baseComponents,
      baseScreens
    );

    const updatedComponents: ComponentsFile = {
      components: [
        { ...btnComponent, html: "<button>Submit</button>" },
        cardComponent,
      ],
    };

    const newHash = versionHash(
      "component",
      "btn",
      baseTokens,
      updatedComponents,
      baseScreens
    );

    expect(newHash).not.toBe(originalHash);
  });

  it("changes hash when screen html is edited", () => {
    const originalHash = versionHash(
      "screen",
      "home",
      baseTokens,
      baseComponents,
      baseScreens
    );

    const updatedScreens: Screen[] = [
      {
        ...homeScreen,
        html: "<main><h1>Updated Home</h1></main>",
      },
    ];

    const newHash = versionHash(
      "screen",
      "home",
      baseTokens,
      baseComponents,
      updatedScreens
    );

    expect(newHash).not.toBe(originalHash);
  });

  it("screen hash includes html of the components it lists", () => {
    const originalHash = versionHash(
      "screen",
      "home",
      baseTokens,
      baseComponents,
      baseScreens
    );

    // btn is listed in home.components -> changing btn.html must change home screen hash
    const updatedComponentsWithBtnEdit: ComponentsFile = {
      components: [
        { ...btnComponent, html: "<button class=\"primary\">Click</button>" },
        cardComponent,
      ],
    };

    const hashAfterBtnEdit = versionHash(
      "screen",
      "home",
      baseTokens,
      updatedComponentsWithBtnEdit,
      baseScreens
    );

    expect(hashAfterBtnEdit).not.toBe(originalHash);

    // card is NOT listed in home.components -> changing card.html must NOT change home screen hash
    const updatedComponentsWithCardEdit: ComponentsFile = {
      components: [
        btnComponent,
        { ...cardComponent, html: "<div>Modified card</div>" },
      ],
    };

    const hashAfterCardEdit = versionHash(
      "screen",
      "home",
      baseTokens,
      updatedComponentsWithCardEdit,
      baseScreens
    );

    expect(hashAfterCardEdit).toBe(originalHash);
  });

  it("changes hash when tokens are updated", () => {
    const originalKitHash = versionHash(
      "kit",
      undefined,
      baseTokens,
      baseComponents,
      baseScreens
    );

    const updatedTokens: TokensFile = {
      color: {
        text: {
          primary: { $value: "#222222" },
        },
      },
    };

    const newKitHash = versionHash(
      "kit",
      undefined,
      updatedTokens,
      baseComponents,
      baseScreens
    );

    expect(newKitHash).not.toBe(originalKitHash);
  });

  it("throws clear error when id does not exist", () => {
    expect(() =>
      versionHash(
        "component",
        "non-existent-comp",
        baseTokens,
        baseComponents,
        baseScreens
      )
    ).toThrow(/Component "non-existent-comp" does not exist/);

    expect(() =>
      versionHash(
        "screen",
        "non-existent-screen",
        baseTokens,
        baseComponents,
        baseScreens
      )
    ).toThrow(/Screen "non-existent-screen" does not exist/);

    expect(() =>
      versionHash(
        "component",
        undefined,
        baseTokens,
        baseComponents,
        baseScreens
      )
    ).toThrow(/id is required/);

    expect(() =>
      versionHash(
        "screen",
        undefined,
        baseTokens,
        baseComponents,
        baseScreens
      )
    ).toThrow(/id is required/);
  });

  it("kit hash sorts components by id", () => {
    const fileA: ComponentsFile = {
      components: [btnComponent, cardComponent],
    };
    const fileB: ComponentsFile = {
      components: [cardComponent, btnComponent],
    };

    const hashA = versionHash("kit", undefined, baseTokens, fileA, baseScreens);
    const hashB = versionHash("kit", undefined, baseTokens, fileB, baseScreens);

    expect(hashA).toBe(hashB);
  });
});
