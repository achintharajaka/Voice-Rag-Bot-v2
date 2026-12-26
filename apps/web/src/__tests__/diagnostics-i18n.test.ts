import { describe, expect, it } from "vitest";
import {
  formatCatalogBytes,
  MODEL_CATALOG,
  OLLAMA_RECOMMENDED_MODELS,
  OPTIONAL_DOCKER_SERVICES,
  type SubsystemHealth,
} from "@voice-rag/shared";
import { computeServiceDiagnostics } from "../lib/diagnostics.js";
import { GUIDE_TOPICS } from "../lib/guide-content.js";
import { I18N } from "../lib/i18n.js";
import {
  DEFAULT_HOME_SECTION_ORDER,
  DEFAULT_MODELS_SECTION_ORDER,
  moveSectionByDelta,
  normalizeSectionOrder,
  reorderSectionByDrop,
} from "../lib/layout-order.js";
import { formatByteSize } from "../lib/ui-types.js";

function makeHealthySystem(): SubsystemHealth {
  return {
    vad: true,
    whisperSi: "ready",
    whisperTa: "ready",
    whisperEn: "ready",
    nllb: true,
    ttsSi: true,
    ttsTa: true,
    ttsEn: true,
    ttsVoices: {
      sin_Sinh: { female: true, male: true },
      tam_Taml: { female: true, male: true },
      eng_Latn: { female: true, male: true },
    },
    mcp: true,
    llm: "gemini",
    llmOk: true,
    llmProviderConfigured: "gemini",
    llmDetail: "Verified Gemini gemini-3.5-flash-lite",
    asrDetail: "All 3 Whisper servers online",
    memoryEngine: "openviking",
    memoryEngineMode: "embedded",
    memoryExternalOk: true,
    memoryDetail: "Embedded MIT engine active",
    voiceTransport: "browser_ws",
    voiceTransportOk: true,
    voiceTransportDetail: "Browser Studio WS ready",
    sipBridgeOk: false,
    pbxRegistered: false,
    llmModel: "gemini-3.5-flash-lite",
  };
}

