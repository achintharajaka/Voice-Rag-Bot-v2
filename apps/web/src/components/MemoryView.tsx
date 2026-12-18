import { useMemo, useState } from "react";
import {
  BookOpen,
  BookmarkPlus,
  Database,
  FileArchive,
  GripVertical,
  Lock,
  Mic,
  Plus,
  Trash2,
  Upload,
} from "lucide-react";
import {
  MEMORY_ENGINE_CATALOG,
  type BackupRestoreMode,
  type DialectHint,
  type DomainMode,
  type GlossaryRecord,
  type KnowledgeDocumentSummary,
  type MemoryEngineId,
  type MemoryEngineInsights,
  type MemoryRecord,
  type UiLanguage,
  type UserRole,
  type VoiceRagBackupBundle,
} from "@voice-rag/shared";
import { formatByteSize, type UploadProgressState } from "../lib/ui-types.js";
import { getCopy } from "../lib/i18n.js";
import {
  BackupRestorePanel,
  type BackupExportActionResult,
  type BackupImportActionResult,
} from "./BackupRestorePanel.js";
import {
  ClearableInput,
  ExpandablePanel,
  GooeyFilterDef,
  PullToRefreshContainer,
  RollingNumber,
} from "./MotionPrimitives.js";

type MemoryFilter = "all" | "docs" | "sheets" | "schemas" | "memories" | "glossaries";
type DrawerPanel = "none" | "ingest" | "memory" | "glossary" | "backup";

