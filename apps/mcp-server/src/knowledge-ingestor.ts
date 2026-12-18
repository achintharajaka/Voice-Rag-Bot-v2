import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { parse as parseCsv } from "csv-parse/sync";
import ExcelJS from "exceljs";
import mammoth from "mammoth";
import { PDFParse } from "pdf-parse";
import type { DialectHint, DomainMode, KnowledgeSourceType } from "@voice-rag/shared";

export interface ExtractedGlossaryCandidate {
  domain: DomainMode;
  dialect: DialectHint;
  sinhala_term: string;
  tamil_standard: string;
  tamil_dialect: string;
  english_alias: string;
  context_note: string;
}

export interface IngestedKnowledgePayload {
  sourceType: KnowledgeSourceType;
  chunks: string[];
  glossaryCandidates: ExtractedGlossaryCandidate[];
}

export function inferSourceType(
  fileName: string,
  explicitType?: KnowledgeSourceType
): KnowledgeSourceType {
  if (explicitType) return explicitType;
  const ext = path.extname(fileName).toLowerCase();
  if (ext === ".pdf") return "pdf";
  if (ext === ".xlsx" || ext === ".xls" || ext === ".ods") return "excel";
  if (ext === ".csv" || ext === ".tsv") return "csv";
  if (ext === ".docx") return "docx";
  if (ext === ".md") return "markdown";
  if (ext === ".json") return "json";
  if (ext === ".sql" || ext === ".prisma" || ext === ".yaml" || ext === ".yml") {
    return "schema";
  }
  if (ext === ".db" || ext === ".sqlite" || ext === ".sqlite3") return "sqlite";
  return "text";
}

export function chunkText(text: string, maxChunkChars = 850, overlap = 120): string[] {
  const normalized = text.replace(/\r\n/g, "\n").trim();
  if (!normalized) return [];
  if (normalized.length <= maxChunkChars) return [normalized];

  const chunks: string[] = [];
  let start = 0;
  while (start < normalized.length) {
    let end = Math.min(normalized.length, start + maxChunkChars);
    if (end < normalized.length) {
      const nl = normalized.lastIndexOf("\n", end);
      const sp = normalized.lastIndexOf(" ", end);
      const breakAt = Math.max(nl, sp);
      if (breakAt > start + Math.floor(maxChunkChars * 0.45)) {
        end = breakAt;
      }
    }
    const piece = normalized.slice(start, end).trim();
    if (piece) chunks.push(piece);
    if (end >= normalized.length) break;
    start = Math.max(start + 1, end - overlap);
  }
  return chunks;
}

function tryExtractGlossaryFromRecord(
  record: Record<string, unknown>
): ExtractedGlossaryCandidate | null {
  const map: Record<string, string> = {};
  for (const [k, v] of Object.entries(record)) {
    map[k.toLowerCase().trim()] = String(v ?? "").trim();
  }

  const si = map.sinhala_term || map.sinhala || map.si || "";
  const ta = map.tamil_standard || map.tamil || map.ta || "";
  const en = map.english_alias || map.english || map.en || "";

  if ((si && (ta || en)) || (ta && en)) {
    const domainRaw = (map.domain || "general").toLowerCase();
    const dialectRaw = (map.dialect || "standard").toLowerCase();
    const domain: DomainMode =
      domainRaw === "medical" || domainRaw === "legal" || domainRaw === "civic"
        ? domainRaw
        : "general";
    const dialect: DialectHint =
      dialectRaw === "jaffna_ta" || dialectRaw === "upcountry"
        ? dialectRaw
        : "standard";

    return {
      domain,
      dialect,
      sinhala_term: si || en,
      tamil_standard: ta || en,
      tamil_dialect: map.tamil_dialect || "",
      english_alias: en,
      context_note: map.context_note || map.note || "",
    };
  }
  return null;
}

const MAX_UPLOAD_BYTES = 15 * 1024 * 1024; // 15 MB hard ceiling

