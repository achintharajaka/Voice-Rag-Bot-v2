import crypto from "node:crypto";
import type { WebSocket } from "ws";
import {
  ClientControlMessageSchema,
  detectScript,
  encodeTtsAudioFrame,
  resolveTurnTargetLanguage,
  sanitizeVoiceOnlyText,
  type AiRuntimeConfig,
  type ChannelMode,
  type DialectHint,
  type DomainMode,
  type InteractionMode,
  type LangCode,
  type LatencyMetrics,
  type ReplyLanguageMode,
  type ServerControlEvent,
  type UserRole,
  type VoiceGender,
  type VoiceTransportHealth,
} from "@voice-rag/shared";
import type { OrchestratorConfig } from "../config.js";
import type { AsrEngine } from "../asr/asr-engine.js";
import type { OpenVikingMcpClient } from "../mcp/mcp-client.js";
import type { NllbTranslator } from "../nmt/nllb-translator.js";
import type { LlmRefinementEngine, RefinementStats } from "../llm/refinement-stream.js";
import { createClauseChunkerTransform } from "../streaming/clause-chunker.js";
import type { DualTtsEngine } from "../tts/tts-engine.js";
import type { LocalPersistenceStore } from "../storage/local-store.js";
import type { TelephonySessionSink } from "../transport/types.js";
import { VoiceActivityDetector } from "../vad/silero-vad.js";

export interface OrchestratorDeps {
  config: OrchestratorConfig;
  asr: AsrEngine;
  mcp: OpenVikingMcpClient;
  nmt: NllbTranslator;
  llm: LlmRefinementEngine;
  tts: DualTtsEngine;
  localStore?: LocalPersistenceStore;
  userId?: string;
  userRole?: UserRole;
  voiceOnlyTelephony?: boolean;
  getTransportHealth?: () => Promise<VoiceTransportHealth>;
}

function isTelephonySink(target: WebSocket | TelephonySessionSink): target is TelephonySessionSink {
  return "isTelephony" in target && target.isTelephony === true;
}

export class VoiceSessionOrchestrator {
  private sessionId: string = crypto.randomUUID();
  private interactionMode: InteractionMode = "translate";
  private replyLangMode: ReplyLanguageMode = "auto";
  private speakerRole: LangCode = "sin_Sinh";
  private targetLang: LangCode = "tam_Taml";
  private channelMode: ChannelMode = "dual";
  private domain: DomainMode = "medical";
  private dialect: DialectHint = "standard";
  private voiceGender: VoiceGender = "female";
  private ttsEnabled = true;
  private autoLearnEnabled = true;
  private aiConfigOverride: AiRuntimeConfig | undefined;

  private readonly ws: WebSocket | null;
  private readonly telephonySink: TelephonySessionSink | null;
  private readonly isTelephony: boolean;
  private readonly vad: VoiceActivityDetector;
  private activeTurnAbort: AbortController | null = null;
  private activeTurnId: string | null = null;
  private ttsPlaybackActive = false;
  private audioSeq = 0;
  private lastVadEmitMs = 0;
  private turnEpoch = 0;
  private turnQueue: Promise<void> = Promise.resolve();
  private readonly learnedSignatures = new Set<string>();
  private activeMemoryMode: "embedded" | "external_local" = "embedded";

  constructor(
    wsOrSink: WebSocket | TelephonySessionSink,
    private readonly deps: OrchestratorDeps
  ) {
    if (isTelephonySink(wsOrSink)) {
      this.ws = null;
      this.telephonySink = wsOrSink;
      this.isTelephony = true;
      this.sessionId = wsOrSink.sessionId;
      this.interactionMode = "conversation";
      this.channelMode = "auto";
      this.replyLangMode = "auto";
      this.ttsEnabled = true;
    } else {
      this.ws = wsOrSink;
      this.telephonySink = null;
      this.isTelephony = Boolean(deps.voiceOnlyTelephony);
    }

    this.vad = new VoiceActivityDetector(
      deps.config.vadModelPath,
      deps.config.vadThreshold,
      deps.config.vadTrailSilenceMs
    );

    this.vad.on("speech_start", ({ rms, timestamp }) => {
      if (this.ttsPlaybackActive || this.activeTurnAbort) {
        this.interruptActiveTurn("barge_in");
      }
      this.sendJson({
        type: "vad_state",
        state: "speaking",
        speakerRole: this.speakerRole,
        rms,
        timestamp,
      });
    });

    this.vad.on("vad_frame", ({ speaking, rms }) => {
      const now = Date.now();
      if (now - this.lastVadEmitMs >= 120) {
        this.lastVadEmitMs = now;
        this.sendJson({
          type: "vad_state",
          state: speaking ? "speaking" : "idle",
          speakerRole: this.speakerRole,
          rms,
          timestamp: now,
        });
      }
    });

    this.vad.on("speech_end", ({ samples, timestamp }) => {
      this.sendJson({
        type: "vad_state",
        state: "silence",
        speakerRole: this.speakerRole,
        timestamp,
      });
      this.enqueueTurn(() => this.handleSpeechUtterance(samples));
    });
  }

