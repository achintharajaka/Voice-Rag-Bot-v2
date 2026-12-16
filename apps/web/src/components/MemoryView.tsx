import { useMemo, useState } from "react";
import {
  BookOpen,
  BookmarkPlus,
  Database,
  FileSpreadsheet,
  FileText,
  Mic,
  Plus,
  Trash2,
  Upload,
} from "lucide-react";
import type {
  DialectHint,
  DomainMode,
  GlossaryRecord,
  KnowledgeDocumentSummary,
  MemoryRecord,
} from "@voice-rag/shared";

type MemoryFilter = "all" | "docs" | "sheets" | "schemas" | "memories" | "glossaries";
type DrawerPanel = "none" | "ingest" | "memory" | "glossary";

interface MemoryViewProps {
  knowledgeDocs: KnowledgeDocumentSummary[];
  memories: MemoryRecord[];
  glossaries: GlossaryRecord[];
  turnCount: number;
  ingesting: boolean;
  onFilesSelected: (files: FileList | null) => Promise<void>;
  onIngestPastedText: (title: string, content: string) => Promise<boolean>;
  onDeleteKnowledge: (sourceId: string) => Promise<void>;
  onSaveMemory: (title: string, content: string, tagsCsv: string) => Promise<boolean>;
  onDeleteMemory: (memoryId: string) => Promise<void>;
  onCreateGlossary: (entry: {
    id: string;
    domain: DomainMode;
    dialect: DialectHint;
    sinhala_term: string;
    tamil_standard: string;
    tamil_dialect: string;
    english_alias: string;
    context_note: string;
  }) => Promise<boolean>;
  onClearAllData: () => Promise<void>;
  onReturnToStudio: () => void;
}

function classifyDocCategory(sourceType: KnowledgeDocumentSummary["source_type"]): "docs" | "sheets" | "schemas" {
  if (sourceType === "csv" || sourceType === "excel") return "sheets";
  if (sourceType === "schema" || sourceType === "sqlite" || sourceType === "json") return "schemas";
  return "docs";
}