export function sanitizeSourceName(rawName: string): string {
  const base = path.basename(rawName || "unnamed.txt");
  return base.replace(/[<>:"/\\|?*\x00-\x1f]/g, "_").slice(0, 180) || "unnamed.txt";
}

function validateUploadContent(
  sourceType: KnowledgeSourceType,
  buffer?: Buffer,
  textContent?: string
): void {
  if (buffer) {
    if (buffer.byteLength === 0) {
      throw new Error("Uploaded file is empty.");
    }
    if (buffer.byteLength > MAX_UPLOAD_BYTES) {
      throw new Error("Uploaded file exceeds the 15 MB limit.");
    }

    // Block executable binaries masquerading as documents/text
    if (
      (buffer.byteLength >= 2 && buffer[0] === 0x4d && buffer[1] === 0x5a) || // MZ (PE/EXE/DLL)
      (buffer.byteLength >= 4 &&
        buffer[0] === 0x7f &&
        buffer[1] === 0x45 &&
        buffer[2] === 0x4c &&
        buffer[3] === 0x46) || // ELF
      (buffer.byteLength >= 4 &&
        ((buffer[0] === 0xfe && buffer[1] === 0xed && buffer[2] === 0xfa && (buffer[3] === 0xce || buffer[3] === 0xcf)) ||
          (buffer[0] === 0xcf && buffer[1] === 0xfa && buffer[2] === 0xed && buffer[3] === 0xfe)))
    ) {
      throw new Error("Executable binary uploads are blocked for security.");
    }

    if (sourceType === "pdf") {
      if (buffer.subarray(0, 5).toString("ascii") !== "%PDF-") {
        throw new Error("Invalid PDF file signature (expected %PDF- header).");
      }
    } else if (sourceType === "sqlite") {
      if (buffer.subarray(0, 15).toString("ascii") !== "SQLite format 3") {
        throw new Error("Invalid SQLite database header.");
      }
    } else if (sourceType === "docx" || sourceType === "excel") {
      const isZip =
        buffer.byteLength >= 4 &&
        buffer[0] === 0x50 &&
        buffer[1] === 0x4b &&
        (buffer[2] === 0x03 || buffer[2] === 0x05);
      const isOle =
        buffer.byteLength >= 4 &&
        buffer[0] === 0xd0 &&
        buffer[1] === 0xcf &&
        buffer[2] === 0x11 &&
        buffer[3] === 0xe0;
      if (!isZip && !isOle) {
        throw new Error(`Invalid ${sourceType.toUpperCase()} archive signature.`);
      }
    } else {
      // Text-based files must not contain binary NUL bytes
      if (buffer.includes(0x00)) {
        throw new Error(`Binary content cannot be uploaded as ${sourceType}.`);
      }
    }
  } else if (textContent !== undefined && textContent.includes("\x00")) {
    throw new Error("Text input contains invalid NUL bytes.");
  }
}

export async function parseKnowledgeInput(params: {
  sourceName: string;
  sourceType?: KnowledgeSourceType;
  textContent?: string;
  buffer?: Buffer;
}): Promise<IngestedKnowledgePayload> {
  const safeName = sanitizeSourceName(params.sourceName);
  const sourceType = inferSourceType(safeName, params.sourceType);
  validateUploadContent(sourceType, params.buffer, params.textContent);
  const glossaryCandidates: ExtractedGlossaryCandidate[] = [];

  if (sourceType === "pdf") {
    if (!params.buffer) throw new Error("PDF ingestion requires binary file content");
    const parser = new PDFParse({ data: new Uint8Array(params.buffer) });
    try {
      const result = await parser.getText();
      // Strip pdf-parse page footer markers ("-- 1 of N --") so scanned/blank PDFs produce 0 chunks
      const cleanedPdfText = result.text
        .replace(/^[ \t]*--\s+\d+\s+of\s+\d+\s+--[ \t]*$/gm, "")
        .trim();
      return {
        sourceType,
        chunks: chunkText(cleanedPdfText),
        glossaryCandidates,
      };
    } finally {
      await parser.destroy();
    }
  }

  if (sourceType === "docx") {
    if (!params.buffer) throw new Error("DOCX ingestion requires binary file content");
    const res = await mammoth.extractRawText({ buffer: params.buffer });
    return {
      sourceType,
      chunks: chunkText(res.value),
      glossaryCandidates,
    };
  }

  if (sourceType === "excel") {
    if (!params.buffer) throw new Error("Excel ingestion requires binary file content");
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(params.buffer as unknown as ArrayBuffer);
    const lines: string[] = [];

    wb.eachSheet((sheet) => {
      lines.push(`## Sheet: ${sheet.name}`);
      const headers: string[] = [];
      sheet.eachRow((row, rowNumber) => {
        const vals = Array.isArray(row.values)
          ? row.values.slice(1).map((v) =>
              v && typeof v === "object" && "text" in v
                ? String((v as { text: unknown }).text)
                : String(v ?? "")
            )
          : [];
        if (rowNumber === 1) {
          headers.push(...vals);
          lines.push(`Columns: ${headers.join(" | ")}`);
        } else if (vals.some((v) => v.trim().length > 0)) {
          const obj: Record<string, string> = {};
          headers.forEach((h, idx) => {
            obj[h || `col_${idx + 1}`] = vals[idx] ?? "";
          });
          const g = tryExtractGlossaryFromRecord(obj);
          if (g) glossaryCandidates.push(g);
          lines.push(
            headers.length > 0
              ? headers.map((h, i) => `${h}: ${vals[i] ?? ""}`).join("; ")
              : vals.join(" | ")
          );
        }
      });
    });

    return {
      sourceType,
      chunks: chunkText(lines.join("\n")),
      glossaryCandidates,
    };
  }

  if (sourceType === "csv") {
    const rawCsv = params.textContent ?? params.buffer?.toString("utf8") ?? "";
    const delimiter = params.sourceName.toLowerCase().endsWith(".tsv") ? "\t" : ",";
    const records = parseCsv(rawCsv, {
      columns: true,
      skip_empty_lines: true,
      trim: true,
      delimiter,
    }) as Record<string, unknown>[];

    const lines: string[] = [];
    for (const rec of records) {
      const g = tryExtractGlossaryFromRecord(rec);
      if (g) glossaryCandidates.push(g);
      lines.push(
        Object.entries(rec)
          .map(([k, v]) => `${k}: ${String(v ?? "")}`)
          .join("; ")
      );
    }

    return {
      sourceType,
      chunks: chunkText(lines.join("\n")),
      glossaryCandidates,
    };
  }

  if (sourceType === "sqlite") {
    if (!params.buffer) throw new Error("SQLite ingestion requires database file buffer");
    const tmpFile = path.join(
      os.tmpdir(),
      `openviking-ingest-${Date.now()}-${Math.random().toString(16).slice(2)}.sqlite`
    );
    await fs.writeFile(tmpFile, params.buffer);
    const db = new DatabaseSync(tmpFile, { readOnly: true });
    try {
      const tables = db
        .prepare(
          "SELECT name, sql FROM sqlite_master WHERE type IN ('table', 'view') AND name NOT LIKE 'sqlite_%'"
        )
        .all() as { name: string; sql: string | null }[];

      const sections: string[] = [];
      for (const tbl of tables) {
        sections.push(`TABLE ${tbl.name}\nSCHEMA: ${tbl.sql ?? ""}`);
        const safeName = tbl.name.replace(/"/g, '""');
        const rows = db
          .prepare(`SELECT * FROM "${safeName}" LIMIT 200`)
          .all() as Record<string, unknown>[];
        for (const row of rows) {
          const g = tryExtractGlossaryFromRecord(row);
          if (g) glossaryCandidates.push(g);
          sections.push(
            `${tbl.name}: ${Object.entries(row)
              .map(([k, v]) => `${k}=${String(v ?? "")}`)
              .join(", ")}`
          );
        }
      }

      return {
        sourceType,
        chunks: chunkText(sections.join("\n")),
        glossaryCandidates,
      };
    } finally {
      db.close();
      await fs.rm(tmpFile, { force: true });
    }
  }

  if (sourceType === "json") {
    const rawJson = params.textContent ?? params.buffer?.toString("utf8") ?? "";
    try {
      const parsed = JSON.parse(rawJson) as unknown;
      const lines: string[] = [];
      if (Array.isArray(parsed)) {
        for (const item of parsed) {
          if (item && typeof item === "object") {
            const g = tryExtractGlossaryFromRecord(item as Record<string, unknown>);
            if (g) glossaryCandidates.push(g);
            lines.push(JSON.stringify(item));
          } else {
            lines.push(String(item));
          }
        }
      } else {
        lines.push(JSON.stringify(parsed, null, 2));
      }
      return {
        sourceType,
        chunks: chunkText(lines.join("\n")),
        glossaryCandidates,
      };
    } catch {
      return {
        sourceType,
        chunks: chunkText(rawJson),
        glossaryCandidates,
      };
    }
  }

  // text, markdown, schema (.sql, .prisma, .yaml)
  const text = params.textContent ?? params.buffer?.toString("utf8") ?? "";
  return {
    sourceType,
    chunks: chunkText(text),
    glossaryCandidates,
  };
}