  async sendSystemStatus(): Promise<void> {
    const [asrStatus, llmDetailed, memStatus, transportHealth] = await Promise.all([
      this.deps.asr.refreshHealth(),
      typeof this.deps.llm.getDetailedHealth === "function"
        ? this.deps.llm.getDetailedHealth()
        : this.deps.llm.refreshHealth().then((mode) => ({
            mode,
            configuredProvider: mode === "fallback_nllb" ? ("ollama" as const) : mode,
            ok: mode !== "fallback_nllb",
            detail: mode,
          })),
      typeof this.deps.mcp.getMemoryEngineStatus === "function"
        ? this.deps.mcp.getMemoryEngineStatus().catch(() => null)
        : Promise.resolve(null),
      this.deps.getTransportHealth
        ? this.deps.getTransportHealth().catch(() => null)
        : Promise.resolve(null),
    ]);
    const vadReady = this.vad.reloadIfReady();
    const ttsStatus = this.deps.tts.getStatus();
    const publicAi = this.deps.llm.getPublicSettings();
    if (memStatus?.mode) {
      this.activeMemoryMode = memStatus.mode;
    }
    const asrIssues: string[] = [];
    if (asrStatus.whisperSi !== "ready") asrIssues.push(`SI:${asrStatus.whisperSi}`);
    if (asrStatus.whisperTa !== "ready") asrIssues.push(`TA:${asrStatus.whisperTa}`);
    if (asrStatus.whisperEn !== "ready") asrIssues.push(`EN:${asrStatus.whisperEn}`);

    this.sendJson({
      type: "system_status",
      services: {
        vad: vadReady,
        mcp: this.deps.mcp.isConnected,
        nllb: this.deps.nmt.isReady,
        whisperSi: asrStatus.whisperSi,
        whisperTa: asrStatus.whisperTa,
        whisperEn: asrStatus.whisperEn,
        asrDetail: asrIssues.length > 0 ? asrIssues.join(", ") : undefined,
        llm: llmDetailed.mode,
        llmOk: llmDetailed.ok,
        llmProviderConfigured: this.aiConfigOverride?.provider ?? llmDetailed.configuredProvider,
        llmDetail: llmDetailed.detail,
        llmModel: this.aiConfigOverride?.model ?? publicAi.active.model,
        ttsSi: ttsStatus.ttsSi,
        ttsTa: ttsStatus.ttsTa,
        ttsEn: ttsStatus.ttsEn,
        ttsVoices: ttsStatus.ttsVoices,
        memoryEngine: memStatus?.engine ?? "openviking",
        memoryEngineMode: memStatus?.mode ?? "embedded",
        memoryExternalOk: memStatus?.externalConnected ?? true,
        embeddingsMode: memStatus?.embeddingsMode ?? "hashed_fallback",
        memoryDetail:
          memStatus && memStatus.mode === "external_local" && !memStatus.externalConnected
            ? memStatus.hasApiKey === false && memStatus.engine === "supermemory"
              ? "Supermemory API key not configured (MIT fallback active)"
              : "External memory endpoint unreachable (MIT fallback active)"
            : undefined,
        voiceTransport: transportHealth?.transport,
        voiceTransportOk: transportHealth?.connected,
        voiceTransportDetail:
          transportHealth?.sipBridge.detail || transportHealth?.livekit.detail,
        sipBridgeOk: transportHealth?.sipBridge.ok,
        pbxRegistered: transportHealth?.pbxRegistered.ok,
      },
      timestamp: Date.now(),
    });
  }