interface MemoryViewProps {
  uiLang: UiLanguage;
  userRole: UserRole;
  memoryEngine: MemoryEngineId;
  memoryInsights: MemoryEngineInsights | null;
  onQuickSwitchMemoryEngine: (engine: MemoryEngineId) => Promise<void>;
  knowledgeDocs: KnowledgeDocumentSummary[];
  memories: MemoryRecord[];
  glossaries: GlossaryRecord[];
  turnCount: number;
  sessionCount: number;
  ingesting: boolean;
  uploadProgress?: UploadProgressState | null;
  onRefresh: () => Promise<void>;
  onExportBackup: (opts: {
    includeSecrets: boolean;
    passphrase?: string;
  }) => Promise<BackupExportActionResult>;
  onImportBackup: (
    opts: {
      bundle: VoiceRagBackupBundle;
      mode: BackupRestoreMode;
      passphrase?: string;
      restoreSettings: boolean;
      restoreMemory: boolean;
    },
    onProgress?: (percent: number, phase: "uploading" | "restoring") => void
  ) => Promise<BackupImportActionResult>;
  onFilesSelected: (files: FileList | null) => Promise<void>;
  onIngestPastedText: (title: string, content: string) => Promise<boolean>;
  onDeleteKnowledge: (sourceId: string) => Promise<void>;
  onSaveMemory: (title: string, content: string, tagsCsv: string) => Promise<boolean>;
  onReorderMemories: (orderedIds: string[]) => Promise<void>;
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

function classifyDocCategory(
  sourceType: KnowledgeDocumentSummary["source_type"]
): "docs" | "sheets" | "schemas" {
  if (sourceType === "csv" || sourceType === "excel") return "sheets";
  if (sourceType === "schema" || sourceType === "sqlite" || sourceType === "json") {
    return "schemas";
  }
  return "docs";
}

export function MemoryView({
  uiLang,
  userRole,
  memoryEngine,
  memoryInsights,
  onQuickSwitchMemoryEngine,
  knowledgeDocs,
  memories,
  glossaries,
  turnCount,
  sessionCount,
  ingesting,
  uploadProgress = null,
  onRefresh,
  onExportBackup,
  onImportBackup,
  onFilesSelected,
  onIngestPastedText,
  onDeleteKnowledge,
  onSaveMemory,
  onReorderMemories,
  onDeleteMemory,
  onCreateGlossary,
  onClearAllData,
  onReturnToStudio,
}: MemoryViewProps) {
  const copy = getCopy(uiLang);
  const [filter, setFilter] = useState<MemoryFilter>("all");
  const [openPanel, setOpenPanel] = useState<DrawerPanel>("none");
  const [actionsExpanded, setActionsExpanded] = useState(false);
  const [search, setSearch] = useState("");
  const [confirmClearAll, setConfirmClearAll] = useState(false);

  // Drag-to-reorder state for Saved User Memories (Animation 04: 105% lift + sibling slide)
  const [draggedMemId, setDraggedMemId] = useState<string | null>(null);
  const [dragOverMemId, setDragOverMemId] = useState<string | null>(null);

  // Drawer form states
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

  const isSuperadmin = userRole === "superadmin";
  const enginePreset = MEMORY_ENGINE_CATALOG[memoryEngine];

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

  const handleDropMemory = async (targetId: string) => {
    if (!draggedMemId || draggedMemId === targetId) {
      setDraggedMemId(null);
      setDragOverMemId(null);
      return;
    }
    const ids = memories.map((m) => m.memory_id);
    const fromIdx = ids.indexOf(draggedMemId);
    const toIdx = ids.indexOf(targetId);
    if (fromIdx < 0 || toIdx < 0) return;

    const reordered = [...ids];
    const [moved] = reordered.splice(fromIdx, 1);
    reordered.splice(toIdx, 0, moved!);

    setDraggedMemId(null);
    setDragOverMemId(null);
    await onReorderMemories(reordered);
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
      <GooeyFilterDef />

      <div className="page-header">
        <div>
          <h1 className="page-title">{copy.memory.title}</h1>
          <p className="page-subtitle">
            {copy.memory.subtitle} ({enginePreset.label} — {enginePreset.license})
          </p>
        </div>
        <div className="chips-row">
          <div className="m3-segmented" role="group" aria-label="Active MIT memory engine">
            {(Object.keys(MEMORY_ENGINE_CATALOG) as MemoryEngineId[]).map((id) => (
              <button
                key={id}
                type="button"
                className={`m3-seg-btn ${memoryEngine === id ? "active" : ""}`}
                disabled={!isSuperadmin && memoryEngine !== id}
                onClick={() => {
                  if (isSuperadmin && memoryEngine !== id) {
                    void onQuickSwitchMemoryEngine(id);
                  }
                }}
              >
                {MEMORY_ENGINE_CATALOG[id].label.split(" ")[0]}
              </button>
            ))}
          </div>
          {isSuperadmin && (
            <button
              type="button"
              className="m3-btn tonal"
              onClick={() => setOpenPanel((p) => (p === "ingest" ? "none" : "ingest"))}
            >
              <Upload size={15} /> {copy.memory.uploadFileBtn}
            </button>
          )}
          {!confirmClearAll ? (
            <button
              type="button"
              className="m3-btn danger"
              onClick={() => setConfirmClearAll(true)}
            >
              <Trash2 size={15} /> {copy.memory.clearPersonalBtn}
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
                {copy.account.clearAllBtn}
              </button>
            </div>
          )}
          <button type="button" className="m3-btn filled" onClick={onReturnToStudio}>
            <Mic size={15} /> {copy.info.backToHomeBtn}
          </button>
        </div>
      </div>

      {/* Single Unified Metric Strip */}
      <div className="metrics-strip" role="group" aria-label="Knowledge and Memory Metrics">
        <button
          type="button"
          className={`metrics-strip-cell ${filter === "docs" ? "active" : ""}`}
          onClick={() => setFilter((f) => (f === "docs" ? "all" : "docs"))}
        >
          <span className="metrics-strip-label">{copy.memory.docsLabel}</span>
          <span className="metrics-strip-value">
            <RollingNumber value={stats.docs} />
            <span className="section-caption">{copy.memory.docsUnit}</span>
          </span>
        </button>

        <button
          type="button"
          className={`metrics-strip-cell ${filter === "sheets" ? "active" : ""}`}
          onClick={() => setFilter((f) => (f === "sheets" ? "all" : "sheets"))}
        >
          <span className="metrics-strip-label">CSV and Excel</span>
          <span className="metrics-strip-value">
            <RollingNumber value={stats.sheets} />
            <span className="section-caption">workbooks</span>
          </span>
        </button>

        <button
          type="button"
          className={`metrics-strip-cell ${filter === "schemas" ? "active" : ""}`}
          onClick={() => setFilter((f) => (f === "schemas" ? "all" : "schemas"))}
        >
          <span className="metrics-strip-label">SQL and Schemas</span>
          <span className="metrics-strip-value">
            <RollingNumber value={stats.schemas} />
            <span className="section-caption">local schemas</span>
          </span>
        </button>

        <button
          type="button"
          className={`metrics-strip-cell ${filter === "memories" ? "active" : ""}`}
          onClick={() => setFilter((f) => (f === "memories" ? "all" : "memories"))}
        >
          <span className="metrics-strip-label">User Memory</span>
          <span className="metrics-strip-value">
            <RollingNumber value={memories.length} />
            <span className="section-caption">
              saved, <RollingNumber value={turnCount} /> turns
            </span>
          </span>
        </button>
      </div>

      {/* Live Engine-Specific Insights Panel (Hindsight Reflect / Supermemory Graph / OpenViking URI) */}
      {memoryEngine === "hindsight" && memoryInsights && (
        <section className="m3-card" style={{ gap: 12 }}>
          <div className="card-header-row">
            <div>
              <h2 className="section-heading">
                <Database size={15} style={{ verticalAlign: "middle", marginRight: 6 }} />
                Hindsight Memory Bank &amp; Reflect Observations
              </h2>
              <p className="section-caption">
                TEMPR 4-way RRF recall across world facts, conversation experiences, and opinions.
              </p>
            </div>
            <span className="m3-badge ok">
              {memoryInsights.hindsightUnits.length} Bank Units
            </span>
          </div>
          {memoryInsights.hindsightObservations.length > 0 ? (
            <div className="chips-row">
              {memoryInsights.hindsightObservations.map((obs, idx) => (
                <span key={idx} className="m3-badge primary">
                  {obs}
                </span>
              ))}
            </div>
          ) : (
            <div className="section-caption">
              Speak or save memories to populate Hindsight entities and Reflect observations.
            </div>
          )}
        </section>
      )}

      {memoryEngine === "supermemory" && memoryInsights?.supermemoryProfile && (
        <section className="m3-card" style={{ gap: 12 }}>
          <div className="card-header-row">
            <div>
              <h2 className="section-heading">
                <Database size={15} style={{ verticalAlign: "middle", marginRight: 6 }} />
                Supermemory User Profile &amp; Memory Graph (Free MIT Local)
              </h2>
              <p className="section-caption">
                Maintains instant Static Profile facts, Dynamic context, and graph superseding edges.
              </p>
            </div>
            <div className="chips-row">
              <span className="m3-badge primary">
                {memoryInsights.supermemoryProfile.graphEdgeCount} Graph Edges
              </span>
              <span className="m3-badge ok">
                {memoryInsights.supermemoryProfile.supersededCount} Superseded
              </span>
            </div>
          </div>
          {memoryInsights.supermemoryProfile.staticFacts.length > 0 ||
          memoryInsights.supermemoryProfile.dynamicContext.length > 0 ? (
            <div className="chips-row">
              {memoryInsights.supermemoryProfile.staticFacts.map((fact, idx) => (
                <span key={`sf-${idx}`} className="m3-badge primary">
                  Static: {fact}
                </span>
              ))}
              {memoryInsights.supermemoryProfile.dynamicContext.map((dyn, idx) => (
                <span key={`df-${idx}`} className="m3-badge">
                  Dynamic: {dyn}
                </span>
              ))}
            </div>
          ) : (
            <div className="section-caption">
              Share preferences, names, or notes in conversation to populate your automatic User
              Profile.
            </div>
          )}
        </section>
      )}

      <section className="m3-card">
        <div className="card-header-row">
          <div className="m3-segmented">
            {(
              [
                { id: "all", label: copy.memory.allEntriesTab },
                { id: "memories", label: `${copy.memory.memoriesTab} (${memories.length})` },
                { id: "glossaries", label: `${copy.memory.glossariesTab} (${glossaries.length})` },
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

          {/* Transition 05: Gooey Plus Cluster Reveal */}
          <div className="gooey-bar">
            <button
              type="button"
              className="m3-btn tonal"
              onClick={() => setActionsExpanded((v) => !v)}
              aria-expanded={actionsExpanded}
            >
              <span key={String(actionsExpanded)} className="icon-swap">
                <Plus size={15} />
              </span>
              {actionsExpanded ? copy.memory.hideActionsBtn : copy.memory.addEntryBtn}
            </button>

            {actionsExpanded && (
              <>
                {isSuperadmin && (
                  <button
                    type="button"
                    className={`m3-btn ${openPanel === "ingest" ? "filled" : ""}`}
                    onClick={() => setOpenPanel((p) => (p === "ingest" ? "none" : "ingest"))}
                  >
                    <Upload size={14} /> {copy.memory.uploadFileBtn}
                  </button>
                )}
                <button
                  type="button"
                  className={`m3-btn ${openPanel === "memory" ? "filled" : ""}`}
                  onClick={() => setOpenPanel((p) => (p === "memory" ? "none" : "memory"))}
                >
                  <BookmarkPlus size={14} /> {copy.memory.saveMemBtn}
                </button>
                {isSuperadmin && (
                  <button
                    type="button"
                    className={`m3-btn ${openPanel === "glossary" ? "filled" : ""}`}
                    onClick={() => {
                      setFilter("glossaries");
                      setOpenPanel((p) => (p === "glossary" ? "none" : "glossary"));
                    }}
                  >
                    <BookOpen size={14} /> {copy.memory.glossaryTermBtn}
                  </button>
                )}
              </>
            )}
            <button
              type="button"
              className={`m3-btn ${openPanel === "backup" ? "filled" : "tonal"}`}
              onClick={() => setOpenPanel((p) => (p === "backup" ? "none" : "backup"))}
            >
              <FileArchive size={14} /> {copy.backup.btnLabel}
            </button>
          </div>
        </div>

        {!isSuperadmin && (
          <div className="section-caption">
            <Lock size={13} style={{ verticalAlign: "middle", marginRight: 5 }} />
            {copy.memory.nonAdminNotice}
          </div>
        )}

        {/* Animation 05: 350ms Fast-First-Then-Slow Expandable Drawers */}
        {uploadProgress && (
          <div
            className={`upload-progress-card ${
              uploadProgress.phase === "error"
                ? "error"
                : uploadProgress.phase === "done"
                  ? "done"
                  : ""
            }`}
            role="status"
          >
            <div className="card-header-row" style={{ gap: 8 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                <Upload size={15} color="var(--md-primary)" />
                <strong style={{ fontSize: "0.88rem" }}>{uploadProgress.fileName}</strong>
                {uploadProgress.totalFiles > 1 && (
                  <span className="m3-badge">
                    {uploadProgress.fileIndex}/{uploadProgress.totalFiles}
                  </span>
                )}
                <span className="m3-badge primary mono">
                  {formatByteSize(uploadProgress.totalBytes)}
                </span>
              </div>
              <span
                className={`m3-badge mono ${
                  uploadProgress.phase === "done"
                    ? "ok"
                    : uploadProgress.phase === "error"
                      ? "err"
                      : "primary"
                }`}
              >
                {uploadProgress.phase === "uploading"
                  ? `${uploadProgress.percent}%`
                  : uploadProgress.phase === "indexing"
                    ? copy.memory.uploadIndexing
                    : uploadProgress.phase === "done"
                      ? copy.memory.uploadSuccess
                      : copy.memory.uploadFailed}
              </span>
            </div>

            {uploadProgress.active && (
              <>
                <div className="upload-progress-track">
                  <div
                    className={`upload-progress-fill ${
                      uploadProgress.phase === "indexing" ? "indeterminate" : ""
                    }`}
                    style={{ width: `${Math.min(100, Math.max(4, uploadProgress.percent))}%` }}
                  />
                </div>
                <div className="section-caption mono" style={{ fontSize: "0.78rem" }}>
                  {uploadProgress.phase === "uploading"
                    ? `${copy.memory.uploadSending}: ${formatByteSize(
                        uploadProgress.loadedBytes
                      )} / ${formatByteSize(uploadProgress.totalBytes)} (${uploadProgress.percent}%)`
                    : `${formatByteSize(uploadProgress.totalBytes)} — ${copy.memory.uploadIndexing}`}
                </div>
              </>
            )}

            {uploadProgress.message && (
              <div
                className="section-caption"
                style={{
                  color:
                    uploadProgress.phase === "error"
                      ? "var(--md-danger)"
                      : "var(--md-on-surface)",
                }}
              >
                {uploadProgress.message}
              </div>
            )}
          </div>
        )}

        <ExpandablePanel open={openPanel === "ingest" && isSuperadmin}>
          <div className="m3-section-block" style={{ gap: 14 }}>
            <label className="dropzone">
              <input
                type="file"
                multiple
                style={{ display: "none" }}
                accept=".pdf,.xlsx,.xls,.ods,.csv,.tsv,.docx,.txt,.md,.json,.sql,.prisma,.yaml,.yml,.db,.sqlite,.sqlite3"
                onChange={(e) => {
                  const files = e.target.files;
                  void onFilesSelected(files);
                  e.target.value = "";
                }}
              />
              <Upload size={22} color="var(--md-primary)" />
              <div style={{ fontWeight: 600, marginTop: 6 }}>
                {ingesting && uploadProgress
                  ? `${uploadProgress.fileName} (${formatByteSize(uploadProgress.totalBytes)}) — ${
                      uploadProgress.phase === "uploading"
                        ? `${uploadProgress.percent}%`
                        : copy.memory.uploadIndexing
                    }`
                  : ingesting
                    ? copy.memory.uploadIndexing
                    : copy.memory.uploadPrompt}
              </div>
              <div className="section-caption">
                {copy.memory.uploadLimitHint}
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
                    placeholder="hospital_schema.sql or protocol_notes.txt"
                  />
                </div>
                <div className="m3-field" style={{ justifyContent: "flex-end" }}>
                  <button type="submit" className="m3-btn filled" disabled={ingesting}>
                    <Plus size={15} /> Index Schema or Text
                  </button>
                </div>
              </div>
              <textarea
                className="m3-textarea"
                rows={3}
                value={pastedContent}
                onChange={(e) => setPastedContent(e.target.value)}
                placeholder="Paste raw text, Markdown, JSON config, or SQL DDL schema"
              />
            </form>
          </div>
        </ExpandablePanel>

        <ExpandablePanel open={openPanel === "memory"}>
          <form
            className="m3-section-block"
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
                  placeholder="Allergy notice or dialect preference"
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
              placeholder="Persistent note or user fact to ground future translations"
            />
            <div style={{ display: "flex", justifyContent: "flex-end" }}>
              <button type="submit" className="m3-btn filled">
                <Plus size={15} /> Save Persistent Memory
              </button>
            </div>
          </form>
        </ExpandablePanel>

        <ExpandablePanel open={openPanel === "glossary" && isSuperadmin}>
          <form
            className="m3-section-block"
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
                <label>Sinhala Term (sin_Sinh)</label>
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
                <label>Tamil Standard (tam_Taml)</label>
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
        </ExpandablePanel>

        <ExpandablePanel open={openPanel === "backup"}>
          <BackupRestorePanel
            uiLang={uiLang}
            userRole={userRole}
            docCount={knowledgeDocs.length}
            memoryCount={memories.length}
            sessionCount={sessionCount}
            onExportBackup={onExportBackup}
            onImportBackup={onImportBackup}
          />
        </ExpandablePanel>

        <ClearableInput
          value={search}
          onChange={setSearch}
          placeholder={
            filter === "glossaries"
              ? "Search Sinhala, Tamil, dialect variants, or English terms"
              : "Search indexed files, schemas, or saved user memories"
          }
          ariaLabel="Search entries"
        />

        <PullToRefreshContainer onRefresh={onRefresh}>
          {filter === "glossaries" ? (
            <div style={{ overflowX: "auto" }}>
              <table className="m3-table">
                <thead>
                  <tr>
                    <th>Domain and Dialect</th>
                    <th>Sinhala (sin_Sinh)</th>
                    <th>Tamil (tam_Taml)</th>
                    <th>Dialect Variant</th>
                    <th>English and Context</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredGlossaries.map((g) => (
                    <tr key={g.id}>
                      <td className="mono">
                        <div>{g.domain}</div>
                        <div className="section-caption">{g.dialect}</div>
                      </td>
                      <td>{g.sinhala_term}</td>
                      <td>{g.tamil_standard}</td>
                      <td>{g.tamil_dialect || "None"}</td>
                      <td>
                        <div>{g.english_alias}</div>
                        <div className="section-caption">{g.context_note}</div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : filter === "memories" ? (
            /* Animation 04: Drag-to-Reorder Memories (Lifts to 105%, siblings slide smoothly) */
            <div className="reorder-list">
              {filteredMemories.length > 0 && (
                <div className="section-caption">
                  {copy.memory.dragHint}
                </div>
              )}
              {filteredMemories.map((m) => {
                const isDragging = draggedMemId === m.memory_id;
                const isOver = dragOverMemId === m.memory_id && !isDragging;
                return (
                  <div
                    key={m.memory_id}
                    draggable={!search.trim()}
                    onDragStart={() => setDraggedMemId(m.memory_id)}
                    onDragOver={(e) => {
                      e.preventDefault();
                      setDragOverMemId(m.memory_id);
                    }}
                    onDragLeave={() => {
                      if (dragOverMemId === m.memory_id) setDragOverMemId(null);
                    }}
                    onDrop={() => void handleDropMemory(m.memory_id)}
                    onDragEnd={() => {
                      setDraggedMemId(null);
                      setDragOverMemId(null);
                    }}
                    className={`reorder-item ${isDragging ? "dragging" : ""} ${
                      isOver ? "drag-over" : ""
                    }`}
                  >
                    <div style={{ display: "flex", alignItems: "center", gap: 10, minWidth: 0 }}>
                      <span className="drag-handle" title="Drag to reorder">
                        <GripVertical size={16} />
                      </span>
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontWeight: 700 }} className="quoted-entry">
                          &ldquo;{m.title}&rdquo;
                        </div>
                        <div className="section-caption quoted-entry">{m.content}</div>
                        <div className="chips-row" style={{ marginTop: 4 }}>
                          {m.tags.map((tag) => (
                            <span key={tag} className="m3-badge">
                              #{tag}
                            </span>
                          ))}
                          <span className="mono section-caption">{m.uri}</span>
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      className="m3-btn danger m3-icon-btn"
                      onClick={() => void onDeleteMemory(m.memory_id)}
                      aria-label={`Delete ${m.title}`}
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                );
              })}
              {filteredMemories.length === 0 && (
                <div className="section-caption" style={{ padding: 12 }}>
                  {copy.memory.noMemoriesMatch}
                </div>
              )}
            </div>
          ) : (
            <div style={{ overflowX: "auto" }}>
              <table className="m3-table">
                <thead>
                  <tr>
                    <th>Source or Memory Entry</th>
                    <th>Format</th>
                    <th>Chunks or Tags</th>
                    <th>OpenViking URI</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {filteredDocs.map((d) => (
                    <tr key={`doc-${d.source_id}`}>
                      <td>
                        <div style={{ fontWeight: 600 }}>{d.source_name}</div>
                        <div className="section-caption">{d.preview}</div>
                      </td>
                      <td>
                        <span className="m3-badge">{d.source_type.toUpperCase()}</span>
                      </td>
                      <td className="mono">{d.chunk_count} chunks</td>
                      <td className="mono" style={{ fontSize: "0.8rem", color: "var(--md-primary)" }}>
                        viking://resources/knowledge/{d.source_id}
                      </td>
                      <td style={{ textAlign: "right" }}>
                        {isSuperadmin && (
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
                        )}
                      </td>
                    </tr>
                  ))}

                  {filteredMemories.map((m) => (
                    <tr key={`mem-${m.memory_id}`}>
                      <td>
                        <div style={{ fontWeight: 600 }} className="quoted-entry">
                          User Memory: &ldquo;{m.title}&rdquo;
                        </div>
                        <div className="section-caption quoted-entry">{m.content}</div>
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
                            : "None"}
                        </div>
                      </td>
                      <td className="mono" style={{ fontSize: "0.8rem", color: "var(--md-primary)" }}>
                        {m.uri}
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
                        {copy.memory.noEntriesYet}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          )}
        </PullToRefreshContainer>
      </section>
    </div>
  );
}
