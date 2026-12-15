import type { DialectHint, DomainMode } from "./types.js";

export type ParsedOpenVikingUri =
  | {
      kind: "glossaries";
      domain?: DomainMode;
      dialect?: DialectHint;
      raw: string;
    }
  | {
      kind: "session_turns";
      sessionId: string;
      raw: string;
    }
  | {
      kind: "knowledge";
      sourceId: string;
      raw: string;
    }
  | {
      kind: "memories";
      memoryId?: string;
      raw: string;
    };

export function buildGlossaryUri(domain: DomainMode, dialect?: DialectHint): string {
  if (dialect) {
    return `viking://resources/glossaries/${domain}/${dialect}`;
  }
  return `viking://resources/glossaries/${domain}`;
}

export function buildDialectGlossaryUri(dialect: DialectHint): string {
  return `viking://resources/glossaries/dialects/${dialect}`;
}

export function buildSessionTurnsUri(sessionId: string): string {
  return `viking://sessions/${encodeURIComponent(sessionId)}/turns`;
}

export function buildKnowledgeUri(sourceId: string): string {
  return `viking://resources/knowledge/${encodeURIComponent(sourceId)}`;
}

export function buildMemoryUri(memoryId?: string): string {
  return memoryId
    ? `viking://memories/${encodeURIComponent(memoryId)}`
    : `viking://memories`;
}

export function parseOpenVikingUri(uri: string): ParsedOpenVikingUri {
  if (!uri.startsWith("viking://")) {
    throw new Error(`Invalid OpenViking URI: ${uri}`);
  }
  const rest = uri.slice("viking://".length);
  const parts = rest.split("/").filter(Boolean);

  if (parts[0] === "resources" && parts[1] === "glossaries") {
    if (parts[2] === "dialects" && parts[3]) {
      return {
        kind: "glossaries",
        dialect: parts[3] as DialectHint,
        raw: uri,
      };
    }
    return {
      kind: "glossaries",
      domain: parts[2] as DomainMode | undefined,
      dialect: parts[3] as DialectHint | undefined,
      raw: uri,
    };
  }

  if (parts[0] === "resources" && parts[1] === "knowledge" && parts[2]) {
    return {
      kind: "knowledge",
      sourceId: decodeURIComponent(parts[2]),
      raw: uri,
    };
  }

  if (parts[0] === "memories") {
    return {
      kind: "memories",
      memoryId: parts[1] ? decodeURIComponent(parts[1]) : undefined,
      raw: uri,
    };
  }

  if (parts[0] === "sessions" && parts[1] && parts[2] === "turns") {
    return {
      kind: "session_turns",
      sessionId: decodeURIComponent(parts[1]),
      raw: uri,
    };
  }

  throw new Error(`Unsupported OpenViking URI path: ${uri}`);
}