  handleWsMessage(data: Buffer | ArrayBuffer | string, isBinary: boolean): void {
    if (isBinary) {
      const buf = Buffer.isBuffer(data)
        ? data
        : typeof data === "string"
          ? Buffer.from(data)
          : Buffer.from(data);
      this.vad.pushInt16Frame(buf);
      return;
    }

    const rawText = typeof data === "string" ? data : data.toString("utf8");
    let parsedJson: unknown;
    try {
      parsedJson = JSON.parse(rawText);
    } catch {
      this.sendError("INVALID_JSON", "Control frame is not valid JSON", true);
      return;
    }

    const result = ClientControlMessageSchema.safeParse(parsedJson);
    if (!result.success) {
      this.sendError(
        "INVALID_CONTROL_SCHEMA",
        result.error.issues.map((i) => i.message).join("; "),
        true
      );
      return;
    }

    const msg = result.data;
    switch (msg.type) {
      case "session_config":
        if (this.deps.localStore && this.deps.userId) {
          try {
            this.deps.localStore.assertSessionOwnership(
              this.deps.userId,
              this.deps.userRole ?? "user",
              msg.sessionId
            );
          } catch {
            this.sendError("FORBIDDEN", "Session ID belongs to another user.", true);
            return;
          }
        }
        this.sessionId = msg.sessionId;
        this.interactionMode = msg.interactionMode ?? "translate";
        this.replyLangMode = msg.replyLangMode ?? "auto";
        this.speakerRole = msg.speakerRole;
        this.targetLang = resolveTurnTargetLanguage({
          srcLang: msg.speakerRole,
          configuredTargetLang: msg.targetLang,
          interactionMode: this.interactionMode,
          replyLangMode: this.replyLangMode,
        });
        this.channelMode = msg.channelMode;
        this.domain = msg.domain;
        this.dialect = msg.dialect;
        this.voiceGender = msg.voiceGender ?? "female";
        this.ttsEnabled = msg.ttsEnabled;
        this.autoLearnEnabled = msg.autoLearnEnabled ?? true;
        if (msg.aiConfig) {
          const canEditGlobal = !this.deps.userRole || this.deps.userRole === "superadmin";
          if (canEditGlobal) {
            this.aiConfigOverride = msg.aiConfig;
            this.deps.llm.updateDefaultConfig(msg.aiConfig);
          }
        }
        void this.sendSystemStatus();
        break;

      case "barge_in":
        this.interruptActiveTurn("barge_in");
        break;

      case "flush_audio":
        this.vad.flush();
        break;

      case "text_turn": {
        const turnMode = msg.interactionMode ?? this.interactionMode;
        const turnReplyMode = msg.replyLangMode ?? this.replyLangMode;
        const inferredRole =
          msg.speakerRole ??
          (this.channelMode === "auto"
            ? detectScript(msg.text) ?? this.speakerRole
            : this.speakerRole);
        const resolvedTgt = resolveTurnTargetLanguage({
          srcLang: inferredRole,
          configuredTargetLang: msg.targetLang ?? this.targetLang,
          interactionMode: turnMode,
          replyLangMode: turnReplyMode,
        });

        this.interruptActiveTurn("reset");
        const myEpoch = ++this.turnEpoch;
        this.enqueueTurn(() =>
          this.runTurnPipeline({
            turnId: crypto.randomUUID(),
            epoch: myEpoch,
            interactionMode: turnMode,
            text: msg.text.trim(),
            srcLang: inferredRole,
            tgtLang: resolvedTgt,
            confidence: 1.0,
            vadEndpointMs: 0,
            asrMs: 0,
          })
        );
        break;
      }

      case "clear_session":
        this.interruptActiveTurn("reset");
        if (this.deps.userId) {
          this.deps.localStore?.deleteConversationSession(
            this.deps.userId,
            this.sessionId
          );
        }
        void this.deps.mcp.purgeSession(this.sessionId).then((removedTurns) => {
          this.sendJson({
            type: "session_cleared",
            sessionId: this.sessionId,
            removedTurns,
            timestamp: Date.now(),
          });
        });
        break;

      case "speak_text":
        this.interruptActiveTurn("reset");
        this.enqueueTurn(() =>
          this.handleSpeakText(
            msg.text.trim(),
            msg.lang,
            msg.voiceGender ?? this.voiceGender
          )
        );
        break;

      case "ping":
        this.sendJson({ type: "pong", timestamp: Date.now() });
        break;
    }
  }

