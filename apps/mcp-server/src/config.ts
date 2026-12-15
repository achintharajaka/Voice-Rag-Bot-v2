import path from "node:path";

export interface McpServerConfig {
  dbPath: string;
  embeddingModel: string;
  hfCacheDir: string;
  hfLocalOnly: boolean;
  sessionTtlHours: number;
  transport: "stdio" | "http" | "both";
  httpHost: string;
  httpPort: number;
}

export function loadMcpConfig(): McpServerConfig {
  const transportRaw = (process.env.MCP_TRANSPORT ?? "stdio").toLowerCase();
  const transport: McpServerConfig["transport"] =
    transportRaw === "http" || transportRaw === "both" ? transportRaw : "stdio";

  return {
    dbPath: path.resolve(process.env.OPENVIKING_DB_PATH ?? "./data/openviking-lancedb"),
    embeddingModel: process.env.EMBEDDING_MODEL ?? "Xenova/bge-m3",
    hfCacheDir: path.resolve(process.env.HF_CACHE_DIR ?? "./models/hf-cache"),
    hfLocalOnly: process.env.HF_LOCAL_ONLY === "true",
    sessionTtlHours: Number(process.env.SESSION_TTL_HOURS ?? "24"),
    transport,
    httpHost: process.env.MCP_HTTP_HOST ?? "127.0.0.1",
    httpPort: Number(process.env.MCP_HTTP_PORT ?? "3333"),
  };
}