export function MemoryView({
  knowledgeDocs,
  memories,
  glossaries,
  turnCount,
  ingesting,
  onFilesSelected,
  onIngestPastedText,
  onDeleteKnowledge,
  onSaveMemory,
  onDeleteMemory,
  onCreateGlossary,
  onClearAllData,
  onReturnToStudio,
}: MemoryViewProps) {
  const [filter, setFilter] = useState<MemoryFilter>("all");
  const [openPanel, setOpenPanel] = useState<DrawerPanel>("none");
  const [search, setSearch] = useState("");
  const [confirmClearAll, setConfirmClearAll] = useState(false);

  // Form states
  const [pastedTitle, setPastedTitle] = useState("");
  const [pastedContent, setPastedContent] = useState("");
  const [memTitle, setMemTitle] = useState("");
  const [memContent, setMemContent] = useState("");
  const [memTags, setMemTags] = useState("");
  const [newGlossary, setNewGlossary] = useState({
    id: "",
    domain: "medical" as DomainMode,
    dialect: "jaffna_ta" as DialectHint,
    sinhala_term: "",
    tamil_standard: "",
    tamil_dialect: "",
    english_alias: "",
    context_note: "",
  });

  const stats = useMemo(() => {
    let docs = 0;
    let sheets = 0;
    let schemas = 0;
    for (const d of knowledgeDocs) {
      const cat = classifyDocCategory(d.source_type);
      if (cat === "docs") docs++;
      else if (cat === "sheets") sheets++;
      else schemas++;
    }
    return { docs, sheets, schemas };
  }, [knowledgeDocs]);

  const filteredDocs = useMemo(() => {
    const q = search.trim().toLowerCase();
    return knowledgeDocs.filter((d) => {
      const cat = classifyDocCategory(d.source_type);
      if (filter === "docs" && cat !== "docs") return false;
      if (filter === "sheets" && cat !== "sheets") return false;
      if (filter === "schemas" && cat !== "schemas") return false;
      if (filter === "memories" || filter === "glossaries") return false;
      if (!q) return true;
      return (
        d.source_name.toLowerCase().includes(q) ||
        d.source_type.toLowerCase().includes(q) ||
        d.preview.toLowerCase().includes(q)
      );
    });
  }, [knowledgeDocs, filter, search]);

  const filteredMemories = useMemo(() => {
    if (filter !== "all" && filter !== "memories") return [];
    const q = search.trim().toLowerCase();
    return memories.filter((m) => {
      if (!q) return true;
      return (
        m.title.toLowerCase().includes(q) ||
        m.content.toLowerCase().includes(q) ||
        m.tags.some((t) => t.toLowerCase().includes(q))
      );
    });
  }, [memories, filter, search]);

  const filteredGlossaries = useMemo(() => {
    const q = search.trim().toLowerCase();
    return glossaries.filter((g) => {
      if (!q) return true;
      return (
        g.sinhala_term.toLowerCase().includes(q) ||
        g.tamil_standard.toLowerCase().includes(q) ||
        g.tamil_dialect.toLowerCase().includes(q) ||
        g.english_alias.toLowerCase().includes(q) ||
        g.domain.includes(q)
      );
    });
  }, [glossaries, search]);

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
      {/* Top Wireframe Header */}
      <div className="page-header">
        <div>
          <h1 className="page-title">Data Integration & Saved User Memory</h1>
          <p className="page-subtitle">
            Ingest PDFs, CSVs, Excel workbooks, SQL databases, schemas, glossaries, and saved
            memories into OpenViking LanceDB.
          </p>
        </div>
        <div className="chips-row">
          <button
            type="button"
            className="m3-btn tonal"
            onClick={() => setOpenPanel((p) => (p === "ingest" ? "none" : "ingest"))}
          >
            <Upload size={15} /> Ingest Data Source
          </button>
          {!confirmClearAll ? (
            <button
              type="button"
              className="m3-btn danger"
              onClick={() => setConfirmClearAll(true)}
            >
              <Trash2 size={15} /> Clear All Data
            </button>
          ) : (
            <div className="chips-row">
              <button
                type="button"
                className="m3-btn"
                onClick={() => setConfirmClearAll(false)}
              >
                Cancel
              </button>
              <button
                type="button"
                className="m3-btn recording"
                onClick={async () => {
                  await onClearAllData();
                  setConfirmClearAll(false);
                }}
              >
                Confirm Erase All
              </button>
            </div>
          )}
          <button type="button" className="m3-btn filled" onClick={onReturnToStudio}>
            <Mic size={15} /> Return to Voice Studio
          </button>
        </div>
      </div>

      {/* Exact 4-Card Wireframe Summary Row */}
      <div className="summary-cards-grid">
        <button
          type="button"
          className={`summary-card ${filter === "docs" ? "active" : ""}`}
          onClick={() => setFilter((f) => (f === "docs" ? "all" : "docs"))}
        >
          <div className="summary-card-icon">
            <FileText size={18} />
          </div>
          <div>
            <div className="summary-card-title">PDF & Docs</div>
            <div className="summary-card-sub">{stats.docs} indexed</div>
          </div>
        </button>

        <button
          type="button"
          className={`summary-card ${filter === "sheets" ? "active" : ""}`}
          onClick={() => setFilter((f) => (f === "sheets" ? "all" : "sheets"))}
        >
          <div className="summary-card-icon">
            <FileSpreadsheet size={18} />
          </div>
          <div>
            <div className="summary-card-title">CSV & Excel</div>
            <div className="summary-card-sub">{stats.sheets} workbooks</div>
          </div>
        </button>

        <button
          type="button"
          className={`summary-card ${filter === "schemas" ? "active" : ""}`}
          onClick={() => setFilter((f) => (f === "schemas" ? "all" : "schemas"))}
        >
          <div className="summary-card-icon">
            <Database size={18} />
          </div>
          <div>
            <div className="summary-card-title">SQL & Schemas</div>
            <div className="summary-card-sub">{stats.schemas} local schemas/DBs</div>
          </div>
        </button>

        <button
          type="button"
          className={`summary-card ${filter === "memories" ? "active" : ""}`}
          onClick={() => setFilter((f) => (f === "memories" ? "all" : "memories"))}
        >
          <div className="summary-card-icon">
            <BookmarkPlus size={18} />
          </div>
          <div>
            <div className="summary-card-title">User Memory</div>
            <div className="summary-card-sub">
              {memories.length} memories · {turnCount} live turns
            </div>
          </div>
        </button>
      </div>

      {/* Main Knowledge & Memory Workspace Card */}
      <section className="m3-card">
        {/* Toolbar: Action Toggles + Filter Pills + Search */}
        <div className="card-header-row">
          <div className="chips-row">
            <div className="m3-segmented">
              {(
                [
                  { id: "all", label: "All Entries" },
                  { id: "memories", label: `Memories (${memories.length})` },
                  { id: "glossaries", label: `Glossaries (${glossaries.length})` },
                ] as { id: MemoryFilter; label: string }[]
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  className={`m3-seg-btn ${filter === tab.id ? "active" : ""}`}
                  onClick={() => setFilter(tab.id)}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          <div className="chips-row">
            <button
              type="button"
              className={`m3-btn ${openPanel === "ingest" ? "tonal" : ""}`}
              onClick={() => setOpenPanel((p) => (p === "ingest" ? "none" : "ingest"))}
            >
              <Upload size={14} /> File / Text
            </button>
            <button
              type="button"
              className={`m3-btn ${openPanel === "memory" ? "tonal" : ""}`}
              onClick={() => setOpenPanel((p) => (p === "memory" ? "none" : "memory"))}
            >
              <BookmarkPlus size={14} /> Add Memory
            </button>
            <button
              type="button"
              className={`m3-btn ${openPanel === "glossary" ? "tonal" : ""}`}
              onClick={() => {
                setFilter("glossaries");
                setOpenPanel((p) => (p === "glossary" ? "none" : "glossary"));
              }}
            >
              <BookOpen size={14} /> Add Glossary
            </button>
          </div>
        </div>

        {/* Collapsible Ingest Panel */}
        {openPanel === "ingest" && (
          <div className="m3-tonal-card" style={{ gap: 14 }}>
            <label className="dropzone">
              <input
                type="file"
                multiple
                style={{ display: "none" }}
                accept=".pdf,.xlsx,.xls,.ods,.csv,.tsv,.docx,.txt,.md,.json,.sql,.prisma,.yaml,.yml,.db,.sqlite,.sqlite3"
                onChange={(e) => void onFilesSelected(e.target.files)}
              />
              <Upload size={22} color="var(--md-primary)" />
              <div style={{ fontWeight: 600, marginTop: 6 }}>
                {ingesting
                  ? "Parsing & Embedding into OpenViking LanceDB…"
                  : "Upload PDF, Excel (.xlsx), CSV, Word (.docx), SQL/Prisma Schema, JSON, or SQLite DB"}
              </div>
              <div style={{ fontSize: "0.78rem", color: "var(--md-on-surface-variant)" }}>
                Spreadsheets with Sinhala/Tamil/English columns also enrich OpenViking glossaries.
              </div>
            </label>

            <form
              style={{ display: "flex", flexDirection: "column", gap: 10 }}
              onSubmit={async (e) => {
                e.preventDefault();
                if (!pastedTitle.trim() || !pastedContent.trim()) return;
                const ok = await onIngestPastedText(pastedTitle.trim(), pastedContent);
                if (ok) {
                  setPastedTitle("");
                  setPastedContent("");
                }
              }}
            >
              <div className="two-col-fields">
                <div className="m3-field">
                  <label>Source Name</label>
                  <input
                    className="m3-input"
                    value={pastedTitle}
                    onChange={(e) => setPastedTitle(e.target.value)}
                    placeholder="e.g. patient_intake_schema.sql or protocol_notes.txt"
                  />
                </div>
                <div className="m3-field" style={{ justifyContent: "flex-end" }}>
                  <button type="submit" className="m3-btn filled" disabled={ingesting}>
                    <Plus size={15} /> Index Text / Schema into OpenViking
                  </button>
                </div>
              </div>
              <textarea
                className="m3-textarea"
                rows={3}
                value={pastedContent}
                onChange={(e) => setPastedContent(e.target.value)}
                placeholder="Paste raw text, Markdown, JSON config, or SQL DDL schema…"
              />
            </form>
          </div>
        )}

        {/* Collapsible Save User Memory Form */}
        {openPanel === "memory" && (
          <form
            className="m3-tonal-card"
            onSubmit={async (e) => {
              e.preventDefault();
              if (!memTitle.trim() || !memContent.trim()) return;
              const ok = await onSaveMemory(memTitle.trim(), memContent.trim(), memTags);
              if (ok) {
                setMemTitle("");
                setMemContent("");
                setMemTags("");
              }
            }}
          >
            <div className="two-col-fields">
              <div className="m3-field">
                <label>Memory Title</label>
                <input
                  className="m3-input"
                  value={memTitle}
                  onChange={(e) => setMemTitle(e.target.value)}
                  placeholder="e.g. Allergy Notice or Jaffna Dialect Preference"
                />
              </div>
              <div className="m3-field">
                <label>Tags (comma separated)</label>
                <input
                  className="m3-input"
                  value={memTags}
                  onChange={(e) => setMemTags(e.target.value)}
                  placeholder="medical, patient-402"
                />
              </div>
            </div>
            <textarea
              className="m3-textarea"
              rows={2}
              value={memContent}
              onChange={(e) => setMemContent(e.target.value)}
              placeholder="Persistent note or user fact to ground future translations…"
            />
            <div style={{ display: "flex", justifyContent: "flex-end" }}>
              <button type="submit" className="m3-btn filled">
                <Plus size={15} /> Save Persistent Memory
              </button>
            </div>
          </form>
        )}

        {/* Collapsible Add Glossary Term Form */}
        {openPanel === "glossary" && (
          <form
            className="m3-tonal-card"
            onSubmit={async (e) => {
              e.preventDefault();
              if (!newGlossary.sinhala_term.trim() || !newGlossary.tamil_standard.trim()) return;
              const ok = await onCreateGlossary({
                ...newGlossary,
                id: newGlossary.id.trim() || `custom_${Date.now()}`,
              });
              if (ok) {
                setNewGlossary((prev) => ({
                  ...prev,
                  id: "",
                  sinhala_term: "",
                  tamil_standard: "",
                  tamil_dialect: "",
                  english_alias: "",
                  context_note: "",
                }));
              }
            }}
          >
            <div className="three-col-fields">
              <div className="m3-field">
                <label>Domain</label>
                <select
                  className="m3-select"
                  value={newGlossary.domain}
                  onChange={(e) =>
                    setNewGlossary((p) => ({ ...p, domain: e.target.value as DomainMode }))
                  }
                >
                  <option value="medical">medical</option>
                  <option value="legal">legal</option>
                  <option value="civic">civic</option>
                  <option value="general">general</option>
                </select>
              </div>
              <div className="m3-field">
                <label>Dialect</label>
                <select
                  className="m3-select"
                  value={newGlossary.dialect}
                  onChange={(e) =>
                    setNewGlossary((p) => ({ ...p, dialect: e.target.value as DialectHint }))
                  }
                >
                  <option value="standard">standard</option>
                  <option value="jaffna_ta">jaffna_ta</option>
                  <option value="upcountry">upcountry</option>
                </select>
              </div>
              <div className="m3-field">
                <label>English Term</label>
                <input
                  className="m3-input"
                  value={newGlossary.english_alias}
                  onChange={(e) =>
                    setNewGlossary((p) => ({ ...p, english_alias: e.target.value }))
                  }
                />
              </div>
            </div>
            <div className="three-col-fields">
              <div className="m3-field">
                <label>Sinhala Term (`sin_Sinh`)</label>
                <input
                  required
                  className="m3-input"
                  value={newGlossary.sinhala_term}
                  onChange={(e) =>
                    setNewGlossary((p) => ({ ...p, sinhala_term: e.target.value }))
                  }
                />
              </div>
              <div className="m3-field">
                <label>Tamil Standard (`tam_Taml`)</label>
                <input
                  required
                  className="m3-input"
                  value={newGlossary.tamil_standard}
                  onChange={(e) =>
                    setNewGlossary((p) => ({ ...p, tamil_standard: e.target.value }))
                  }
                />
              </div>
              <div className="m3-field">
                <label>Tamil Dialect Variant</label>
                <input
                  className="m3-input"
                  value={newGlossary.tamil_dialect}
                  onChange={(e) =>
                    setNewGlossary((p) => ({ ...p, tamil_dialect: e.target.value }))
                  }
                />
              </div>
            </div>
            <div style={{ display: "flex", justifyContent: "flex-end" }}>
              <button type="submit" className="m3-btn filled">
                <Plus size={15} /> Add Glossary Term
              </button>
            </div>
          </form>
        )}

        {/* Filter Search Box */}
        <input
          className="m3-input"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder={
            filter === "glossaries"
              ? "Search Sinhala, Tamil, dialect variants, or English terms…"
              : "Search indexed files, schemas, or saved user memories…"
          }
        />

        {/* Wireframe Table: Unified Knowledge & Memory Entries OR Glossaries */}
        {filter === "glossaries" ? (
          <div style={{ overflowX: "auto" }}>
            <table className="m3-table">
              <thead>
                <tr>
                  <th>Domain / Dialect</th>
                  <th>Sinhala (`sin_Sinh`)</th>
                  <th>Tamil (`tam_Taml`)</th>
                  <th>Dialect Variant</th>
                  <th>English & Context</th>
                </tr>
              </thead>
              <tbody>
                {filteredGlossaries.map((g) => (
                  <tr key={g.id}>
                    <td className="mono">
                      <div>{g.domain}</div>
                      <div style={{ fontSize: "0.74rem", color: "var(--md-on-surface-variant)" }}>
                        {g.dialect}
                      </div>
                    </td>
                    <td>{g.sinhala_term}</td>
                    <td>{g.tamil_standard}</td>
                    <td>{g.tamil_dialect || "—"}</td>
                    <td>
                      <div>{g.english_alias}</div>
                      <div style={{ fontSize: "0.74rem", color: "var(--md-on-surface-variant)" }}>
                        {g.context_note}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div style={{ overflowX: "auto" }}>
            <table className="m3-table">
              <thead>
                <tr>
                  <th>Source / Memory Entry</th>
                  <th>Format</th>
                  <th>Chunks / Tags</th>
                  <th>OpenViking URI</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {filteredDocs.map((d) => (
                  <tr key={`doc-${d.source_id}`}>
                    <td>
                      <div style={{ fontWeight: 600 }}>{d.source_name}</div>
                      <div style={{ fontSize: "0.76rem", color: "var(--md-on-surface-variant)" }}>
                        {d.preview}…
                      </div>
                    </td>
                    <td>
                      <span className="m3-badge">{d.source_type.toUpperCase()}</span>
                    </td>
                    <td className="mono">{d.chunk_count} chunks</td>
                    <td className="mono" style={{ fontSize: "0.76rem", color: "var(--md-primary)" }}>
                      viking://resources/knowledge/{d.source_id}
                    </td>
                    <td style={{ textAlign: "right" }}>
                      <button
                        type="button"
                        className="m3-btn danger m3-icon-btn"
                        style={{ width: 32, height: 32, minHeight: 32 }}
                        onClick={() => void onDeleteKnowledge(d.source_id)}
                        title="Delete knowledge source"
                        aria-label={`Delete ${d.source_name}`}
                      >
                        <Trash2 size={14} />
                      </button>
                    </td>
                  </tr>
                ))}

                {filteredMemories.map((m) => (
                  <tr key={`mem-${m.memory_id}`}>
                    <td>
                      <div style={{ fontWeight: 600 }}>User Memory: &ldquo;{m.title}&rdquo;</div>
                      <div style={{ fontSize: "0.78rem", color: "var(--md-on-surface-variant)" }}>
                        {m.content}
                      </div>
                    </td>
                    <td>
                      <span className="m3-badge ok">Session Memory</span>
                    </td>
                    <td>
                      <div className="chips-row">
                        {m.tags.length > 0
                          ? m.tags.map((t) => (
                              <span key={t} className="m3-badge">
                                #{t}
                              </span>
                            ))
                          : "—"}
                      </div>
                    </td>
                    <td className="mono" style={{ fontSize: "0.76rem", color: "var(--md-primary)" }}>
                      viking://memories/{m.memory_id}
                    </td>
                    <td style={{ textAlign: "right" }}>
                      <button
                        type="button"
                        className="m3-btn danger m3-icon-btn"
                        style={{ width: 32, height: 32, minHeight: 32 }}
                        onClick={() => void onDeleteMemory(m.memory_id)}
                        title="Delete saved memory"
                        aria-label={`Delete ${m.title}`}
                      >
                        <Trash2 size={14} />
                      </button>
                    </td>
                  </tr>
                ))}

                {filteredDocs.length === 0 && filteredMemories.length === 0 && (
                  <tr>
                    <td colSpan={5} style={{ color: "var(--md-on-surface-variant)", padding: 20 }}>
                      No matching documents or memories yet. Upload a file, paste a schema, or add
                      a persistent user memory above.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