  dispose(): void {
    this.interruptActiveTurn("reset");
    this.vad.reset();
  }

  pushTelephonyAudio(samples16k: Float32Array): void {
    if (samples16k.length === 0) return;
    this.vad.pushFloat32Samples(samples16k);
  }

  flushTelephonyAudio(): void {
    this.vad.flush();
  }

  private interruptActiveTurn(reason: "barge_in" | "reset"): void {
    this.turnEpoch++;
    const interruptedTurnId = this.activeTurnId ?? undefined;
    if (this.activeTurnAbort) {
      this.activeTurnAbort.abort();
      this.activeTurnAbort = null;
    }
    this.activeTurnId = null;
    this.ttsPlaybackActive = false;
    if (this.telephonySink) {
      void this.telephonySink.onInterrupt(reason);
    }
    this.sendJson({
      type: "interrupt_playback",
      reason,
      turnId: interruptedTurnId,
      timestamp: Date.now(),
    });
  }

  private enqueueTurn(task: () => Promise<void>): void {
    this.turnQueue = this.turnQueue.then(task).catch((err) => {
      console.error("[Orchestrator] Turn error:", err);
      this.sendError(
        "TURN_PIPELINE_ERROR",
        err instanceof Error ? err.message : String(err),
        true
      );
    });
  }

  private async handleSpeechUtterance(samples: Float32Array): Promise<void> {
    const turnId = crypto.randomUUID();
    const myEpoch = ++this.turnEpoch;
    const modeAtStart = this.interactionMode;
    const asrRes = await this.deps.asr.transcribeUtterance(
      samples,
      this.speakerRole,
      this.targetLang,
      this.channelMode,
      modeAtStart,
      this.replyLangMode
    );

    if (myEpoch !== this.turnEpoch) {
      // Interrupted while ASR was still transcribing
      return;
    }

    if (!asrRes) {
      this.sendError(
        "ASR_UNAVAILABLE_OR_EMPTY",
        "Could not transcribe speech (check whisper.cpp servers or audio clarity).",
        true
      );
      return;
    }

    await this.runTurnPipeline({
      turnId,
      epoch: myEpoch,
      interactionMode: modeAtStart,
      text: asrRes.text,
      srcLang: asrRes.srcLang,
      tgtLang: asrRes.tgtLang,
      confidence: asrRes.confidence,
      vadEndpointMs: this.deps.config.vadTrailSilenceMs,
      asrMs: asrRes.asrMs,
    });
  }

