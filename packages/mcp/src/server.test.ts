import * as fsPromises from "node:fs/promises";
import * as os from "node:os";
import * as path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { ReviewService } from "./reviews.js";
import { createServer } from "./server.js";
import { DesignStore } from "./storage.js";

describe("design-agent MCP server", () => {
  let tempDir: string;
  let store: DesignStore;
  let reviews: ReviewService;
  let client: Client;
  let clientTransport: InMemoryTransport;
  let serverTransport: InMemoryTransport;

  beforeEach(async () => {
    tempDir = await fsPromises.mkdtemp(
      path.join(os.tmpdir(), "design-agent-mcp-test-")
    );
    store = new DesignStore(tempDir);
    reviews = new ReviewService(store);

    const server = createServer({
      store,
      reviews,
      getCanvasUrl: async () => "http://localhost:4777",
    });

    [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    client = new Client({ name: "test-client", version: "1.0.0" });

    await Promise.all([
      client.connect(clientTransport),
      server.connect(serverTransport),
    ]);
  });

  afterEach(async () => {
    await client.close();
    await fsPromises.rm(tempDir, { recursive: true, force: true });
  });

  it("listTools contains all tool names", async () => {
    const listResult = await client.listTools();
    const toolNames = listResult.tools.map((t) => t.name);
    const expected = [
      "project_set",
      "inspiration_add",
      "tokens_set",
      "component_upsert",
      "component_remove",
      "screen_upsert",
      "validate",
      "canvas_open",
      "await_review",
      "get_feedback",
      "reply_comment",
      "export",
    ];
    for (const name of expected) {
      expect(toolNames).toContain(name);
    }
  });

  it("project_set then tokens_set with a failing contrast pair returns errors", async () => {
    const projectRes = await client.callTool({
      name: "project_set",
      arguments: {
        name: "Test Project",
        platforms: ["web"],
      },
    });
    expect(projectRes.isError).toBeFalsy();

    const failingTokens = {
      color: {
        text: {
          primary: {
            $value: "#888888",
            $type: "color",
          },
        },
        bg: {
          primary: {
            $value: "#ffffff",
            $type: "color",
          },
        },
      },
      space: {
        "4": {
          $value: 16,
        },
      },
    };

    const tokensRes = await client.callTool({
      name: "tokens_set",
      arguments: {
        tokens: failingTokens,
      },
    });

    const contentItem = tokensRes.content[0];
    expect(contentItem).toBeDefined();
    expect(contentItem?.type).toBe("text");
    const text = (contentItem as { text: string }).text;
    expect(text).toContain("Tokens saved:");
    expect(text).toContain("error");

    const jsonStr = text.slice(text.indexOf("\n\n") + 2);
    const parsed = JSON.parse(jsonStr);
    expect(parsed.ok).toBe(false);
    expect(
      parsed.issues.some(
        (i: { rule: string; severity: string }) =>
          i.rule === "contrast-text" && i.severity === "error"
      )
    ).toBe(true);
  });

  it("await_review gate tokens is refused while tokens have errors", async () => {
    await client.callTool({
      name: "project_set",
      arguments: {
        name: "Test Project",
        platforms: ["web"],
      },
    });

    const failingTokens = {
      color: {
        text: {
          primary: {
            $value: "#888888",
            $type: "color",
          },
        },
        bg: {
          primary: {
            $value: "#ffffff",
            $type: "color",
          },
        },
      },
    };

    await client.callTool({
      name: "tokens_set",
      arguments: {
        tokens: failingTokens,
      },
    });

    const reviewRes = await client.callTool({
      name: "await_review",
      arguments: {
        gate: "tokens",
      },
    });

    expect(reviewRes.isError).toBe(true);
    const contentItem = reviewRes.content[0];
    expect(contentItem).toBeDefined();
    const text = (contentItem as { text: string }).text;
    expect(text).toContain("Cannot open review gate \"tokens\"");
    const jsonStr = text.slice(text.indexOf("\n\n") + 2);
    const parsed = JSON.parse(jsonStr);
    expect(parsed.issues.length).toBeGreaterThan(0);
  });

  it("reply_comment containing seamless is rejected", async () => {
    const replyRes = await client.callTool({
      name: "reply_comment",
      arguments: {
        parentId: "comment-123",
        body: "This update provides a seamless experience.",
      },
    });

    expect(replyRes.isError).toBe(true);
    const contentItem = replyRes.content[0];
    expect(contentItem).toBeDefined();
    const text = (contentItem as { text: string }).text;
    expect(text).toContain("Copy lint failed");
  });

  it("canvas_open returns canvas URL and instruction", async () => {
    const res = await client.callTool({
      name: "canvas_open",
      arguments: {},
    });

    expect(res.isError).toBeFalsy();
    const contentItem = res.content[0];
    expect(contentItem).toBeDefined();
    const text = (contentItem as { text: string }).text;
    expect(text).toContain("http://localhost:4777");
    const jsonStr = text.slice(text.indexOf("\n\n") + 2);
    const parsed = JSON.parse(jsonStr);
    expect(parsed.url).toBe("http://localhost:4777");
  });

  it("export writes design tokens to disk", async () => {
    const validTokens = {
      color: {
        text: {
          primary: {
            $value: "#000000",
            $type: "color",
          },
        },
      },
    };

    await client.callTool({
      name: "tokens_set",
      arguments: {
        tokens: validTokens,
      },
    });

    const exportRes = await client.callTool({
      name: "export",
      arguments: {
        format: "css",
        write: true,
      },
    });

    expect(exportRes.isError).toBeFalsy();
    const contentItem = exportRes.content[0];
    expect(contentItem).toBeDefined();
    const text = (contentItem as { text: string }).text;
    expect(text).toContain("tokens.css");
    const exportedFile = path.join(tempDir, "design", "exports", "tokens.css");
    const content = await fsPromises.readFile(exportedFile, "utf-8");
    expect(content).toContain("--color-text-primary: #000000;");
  });

  it("inspiration_add moves stage brief to inspiration", async () => {
    await client.callTool({
      name: "project_set",
      arguments: {
        name: "Stage Test Project",
        platforms: ["web"],
      },
    });

    const projectBefore = await store.readProject();
    expect(projectBefore?.stage).toBe("brief");

    await client.callTool({
      name: "inspiration_add",
      arguments: {
        kind: "url",
        source: "https://example.com/ref",
        traits: ["4px radii"],
      },
    });

    const projectAfter = await store.readProject();
    expect(projectAfter?.stage).toBe("inspiration");
  });

  it("tokens_set moves brief or inspiration to tokens without moving backwards", async () => {
    await client.callTool({
      name: "project_set",
      arguments: {
        name: "Stage Tokens Project",
        platforms: ["web"],
      },
    });

    const project1 = await store.readProject();
    expect(project1?.stage).toBe("brief");

    await client.callTool({
      name: "tokens_set",
      arguments: {
        tokens: {
          space: { "4": { $value: 16 } },
        },
      },
    });

    const project2 = await store.readProject();
    expect(project2?.stage).toBe("tokens");

    await client.callTool({
      name: "inspiration_add",
      arguments: {
        kind: "url",
        source: "https://example.com/ref",
        traits: ["8px radii"],
      },
    });

    const project3 = await store.readProject();
    expect(project3?.stage).toBe("tokens");
  });

  it("screen with seamless copy blocks await_review gate screens", async () => {
    await client.callTool({
      name: "project_set",
      arguments: {
        name: "Screen Review Project",
        platforms: ["web"],
      },
    });

    const validTokens = {
      color: {
        text: {
          primary: {
            $value: "#000000",
            $type: "color",
          },
        },
        bg: {
          primary: {
            $value: "#ffffff",
            $type: "color",
          },
        },
      },
    };

    await client.callTool({
      name: "tokens_set",
      arguments: {
        tokens: validTokens,
      },
    });

    const screenRes = await client.callTool({
      name: "screen_upsert",
      arguments: {
        screen: {
          id: "checkout",
          name: "Checkout Screen",
          html: "<main><h1>Checkout</h1><p>Enjoy a seamless payment flow.</p></main>",
          components: [],
        },
      },
    });

    expect(screenRes.isError).toBeFalsy();

    const reviewRes = await client.callTool({
      name: "await_review",
      arguments: {
        gate: "screens",
      },
    });

    expect(reviewRes.isError).toBe(true);
    const contentItem = reviewRes.content[0];
    expect(contentItem).toBeDefined();
    const text = (contentItem as { text: string }).text;
    expect(text).toContain("Cannot open review gate \"screens\"");
    const jsonStr = text.slice(text.indexOf("\n\n") + 2);
    const parsed = JSON.parse(jsonStr);
    expect(
      parsed.issues.some(
        (i: { rule: string; severity: string }) =>
          i.rule === "banned-phrase" && i.severity === "error"
      )
    ).toBe(true);
  });
});
