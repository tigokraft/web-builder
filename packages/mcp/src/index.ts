#!/usr/bin/env node
import { fileURLToPath } from "node:url";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { startHttpServer } from "./http.js";
import { ReviewService } from "./reviews.js";
import { createServer } from "./server.js";
import { DesignStore } from "./storage.js";

export const root = process.env["DESIGN_AGENT_ROOT"] || process.cwd();
export const port = process.env["DESIGN_AGENT_PORT"]
  ? parseInt(process.env["DESIGN_AGENT_PORT"], 10)
  : 4777;
export const staticDir = fileURLToPath(
  new URL("../../canvas/dist", import.meta.url)
);

export const store = new DesignStore(root);
export const reviews = new ReviewService(store);

export const http = await startHttpServer({
  store,
  reviews,
  port,
  staticDir,
});

process.stderr.write(`Canvas listening at ${http.url}\n`);

export const getCanvasUrl = async (): Promise<string> => http.url;

export const server = createServer({
  store,
  reviews,
  getCanvasUrl,
});

export const transport = new StdioServerTransport();
await server.connect(transport);

export const shutdown = async (): Promise<void> => {
  try {
    await http.close();
  } catch {
    // Ignore error on close
  }
  process.exit(0);
};

process.on("SIGINT", () => {
  void shutdown();
});

process.on("SIGTERM", () => {
  void shutdown();
});
