import { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  BookOpenCheck,
  CheckCircle2,
  Cpu,
  Database,
  PhoneCall,
  ShieldCheck,
  Terminal,
  XCircle,
} from "lucide-react";
import type { SubsystemHealth, UiLanguage } from "@voice-rag/shared";
import { ClearableInput } from "./MotionPrimitives.js";
import { computeServiceDiagnostics } from "../lib/diagnostics";
import { GUIDE_TOPICS, getGuideTopicById, type GuideCategory } from "../lib/guide-content";
import { getCopy } from "../lib/i18n";
import type { AppTab, InfoTopicId } from "../lib/ui-types";

interface AboutInfoViewProps {
  uiLang: UiLanguage;
  health: SubsystemHealth | null;
  focusedTopic: InfoTopicId | null;
  onClearFocus: () => void;
  onNavigateTab: (tab: AppTab) => void;
}

type CategoryFilter = "all" | GuideCategory;

export function AboutInfoView({
  uiLang,
  health,
  focusedTopic,
  onClearFocus,
  onNavigateTab,
}: AboutInfoViewProps) {
  const copy = getCopy(uiLang);
  const [category, setCategory] = useState<CategoryFilter>("all");
  const [search, setSearch] = useState("");
  const cardRefs = useRef<Partial<Record<InfoTopicId, HTMLElement | null>>>({});

  const diagnostics = useMemo(() => computeServiceDiagnostics(health, uiLang), [health, uiLang]);

  useEffect(() => {
    if (!focusedTopic) return;
    setCategory("all");
    setSearch("");
    const timer = window.setTimeout(() => {
      const el = cardRefs.current[focusedTopic];
      if (el && typeof el.scrollIntoView === "function") {
        el.scrollIntoView({ behavior: "smooth", block: "center" });
      }
    }, 90);
    return () => window.clearTimeout(timer);
  }, [focusedTopic]);

  const filteredTopics = useMemo(() => {
    const q = search.trim().toLowerCase();
    return GUIDE_TOPICS.filter((topic) => {
      if (category !== "all" && topic.category !== category) return false;
      if (!q) return true;
      const text = topic.content[uiLang];
      return (
        topic.keywords.includes(q) ||
        text.title.toLowerCase().includes(q) ||
        text.tagline.toLowerCase().includes(q) ||
        text.whatIsIt.toLowerCase().includes(q) ||
        text.whyUsed.toLowerCase().includes(q) ||
        text.setupSteps.some((step) => step.toLowerCase().includes(q))
      );
    });
  }, [category, search, uiLang]);

  const getTopicLiveBadge = (topicId: InfoTopicId) => {
    const matched = diagnostics.items.find((item) => item.setupTopic === topicId);
    if (!matched) return null;
    return matched;
  };

  const renderCategoryIcon = (cat: GuideCategory) => {
    switch (cat) {
      case "ai_speech":
        return <Cpu size={16} color="var(--md-primary)" />;
      case "memory":
        return <Database size={16} color="var(--md-primary)" />;
      case "telephony":
        return <PhoneCall size={16} color="var(--md-primary)" />;
      case "security":
        return <ShieldCheck size={16} color="var(--md-primary)" />;
    }
  };

  const focusedEntry = focusedTopic ? getGuideTopicById(focusedTopic) : null;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
      {/* Page Intro & Plain-English/Sinhala/Tamil Overview */}
      <section className="m3-card">
        <div className="card-header-row">
          <div>
            <h2 className="section-heading" style={{ fontSize: "1.14rem" }}>
              <BookOpenCheck
                size={18}
                style={{ verticalAlign: "middle", marginRight: 8, color: "var(--md-primary)" }}
              />
              {copy.info.pageTitle}
            </h2>
            <p className="section-caption" style={{ marginTop: 4 }}>
              {copy.info.pageSubtitle}
            </p>
          </div>
          <button
            type="button"
            className="m3-btn tonal"
            onClick={() => onNavigateTab("studio")}
          >
            <ArrowLeft size={15} /> {copy.info.backToHomeBtn}
          </button>
        </div>

        <div className="m3-section-block" style={{ gap: 10 }}>
          <strong style={{ fontSize: "0.94rem" }}>{copy.info.howItWorksTitle}</strong>
          <div className="guide-flow-grid">
            {copy.info.howItWorksSteps.map((step, idx) => (
              <div key={idx} className="guide-flow-step">
                {step}
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Deep-linked focus alert when user clicks "How to Setup" on Home */}
      {focusedTopic && focusedEntry && (
        <section
          className="m3-card"
          style={{
            borderColor: "var(--md-primary)",
            background: "color-mix(in srgb, var(--md-primary-container) 36%, var(--md-surface))",
            padding: "14px 18px",
          }}
        >
          <div className="card-header-row">
            <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
              <span className="m3-badge active-pill">{copy.diagnostics.setupGuideBtn}</span>
              <span style={{ fontWeight: 600, fontSize: "0.92rem" }}>
                {copy.info.focusedBanner}{" "}
                <strong>{focusedEntry.content[uiLang].title}</strong>
              </span>
            </div>
            <button type="button" className="m3-btn" onClick={onClearFocus}>
              {copy.info.clearFocusBtn}
            </button>
          </div>
        </section>
      )}

      {/* Search & Category Filter */}
      <section className="m3-card" style={{ gap: 14 }}>
        <div className="card-header-row">
          <div className="chips-row">
            {(
              [
                { id: "all", label: copy.info.categories.all },
                { id: "ai_speech", label: copy.info.categories.ai_speech },
                { id: "memory", label: copy.info.categories.memory },
                { id: "telephony", label: copy.info.categories.telephony },
                { id: "security", label: copy.info.categories.security },
              ] as { id: CategoryFilter; label: string }[]
            ).map((cat) => (
              <button
                key={cat.id}
                type="button"
                className={`m3-btn ${category === cat.id ? "filled" : ""}`}
                style={{ minHeight: 34, fontSize: "0.82rem" }}
                onClick={() => setCategory(cat.id)}
              >
                {cat.label}
              </button>
            ))}
          </div>

          <div style={{ flex: "1 1 260px", maxWidth: 420 }}>
            <ClearableInput
              value={search}
              onChange={setSearch}
              placeholder={copy.info.searchPlaceholder}
              ariaLabel={copy.info.searchPlaceholder}
            />
          </div>
        </div>

        {/* Tool & Setup Encyclopedia Cards */}
        <div className="guide-cards-grid">
          {filteredTopics.map((topic) => {
            const loc = topic.content[uiLang];
            const isFocused = focusedTopic === topic.id;
            const liveBadge = getTopicLiveBadge(topic.id);

            return (
              <article
                key={topic.id}
                ref={(el) => {
                  cardRefs.current[topic.id] = el;
                }}
                id={`guide-topic-${topic.id}`}
                className={`guide-card ${isFocused ? "focused" : ""}`}
              >
                <div className="card-header-row" style={{ alignItems: "flex-start" }}>
                  <div style={{ display: "flex", alignItems: "flex-start", gap: 10 }}>
                    <div
                      style={{
                        width: 34,
                        height: 34,
                        borderRadius: 10,
                        background: "var(--md-surface-container)",
                        display: "grid",
                        placeItems: "center",
                        flexShrink: 0,
                      }}
                    >
                      {renderCategoryIcon(topic.category)}
                    </div>
                    <div>
                      <h3 style={{ margin: 0, fontSize: "1rem", fontWeight: 700 }}>
                        {loc.title}
                      </h3>
                      <div className="section-caption" style={{ marginTop: 2 }}>
                        {loc.tagline}
                      </div>
                    </div>
                  </div>

                  {liveBadge && (
                    <span
                      className={`m3-badge ${
                        liveBadge.status === "ok"
                          ? "ok"
                          : liveBadge.status === "warn"
                            ? "warn"
                            : liveBadge.status === "error"
                              ? "err"
                              : ""
                      }`}
                    >
                      {liveBadge.status === "ok" ? (
                        <CheckCircle2 size={13} />
                      ) : liveBadge.status === "error" ? (
                        <XCircle size={13} />
                      ) : (
                        <AlertTriangle size={13} />
                      )}
                      {liveBadge.statusBadge}
                    </span>
                  )}
                </div>

                {liveBadge && liveBadge.status !== "ok" && (
                  <div
                    style={{
                      fontSize: "0.82rem",
                      padding: "8px 11px",
                      borderRadius: 10,
                      background:
                        liveBadge.status === "error"
                          ? "var(--md-danger-container)"
                          : "color-mix(in srgb, #f59e0b 14%, var(--md-surface-low))",
                      color:
                        liveBadge.status === "error"
                          ? "var(--md-on-danger-container)"
                          : "var(--md-on-surface)",
                    }}
                  >
                    <strong>{copy.info.liveStatusLabel}:</strong> {liveBadge.detail}
                  </div>
                )}

                <div className="guide-explain-block">
                  <div>
                    <div className="guide-sublabel">{copy.info.whatIsItTitle}</div>
                    <p className="guide-paragraph">{loc.whatIsIt}</p>
                  </div>
                  <div>
                    <div className="guide-sublabel">{copy.info.whyUsedTitle}</div>
                    <p className="guide-paragraph">{loc.whyUsed}</p>
                  </div>
                </div>

                <div className="guide-setup-box">
                  <div className="guide-sublabel">{copy.info.howToSetupTitle}</div>
                  <ol className="guide-steps">
                    {loc.setupSteps.map((step, idx) => (
                      <li key={idx}>{step}</li>
                    ))}
                  </ol>
                </div>

                {topic.codeSnippet && (
                  <pre className="guide-code mono">
                    <Terminal
                      size={12}
                      style={{ verticalAlign: "middle", marginRight: 6, opacity: 0.75 }}
                    />
                    {topic.codeSnippet}
                  </pre>
                )}

                {topic.relatedTab && topic.relatedTab !== "studio" && (
                  <div style={{ display: "flex", justifyContent: "flex-end", marginTop: "auto" }}>
                    <button
                      type="button"
                      className="m3-btn tonal"
                      onClick={() => onNavigateTab(topic.relatedTab!)}
                    >
                      {topic.relatedTab === "models"
                        ? copy.info.openInModelsBtn
                        : copy.info.openInMemoryBtn}
                      <ArrowRight size={14} />
                    </button>
                  </div>
                )}
              </article>
            );
          })}
        </div>

        {filteredTopics.length === 0 && (
          <div className="m3-section-block" style={{ padding: 20, textAlign: "center" }}>
            {copy.info.noResults}
          </div>
        )}
      </section>
    </div>
  );
}