  private async runTurnPipeline(params: {
    turnId: string;
    epoch: number;
    interactionMode: InteractionMode;
    text: string;
    srcLang: LangCode;
    tgtLang: LangCode;
    confidence: number;
    vadEndpointMs: number;
    asrMs: number;
  }): Promise<void> {
    if (params.epoch !== this.turnEpoch) return;

    const turnStart = performance.now();
    const abortController = new AbortController();
    this.activeTurnAbort = abortController;
    this.activeTurnId = params.turnId;
    const { signal } = abortController;

    try {
      this.sendJson({
        type: "transcript_source",
        turnId: params.turnId,
        sessionId: this.sessionId,
        text: params.text,
        srcLang: params.srcLang,
        tgtLang: params.tgtLang,
        confidence: params.confidence,
        isPartial: false,
        interactionMode: params.interactionMode,
        timestamp: Date.now(),
      });

      const isConversation = params.interactionMode === "conversation";
      const currentMemMode =
        this.deps.localStore?.getMemoryEngineConfig()?.mode ?? this.activeMemoryMode;
      const effectiveMcpTimeoutMs =
        currentMemMode === "external_local"
          ? Math.max(this.deps.config.mcpTimeoutMs, 2800)
          : this.deps.config.mcpTimeoutMs;
      const mcpPromise = this.deps.mcp.retrieveContextWithWatchdog(
        {
          session_id: this.sessionId,
          source_text: params.text,
          src_lang: params.srcLang,
          tgt_lang: params.tgtLang,
          domain: this.domain,
          dialect_hint: this.dialect,
          top_k: 5,
          interaction_mode: params.interactionMode,
        },
        effectiveMcpTimeoutMs
      );

      const nmtPromise = isConversation
        ? Promise.resolve({ draftText: "", nllbMs: 0, usedFallbackPassThrough: false })
        : this.deps.nmt.translate(params.text, params.srcLang, params.tgtLang);

      const [mcpOutcome, nmtOutcome] = await Promise.all([mcpPromise, nmtPromise]);

      if (signal.aborted || params.epoch !== this.turnEpoch) return;

      const tokenGen = isConversation
        ? this.deps.llm.streamConversationalReply(
            {
              srcLang: params.srcLang,
              tgtLang: params.tgtLang,
              domain: this.domain,
              dialect: this.dialect,
              userText: params.text,
              context: mcpOutcome.context,
              signal,
              aiConfigOverride: this.aiConfigOverride,
              voiceOnlyTelephony: this.isTelephony,
              offlineTranslateFn: async (txt, sLang, tLang) => {
                const res = await this.deps.nmt.translate(txt, sLang, tLang);
                return res.draftText;
              },
            },
            mcpOutcome.timedOut
          )
        : this.deps.llm.streamRefinedTokens(
            {
              srcLang: params.srcLang,
              tgtLang: params.tgtLang,
              domain: this.domain,
              dialect: this.dialect,
              rawAsrText: params.text,
              nllbDraft: nmtOutcome.draftText,
              context: mcpOutcome.context,
              signal,
              aiConfigOverride: this.aiConfigOverride,
              voiceOnlyTelephony: this.isTelephony,
            },
            mcpOutcome.timedOut
          );

      const clauseTransform = createClauseChunkerTransform(
        this.deps.config.maxClauseChars
      );
      const writer = clauseTransform.writable.getWriter();
      const reader = clauseTransform.readable.getReader();

      let llmStats: RefinementStats = {
        firstTokenMs: 0,
        totalMs: 0,
        fallbackMode: "none",
        providerUsed: this.aiConfigOverride?.provider ?? this.deps.config.llmProvider,
        modelUsed: this.aiConfigOverride?.model ?? this.deps.config.aiModel,
        fullText: nmtOutcome.draftText,
      };

      let accumulated = "";
      const tokenPump = (async () => {
        try {
          while (true) {
            const step = await tokenGen.next();
            if (step.done) {
              llmStats = step.value;
              break;
            }
            if (signal.aborted || params.epoch !== this.turnEpoch) break;
            accumulated += step.value;
            this.sendJson({
              type: "transcript_target_delta",
              turnId: params.turnId,
              delta: step.value,
              accumulated,
              baselineDraft: isConversation ? undefined : nmtOutcome.draftText,
              isFinal: false,
              interactionMode: params.interactionMode,
              memoryEngine: mcpOutcome.context.engine_used,
              profileSummary: mcpOutcome.context.profile_summary,
              reflectiveInsights: mcpOutcome.context.reflective_insights,
              appliedGlossaries: mcpOutcome.context.glossary_matches,
              appliedKnowledge: mcpOutcome.context.knowledge_matches,
              appliedMemories: mcpOutcome.context.memory_matches,
              timestamp: Date.now(),
            });
            await writer.write(step.value);
          }
          await writer.close();
        } catch (err) {
          await writer.abort(err);
        }
      })();

      let ttsFirstChunkMs = 0;
      let telephonySentencesSpoken = 0;
      this.ttsPlaybackActive = this.ttsEnabled;

      try {
        while (true) {
          const { value: clause, done } = await reader.read();
          if (done || signal.aborted || params.epoch !== this.turnEpoch) break;
          if (!clause || !this.ttsEnabled) continue;

          let spokenClause = clause;
          if (this.isTelephony) {
            if (telephonySentencesSpoken >= 3) continue;
            const remaining = 3 - telephonySentencesSpoken;
            spokenClause = sanitizeVoiceOnlyText(clause, remaining);
            if (!spokenClause) continue;
            const sentenceCount = Math.max(
              1,
              (spokenClause.match(/[.!?।]+/g) ?? []).length
            );
            telephonySentencesSpoken += sentenceCount;
          }

          const ttsStart = performance.now();
          const sent = await this.synthesizeClauseAndSend(
            spokenClause,
            params.tgtLang,
            this.voiceGender,
            signal
          );
          if (signal.aborted || params.epoch !== this.turnEpoch) break;

          if (sent && ttsFirstChunkMs === 0) {
            ttsFirstChunkMs = Math.round(performance.now() - ttsStart);
          }
        }
      } finally {
        reader.releaseLock();
        await tokenPump;
        this.ttsPlaybackActive = false;
      }

      if (signal.aborted || params.epoch !== this.turnEpoch) return;

      const rawFinalText =
        llmStats.fullText || accumulated.trim() || nmtOutcome.draftText;
      const finalTargetText = this.isTelephony
        ? sanitizeVoiceOnlyText(rawFinalText, 3)
        : rawFinalText;

      this.sendJson({
        type: "transcript_target_delta",
        turnId: params.turnId,
        delta: "",
        accumulated: finalTargetText,
        baselineDraft: isConversation ? undefined : nmtOutcome.draftText,
        isFinal: true,
        fallbackUsed: llmStats.fallbackMode !== "none",
        interactionMode: params.interactionMode,
        memoryEngine: mcpOutcome.context.engine_used,
        profileSummary: mcpOutcome.context.profile_summary,
        reflectiveInsights: mcpOutcome.context.reflective_insights,
        appliedGlossaries: mcpOutcome.context.glossary_matches,
        appliedKnowledge: mcpOutcome.context.knowledge_matches,
        appliedMemories: mcpOutcome.context.memory_matches,
        timestamp: Date.now(),
      });

      const parallelMs = Math.max(mcpOutcome.mcpMs, nmtOutcome.nllbMs);
      const ttfaMs =
        params.vadEndpointMs +
        params.asrMs +
        parallelMs +
        llmStats.firstTokenMs +
        ttsFirstChunkMs;

      const metrics: LatencyMetrics = {
        turnId: params.turnId,
        vadEndpointMs: params.vadEndpointMs,
        asrMs: params.asrMs,
        mcpMs: mcpOutcome.mcpMs,
        nllbMs: nmtOutcome.nllbMs,
        llmFirstTokenMs: llmStats.firstTokenMs,
        llmTotalMs: llmStats.totalMs,
        ttsFirstChunkMs,
        ttfaMs: Math.max(ttfaMs, Math.round(performance.now() - turnStart)),
        fallbackMode: llmStats.fallbackMode,
        providerUsed: llmStats.providerUsed,
        modelUsed: llmStats.modelUsed,
        timestamp: Date.now(),
      };

      this.sendJson({
        type: "latency_metrics",
        ...metrics,
      });

      if (this.deps.localStore && this.deps.userId) {
        this.deps.localStore.saveConversationTurn({
          turnId: params.turnId,
          sessionId: this.sessionId,
          userId: this.deps.userId,
          srcLang: params.srcLang,
          tgtLang: params.tgtLang,
          sourceText: params.text,
          confidence: params.confidence,
          targetText: finalTargetText,
          baselineDraft: isConversation ? undefined : nmtOutcome.draftText,
          interactionMode: params.interactionMode,
          appliedGlossaries: mcpOutcome.context.glossary_matches,
          appliedKnowledge: mcpOutcome.context.knowledge_matches,
          appliedMemories: mcpOutcome.context.memory_matches,
          metrics,
          timestamp: Date.now(),
        });
      }

      void this.deps.mcp.appendSessionTurn({
        session_id: this.sessionId,
        turn_id: params.turnId,
        src_lang: params.srcLang,
        tgt_lang: params.tgtLang,
        raw_asr_text: params.text,
        refined_target_text: finalTargetText,
        applied_glossary_ids: mcpOutcome.context.glossary_matches.map((g) => g.id),
        interaction_mode: params.interactionMode,
      });

      if (this.autoLearnEnabled) {
        void this.selfUpdateFromTurn({
          srcText: params.text,
          targetText: finalTargetText,
          nllbDraft: nmtOutcome.draftText,
          srcLang: params.srcLang,
          tgtLang: params.tgtLang,
          interactionMode: params.interactionMode,
        });
      }
    } finally {
      if (this.activeTurnAbort === abortController) {
        this.activeTurnAbort = null;
        this.activeTurnId = null;
      }
      this.ttsPlaybackActive = false;
    }
  }

