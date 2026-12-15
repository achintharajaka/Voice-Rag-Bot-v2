import http from "node:http";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { DialectHintSchema, DomainModeSchema } from "@voice-rag/shared";
import { loadMcpConfig } from "./config.js";
import { MultilingualEmbeddingEngine } from "./embeddings.js";
import { OpenVikingStore } from "./openviking-store.js";
import { createOpenVikingMcpServer } from "./server.js";

async function readJsonBody(req: http.IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  if (chunks.length === 0) return undefined;
  const raw = Buffer.concat(chunks).toString("utf8").trim();
  if (!raw) return undefined;
  return JSON.parse(raw);
}

async function main(): Promise<void> {
  const config = loadMcpConfig();
  const embeddings = new MultilingualEmbeddingEngine(
    config.embeddingModel,
    config.hfCacheDir,
    config.hfLocalOnly
  );
  const store = new OpenVikingStore(
    config.dbPath,
    embeddings,
    config.sessionTtlHours
  );

  // Connect MCP transports immediately so JSON-RPC initialize never stalls
  // while BGE-M3 / LanceDB warms in the background.
  const storeReady = store.init().catch((err) => {
    console.error("[MCP] Background store initialization failed:", err);
    throw err;
  });

  const cleanupTimer = setInterval(() => {
    void storeReady
      .then(() => store.purgeExpiredSessions())
      .catch((err) => {
        console.error("[MCP] TTL purge error:", err);
      });
  }, 15 * 60 * 1000);
  cleanupTimer.unref();

  if (config.transport === "stdio" || config.transport === "both") {
    const mcpServer = createOpenVikingMcpServer(store);
    const stdioTransport = new StdioServerTransport();
    await mcpServer.connect(stdioTransport);
    console.error("[MCP] OpenViking MCP Server connected over stdio");
  }

  if (config.transport === "http" || config.transport === "both") {
    const httpServer = http.createServer(async (req, res) => {
      res.setHeader("Access-Control-Allow-Origin", "*");
      res.setHeader("Access-Control-Allow-Methods", "GET,POST,DELETE,OPTIONS");
      res.setHeader(
        "Access-Control-Allow-Headers",
        "Content-Type, mcp-session-id, Last-Event-ID"
      );

      if (req.method === "OPTIONS") {
        res.writeHead(204).end();
        return;
      }

      const url = new URL(req.url ?? "/", `http://${req.headers.host ?? "127.0.0.1"}`);

      if (url.pathname === "/health") {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(
          JSON.stringify({
            ok: true,
            embeddingsMode: embeddings.mode,
            dbPath: config.dbPath,
          })
        );
        return;
      }

      if (url.pathname === "/api/glossaries" && req.method === "GET") {
        const domainParam = url.searchParams.get("domain");
        const dialectParam = url.searchParams.get("dialect");
        const domain = domainParam ? DomainModeSchema.parse(domainParam) : undefined;
        const dialect = dialectParam ? DialectHintSchema.parse(dialectParam) : undefined;
        const list = await store.listGlossaries(domain, dialect);
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ items: list }));
        return;
      }

      if (url.pathname === "/mcp") {
        try {
          const parsedBody =
            req.method === "POST" ? await readJsonBody(req) : undefined;
          const mcpServer = createOpenVikingMcpServer(store);
          const transport = new StreamableHTTPServerTransport({
            sessionIdGenerator: undefined,
          });
          res.on("close", () => {
            void transport.close();
            void mcpServer.close();
          });
          await mcpServer.connect(transport);
          await transport.handleRequest(req, res, parsedBody);
        } catch (err) {
          console.error("[MCP HTTP] Request error:", err);
          if (!res.headersSent) {
            res.writeHead(500, { "Content-Type": "application/json" });
            res.end(
              JSON.stringify({
                error: err instanceof Error ? err.message : String(err),
              })
            );
          }
        }
        return;
      }

      res.writeHead(404, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: "Not found" }));
    });

    await new Promise<void>((resolve) => {
      httpServer.listen(config.httpPort, config.httpHost, () => {
        console.error(
          `[MCP] OpenViking Streamable HTTP listening at http://${config.httpHost}:${config.httpPort}/mcp`
        );
        resolve();
      });
    });
  }

  await storeReady;
}

main().catch((err) => {
  console.error("[MCP] Fatal startup error:", err);
  process.exit(1);
});