describe("Web i18n, Guide Encyclopedia & Service Diagnostics", () => {
  it("provides full English, Sinhala, and Tamil copy and plain-language setup guides", () => {
    const enKeys = Object.keys(I18N.en).sort();
    expect(Object.keys(I18N.si).sort()).toEqual(enKeys);
    expect(Object.keys(I18N.ta).sort()).toEqual(enKeys);

    expect(I18N.si.nav.studio.length).toBeGreaterThan(0);
    expect(I18N.ta.nav.studio.length).toBeGreaterThan(0);

    const expectedTopics = [
      "gemini",
      "ollama",
      "whisper",
      "vad",
      "nllb",
      "tts",
      "openviking",
      "hindsight",
      "supermemory",
      "livekit_sip",
      "asterisk",
      "freeswitch",
      "opensips",
      "security",
    ];
    for (const id of expectedTopics) {
      const topic = GUIDE_TOPICS.find((t) => t.id === id);
      expect(topic, `Missing guide topic ${id}`).toBeDefined();
      for (const lang of ["en", "si", "ta"] as const) {
        expect(topic!.content[lang].title.length).toBeGreaterThan(3);
        expect(topic!.content[lang].whatIsIt.length).toBeGreaterThan(10);
        expect(topic!.content[lang].setupSteps.length).toBeGreaterThanOrEqual(1);
      }
    }
  });

  it("shows Ready ONLY when every related tool is verified working", () => {
    const full = computeServiceDiagnostics(makeHealthySystem(), "en");
    expect(full.overallStatus).toBe("ok");
    expect(full.readyCount).toBe(full.totalCount);
    expect(full.errorCount).toBe(0);
    expect(full.warnCount).toBe(0);

    // Missing or rejected Gemini API key blocks overall Ready and links to Gemini Info guide
    const badGemini = computeServiceDiagnostics(
      {
        ...makeHealthySystem(),
        llm: "fallback_nllb",
        llmOk: false,
        llmProviderConfigured: "gemini",
        llmDetail: "Gemini API key rejected (HTTP 401).",
      },
      "si"
    );
    expect(badGemini.overallStatus).toBe("error");
    const llmDiag = badGemini.items.find((i) => i.id === "llm");
    expect(llmDiag?.status).toBe("error");
    expect(llmDiag?.setupTopic).toBe("gemini");
    expect(llmDiag?.actionTab).toBe("models");

    // Partial Whisper (English offline) emits warning linking to Whisper setup guide
    const missingEn = computeServiceDiagnostics(
      { ...makeHealthySystem(), whisperEn: "offline" },
      "ta"
    );
    expect(missingEn.overallStatus).toBe("warn");
    const whisperDiag = missingEn.items.find((i) => i.id === "whisper");
    expect(whisperDiag?.status).toBe("warn");
    expect(whisperDiag?.setupTopic).toBe("whisper");

    // OpenSIPS / Asterisk / FreeSWITCH offline maps directly to respective Info guides
    const openSipsDown = computeServiceDiagnostics(
      {
        ...makeHealthySystem(),
        voiceTransport: "opensips",
        voiceTransportOk: false,
        sipBridgeOk: false,
      },
      "en"
    );
    const telDiag = openSipsDown.items.find((i) => i.id === "telephony");
    expect(telDiag?.status).toBe("error");
    expect(telDiag?.setupTopic).toBe("opensips");

    const asteriskPartial = computeServiceDiagnostics(
      {
        ...makeHealthySystem(),
        voiceTransport: "asterisk",
        voiceTransportOk: true,
        sipBridgeOk: false,
      },
      "en"
    );
    expect(asteriskPartial.items.find((i) => i.id === "telephony")?.status).toBe("warn");
    expect(asteriskPartial.items.find((i) => i.id === "telephony")?.setupTopic).toBe("asterisk");
  });

  it("reorders Home and Models sections cleanly and normalizes persisted order", () => {
    const movedUp = moveSectionByDelta(DEFAULT_HOME_SECTION_ORDER, "transcript", -1);
    expect(movedUp).toEqual(["diagnostics", "controls", "transcript", "visualizer"]);

    const dragged = reorderSectionByDrop(DEFAULT_HOME_SECTION_ORDER, "diagnostics", "transcript");
    expect(dragged).toEqual(["controls", "visualizer", "transcript", "diagnostics"]);

    const sanitized = normalizeSectionOrder(
      ["voices", "unknown_card", "voices", "transport"],
      DEFAULT_MODELS_SECTION_ORDER
    );
    expect(sanitized).toEqual(["voices", "transport", "ai", "memory"]);
  });

  it("formats upload sizes cleanly across B, KB, and MB thresholds", () => {
    expect(formatByteSize(0)).toBe("0 KB");
    expect(formatByteSize(512)).toBe("512 B");
    expect(formatByteSize(2048)).toBe("2.0 KB");
    expect(formatByteSize(5 * 1024 * 1024)).toBe("5.00 MB");
  });

  it("includes matching Backup & Restore localization keys in English, Sinhala, and Tamil", () => {
    const enBackupKeys = Object.keys(I18N.en.backup).sort();
    expect(Object.keys(I18N.si.backup).sort()).toEqual(enBackupKeys);
    expect(Object.keys(I18N.ta.backup).sort()).toEqual(enBackupKeys);

    const enSettingsKeys = Object.keys(I18N.en.settings).sort();
    expect(Object.keys(I18N.si.settings).sort()).toEqual(enSettingsKeys);
    expect(Object.keys(I18N.ta.settings).sort()).toEqual(enSettingsKeys);

    const enWizardKeys = Object.keys(I18N.en.wizard).sort();
    expect(Object.keys(I18N.si.wizard).sort()).toEqual(enWizardKeys);
    expect(Object.keys(I18N.ta.wizard).sort()).toEqual(enWizardKeys);
  });

  it("provides complete non-technical model, Ollama, and optional Docker catalog metadata", () => {
    expect(MODEL_CATALOG.length).toBeGreaterThanOrEqual(10);
    for (const item of MODEL_CATALOG) {
      expect(item.name.length).toBeGreaterThan(3);
      expect(item.friendlyPurpose.length).toBeGreaterThan(10);
      expect(item.whenNeeded.length).toBeGreaterThan(5);
      expect(item.estimatedBytes).toBeGreaterThan(0);
    }
    expect(OLLAMA_RECOMMENDED_MODELS.length).toBeGreaterThanOrEqual(3);
    expect(OPTIONAL_DOCKER_SERVICES.map((d) => d.id)).toEqual([
      "redis",
      "livekit-server",
      "livekit-sip",
      "opensips",
    ]);
    expect(formatCatalogBytes(1024 * 1024)).toBe("1.0 MB");
  });
});