  private async synthesizeClauseAndSend(
    clause: string,
    lang: LangCode,
    gender: VoiceGender,
    signal: AbortSignal
  ): Promise<boolean> {
    if (!clause || signal.aborted) return false;
    const textToSpeak = this.isTelephony ? sanitizeVoiceOnlyText(clause, 3) : clause;
    if (!textToSpeak) return false;
    const audio = await this.deps.tts.synthesize(textToSpeak, lang, signal, gender);
    if (signal.aborted || !audio || audio.samples.length === 0) return false;
    if (this.telephonySink) {
      await this.telephonySink.onTtsAudio(audio.samples, audio.sampleRate);
      return true;
    }
    const frame = encodeTtsAudioFrame(this.audioSeq++, audio.sampleRate, audio.samples);
    this.sendBinary(frame);
    return true;
  }

  private async handleSpeakText(
    text: string,
    lang: LangCode,
    gender: VoiceGender
  ): Promise<void> {
    const abortController = new AbortController();
    this.activeTurnAbort = abortController;
    const { signal } = abortController;
    this.ttsPlaybackActive = true;

    const clauseTransform = createClauseChunkerTransform(this.deps.config.maxClauseChars);
    const writer = clauseTransform.writable.getWriter();
    const reader = clauseTransform.readable.getReader();

    try {
      const writePromise = (async () => {
        try {
          await writer.write(text);
          await writer.close();
        } catch (err) {
          await writer.abort(err);
        }
      })();

      while (!signal.aborted) {
        const { value: clause, done } = await reader.read();
        if (done || signal.aborted) break;
        await this.synthesizeClauseAndSend(clause, lang, gender, signal);
      }
      await writePromise;
    } finally {
      reader.releaseLock();
      if (this.activeTurnAbort === abortController) {
        this.activeTurnAbort = null;
      }
      this.ttsPlaybackActive = false;
    }
  }

  private async selfUpdateFromTurn(params: {
    srcText: string;
    targetText: string;
    nllbDraft: string;
    srcLang: LangCode;
    tgtLang: LangCode;
    interactionMode?: InteractionMode;
  }): Promise<void> {
    const cleanSrc = params.srcText.trim();
    const cleanTgt = params.targetText.trim();
    if (!cleanSrc || !cleanTgt) return;

    const isConversation = params.interactionMode === "conversation";
    const meaningfullyRefined =
      !isConversation &&
      cleanTgt.toLowerCase() !== params.nllbDraft.trim().toLowerCase() &&
      cleanSrc.length <= 120;
    const isSubstantiveContext = cleanSrc.length >= 16;

    if (!meaningfullyRefined && !isSubstantiveContext) return;

    const sig = `${params.interactionMode ?? "translate"}:${params.srcLang}:${cleanSrc.toLowerCase()}=>${params.tgtLang}:${cleanTgt.toLowerCase()}`;
    if (this.learnedSignatures.has(sig)) return;
    this.learnedSignatures.add(sig);

    try {
      const saved = await this.deps.mcp.saveMemory({
        sessionId: this.sessionId,
        title: isConversation
          ? `Chat (${params.srcLang}): ${cleanSrc.slice(0, 42)}`
          : `Auto (${params.srcLang}->${params.tgtLang}): ${cleanSrc.slice(0, 40)}`,
        content: isConversation ? cleanSrc : `${cleanSrc} => ${cleanTgt}`,
        tags: [
          "auto-learned",
          isConversation ? "conversation-turn" : "refined-pair",
          this.domain,
        ],
        lang: params.srcLang,
      });
      if (saved) {
        if (this.deps.localStore && this.deps.userId) {
          this.deps.localStore.recordMemoryOwner(saved.memory_id, this.deps.userId);
        }
        this.sendJson({
          type: "self_update_learned",
          memory: saved,
          timestamp: Date.now(),
        });
      }
    } catch {
      // ignore non-critical background learning error
    }
  }

  private sendJson(event: ServerControlEvent): void {
    if (this.ws && this.ws.readyState === 1) {
      this.ws.send(JSON.stringify(event));
    }
  }

  private sendBinary(bytes: Uint8Array): void {
    if (this.ws && this.ws.readyState === 1) {
      this.ws.send(bytes, { binary: true });
    }
  }

  private sendError(code: string, message: string, recoverable: boolean): void {
    this.sendJson({
      type: "error",
      code,
      message,
      recoverable,
      timestamp: Date.now(),
    });
  }
}
