import {
  PROVIDER_CATALOG,
  type AiProviderId,
  type AiRuntimeConfig,
  type DialectHint,
  type DomainMode,
  type FallbackMode,
  type LangCode,
  type RetrieveContextResult,
} from "@voice-rag/shared";

export interface RefinementRequest {
  srcLang: LangCode;
  tgtLang: LangCode;
  domain: DomainMode;
  dialect: DialectHint;
  rawAsrText: string;
  nllbDraft: string;
  context: RetrieveContextResult;
  signal: AbortSignal;
  aiConfigOverride?: AiRuntimeConfig;
}

export interface RefinementStats {
  firstTokenMs: number;
  totalMs: number;
  fallbackMode: FallbackMode;
  providerUsed: AiProviderId;
  modelUsed: string;
  fullText: string;
}

const SYSTEM_PROMPT = `You are an expert multilingual real-time interpreter fluent in Sinhala (sin_Sinh), Tamil (tam_Taml), and English (eng_Latn), with deep specialization in Sri Lankan medical, legal, and civic contexts.
Refine the NLLB Baseline Translation into natural, accurate spoken target language.

STRICT CONSTRAINTS:
1. Return ONLY the final translated target text. Never output explanations, notes, markdown, or quotation marks.
2. Mandatory Glossary Substitutions: You MUST use the exact Target Term listed in [GLOSSARY] if the concept appears.
3. Knowledge & Memory Grounding: Respect domain facts, entity names, and user preferences in [KNOWLEDGE] and [MEMORY].
4. Regional Dialect Alignment: Adapt vocabulary and verb endings to match [DIALECT] (e.g., Jaffna Tamil vs. Up-Country Tamil) when translating into Tamil.
5. ASR Error Correction: Use [HISTORY] to fix homophone or phonetic errors in the Source ASR text.`;

export function buildRefinementUserPrompt(req: RefinementRequest): string {
  const glossaryPayload = req.context.glossary_matches.map((g) => ({
    source_term: g.source_term,
    target_term: g.target_term,
    note: g.context_note,
  }));
  const knowledgePayload = req.context.knowledge_matches.map((k) => ({
    source: k.source_name,
    excerpt: k.content.slice(0, 320),
  }));
  const memoryPayload = req.context.memory_matches.map((m) => ({
    title: m.title,
    note: m.content,
  }));
  const historyPayload = req.context.recent_turns.map((t) => ({
    src: t.src_lang,
    source_text: t.raw_asr_text,
    target_text: t.refined_target_text,
  }));

  return [
    `[DIRECTION]: ${req.srcLang} -> ${req.tgtLang}`,
    `[DOMAIN]: ${req.domain}`,
    `[DIALECT]: ${req.dialect}`,
    `[GLOSSARY]: ${JSON.stringify(glossaryPayload)}`,
    `[KNOWLEDGE]: ${JSON.stringify(knowledgePayload)}`,
    `[MEMORY]: ${JSON.stringify(memoryPayload)}`,
    `[HISTORY]: ${JSON.stringify(historyPayload)}`,
    `[SOURCE ASR]: ${req.rawAsrText}`,
    `[NLLB BASELINE]: ${req.nllbDraft}`,
  ].join("\n");
}

function sanitizeTokenLead(chunk: string, isFirst: boolean): string {
  if (!isFirst) return chunk;
  return chunk.replace(/^["'“‘\s]+/, "");
}

export class LlmRefinementEngine {
  private defaultConfig: AiRuntimeConfig;
  private savedKeys: Partial<Record<AiProviderId, string>>;
  private savedBaseUrls: Partial<Record<AiProviderId, string>>;
  public activeMode: AiProviderId | "fallback_nllb" = "fallback_nllb";

  constructor(params: {
    provider: AiProviderId;
    model: string;
    ollamaHost: string;
    llamaCppUrl: string;
    providerApiKeys?: Partial<Record<AiProviderId, string>>;
    providerBaseUrls?: Partial<Record<AiProviderId, string>>;
    firstTokenTimeoutMs?: number;
  }) {
    this.savedKeys = { ...(params.providerApiKeys ?? {}) };
    this.savedBaseUrls = {
      ollama: params.ollamaHost,
      llama_cpp: params.llamaCppUrl,
      ...(params.providerBaseUrls ?? {}),
    };
    this.defaultConfig = {
      provider: params.provider,
      model: params.model,
      baseUrl: this.savedBaseUrls[params.provider],
      apiKey: this.savedKeys[params.provider],
      temperature: 0.1,
    };
    this.firstTokenTimeoutMs = params.firstTokenTimeoutMs ?? 800;
  }

  private readonly firstTokenTimeoutMs: number;

  updateDefaultConfig(config: AiRuntimeConfig): void {
    if (config.apiKey !== undefined && config.apiKey.trim().length > 0) {
      this.savedKeys[config.provider] = config.apiKey.trim();
    }
    if (config.baseUrl !== undefined && config.baseUrl.trim().length > 0) {
      this.savedBaseUrls[config.provider] = config.baseUrl.trim();
    }
    this.defaultConfig = {
      provider: config.provider,
      model: config.model,
      apiKey: config.apiKey?.trim() || this.savedKeys[config.provider],
      baseUrl:
        config.baseUrl?.trim() ||
        this.savedBaseUrls[config.provider] ||
        PROVIDER_CATALOG[config.provider].defaultBaseUrl,
      temperature: config.temperature ?? 0.1,
    };
  }

  getPublicSettings() {
    const keyStatus: Record<AiProviderId, boolean> = {
      ollama: true,
      llama_cpp: true,
      local_nllb: true,
      gemini: Boolean(this.savedKeys.gemini),
      claude: Boolean(this.savedKeys.claude),
      openai: Boolean(this.savedKeys.openai),
      grok: Boolean(this.savedKeys.grok),
      openai_compatible: Boolean(this.savedKeys.openai_compatible),
    };
    return {
      active: {
        provider: this.defaultConfig.provider,
        model: this.defaultConfig.model,
        baseUrl: this.defaultConfig.baseUrl,
        temperature: this.defaultConfig.temperature ?? 0.1,
        hasApiKey: Boolean(this.defaultConfig.apiKey),
      },
      keyStatus,
      baseUrls: this.savedBaseUrls,
      catalog: PROVIDER_CATALOG,
    };
  }

  private resolveEffectiveConfig(override?: AiRuntimeConfig): AiRuntimeConfig {
    if (!override) return this.defaultConfig;
    return {
      provider: override.provider,
      model: override.model,
      apiKey: override.apiKey?.trim() || this.savedKeys[override.provider],
      baseUrl:
        override.baseUrl?.trim() ||
        this.savedBaseUrls[override.provider] ||
        PROVIDER_CATALOG[override.provider].defaultBaseUrl,
      temperature: override.temperature ?? this.defaultConfig.temperature ?? 0.1,
    };
  }

  async refreshHealth(): Promise<AiProviderId | "fallback_nllb"> {
    const cfg = this.defaultConfig;
    if (cfg.provider === "local_nllb") {
      this.activeMode = "local_nllb";
      return this.activeMode;
    }

    if (!PROVIDER_CATALOG[cfg.provider].isLocal) {
      this.activeMode = cfg.apiKey ? cfg.provider : "fallback_nllb";
      return this.activeMode;
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 800);
    try {
      const base = (
        cfg.baseUrl ??
        PROVIDER_CATALOG[cfg.provider].defaultBaseUrl ??
        "http://127.0.0.1:11434"
      ).replace(/\/$/, "");
      const url = cfg.provider === "ollama" ? `${base}/api/tags` : `${base}/health`;
      const res = await fetch(url, { signal: controller.signal });
      this.activeMode = res.ok ? cfg.provider : "fallback_nllb";
    } catch {
      this.activeMode = "fallback_nllb";
    } finally {
      clearTimeout(timer);
    }
    return this.activeMode;
  }

  async fetchProviderModels(input: {
    provider: AiProviderId;
    apiKey?: string;
    baseUrl?: string;
  }): Promise<{ models: string[]; live: boolean; error?: string }> {
    const preset = PROVIDER_CATALOG[input.provider];
    const effectiveKey = input.apiKey?.trim() || this.savedKeys[input.provider];
    const effectiveBase = (
      input.baseUrl?.trim() ||
      this.savedBaseUrls[input.provider] ||
      preset.defaultBaseUrl ||
      ""
    ).replace(/\/$/, "");

    if (input.provider === "local_nllb") {
      return { models: preset.defaultModels, live: true };
    }

    if (preset.requiresApiKey && !effectiveKey) {
      return {
        models: preset.defaultModels,
        live: false,
        error: "Enter an API key to fetch live models; showing presets.",
      };
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    try {
      if (input.provider === "ollama") {
        const res = await fetch(`${effectiveBase}/api/tags`, { signal: controller.signal });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const json = (await res.json()) as { models?: { name: string }[] };
        const names = (json.models ?? []).map((m) => m.name).filter(Boolean);
        return {
          models: names.length > 0 ? names : preset.defaultModels,
          live: true,
        };
      }

      if (input.provider === "gemini") {
        const collected: string[] = [];
        let pageToken: string | undefined;
        let pages = 0;

        do {
          const params = new URLSearchParams({
            key: effectiveKey!,
            pageSize: "1000",
          });
          if (pageToken) params.set("pageToken", pageToken);

          const url = `${effectiveBase}/models?${params.toString()}`;
          const res = await fetch(url, { signal: controller.signal });
          if (!res.ok) {
            const errText = await res.text().catch(() => "");
            throw new Error(`Gemini HTTP ${res.status}${errText ? `: ${errText.slice(0, 180)}` : ""}`);
          }
          const json = (await res.json()) as {
            models?: { name: string; supportedGenerationMethods?: string[] }[];
            nextPageToken?: string;
          };
          for (const m of json.models ?? []) {
            if ((m.supportedGenerationMethods ?? []).includes("generateContent")) {
              collected.push(m.name.replace(/^models\//, ""));
            }
          }
          pageToken = json.nextPageToken;
          pages++;
        } while (pageToken && pages < 10);

        const unique = Array.from(new Set(collected)).sort((a, b) =>
          b.localeCompare(a, undefined, { numeric: true, sensitivity: "base" })
        );
        return {
          models: unique.length > 0 ? unique : preset.defaultModels,
          live: true,
        };
      }

      if (input.provider === "claude") {
        const res = await fetch(`${effectiveBase}/models?limit=100`, {
          headers: {
            "x-api-key": effectiveKey!,
            "anthropic-version": "2023-06-01",
          },
          signal: controller.signal,
        });
        if (!res.ok) {
          const errText = await res.text().catch(() => "");
          throw new Error(`Claude HTTP ${res.status}${errText ? `: ${errText.slice(0, 180)}` : ""}`);
        }
        const json = (await res.json()) as { data?: { id: string }[] };
        const names = (json.data ?? []).map((m) => m.id).filter(Boolean);
        return {
          models: names.length > 0 ? names : preset.defaultModels,
          live: true,
        };
      }

      // OpenAI, Grok, llama_cpp, openai_compatible
      const headers: Record<string, string> = {};
      if (effectiveKey) headers.Authorization = `Bearer ${effectiveKey}`;
      const res = await fetch(`${effectiveBase}/models`, {
        headers,
        signal: controller.signal,
      });
      if (!res.ok) {
        const errText = await res.text().catch(() => "");
        throw new Error(`HTTP ${res.status}${errText ? `: ${errText.slice(0, 180)}` : ""}`);
      }
      const json = (await res.json()) as { data?: { id: string }[] };
      const names = (json.data ?? [])
        .map((m) => m.id)
        .filter(Boolean)
        .sort((a, b) =>
          b.localeCompare(a, undefined, { numeric: true, sensitivity: "base" })
        );
      return {
        models: names.length > 0 ? names : preset.defaultModels,
        live: true,
      };
    } catch (err) {
      return {
        models: preset.defaultModels,
        live: false,
        error: err instanceof Error ? err.message : String(err),
      };
    } finally {
      clearTimeout(timer);
    }
  }

  /**
   * Streams refined target tokens from the active local or cloud AI provider,
   * degrading cleanly to `nllbDraft` if unavailable or timed out.
   */
  async *streamRefinedTokens(
    req: RefinementRequest,
    mcpTimedOut: boolean
  ): AsyncGenerator<string, RefinementStats> {
    const start = performance.now();
    const cfg = this.resolveEffectiveConfig(req.aiConfigOverride);

    if (cfg.provider === "local_nllb") {
      this.activeMode = "local_nllb";
      yield req.nllbDraft;
      return {
        firstTokenMs: 0,
        totalMs: 0,
        fallbackMode: mcpTimedOut ? "mcp_timeout" : "none",
        providerUsed: "local_nllb",
        modelUsed: cfg.model,
        fullText: req.nllbDraft,
      };
    }

    const userPrompt = buildRefinementUserPrompt(req);
    const isRemote = !PROVIDER_CATALOG[cfg.provider].isLocal;

    if (isRemote && !cfg.apiKey) {
      yield req.nllbDraft;
      return {
        firstTokenMs: Math.round(performance.now() - start),
        totalMs: Math.round(performance.now() - start),
        fallbackMode: mcpTimedOut ? "mcp_and_llm_fallback" : "llm_unavailable",
        providerUsed: cfg.provider,
        modelUsed: cfg.model,
        fullText: req.nllbDraft,
      };
    }

    const abortController = new AbortController();
    const onParentAbort = () => abortController.abort();
    req.signal.addEventListener("abort", onParentAbort, { once: true });

    let gotFirstToken = false;
    let firstTokenMs = 0;
    let accumulated = "";

    const effectiveTimeoutMs = isRemote
      ? Math.max(this.firstTokenTimeoutMs, 6000)
      : this.firstTokenTimeoutMs;

    const firstTokenTimer = setTimeout(() => {
      if (!gotFirstToken) {
        abortController.abort(new Error("LLM_FIRST_TOKEN_TIMEOUT"));
      }
    }, effectiveTimeoutMs);

    try {
      const tokenIterable = this.createProviderStream(
        cfg,
        userPrompt,
        abortController.signal
      );

      for await (const rawChunk of tokenIterable) {
        if (req.signal.aborted) break;
        if (!rawChunk) continue;

        if (!gotFirstToken) {
          gotFirstToken = true;
          clearTimeout(firstTokenTimer);
          firstTokenMs = Math.round(performance.now() - start);
          this.activeMode = cfg.provider;
        }

        const cleaned = sanitizeTokenLead(rawChunk, accumulated.length === 0);
        if (cleaned) {
          accumulated += cleaned;
          yield cleaned;
        }
      }

      if (accumulated.trim().length > 0) {
        return {
          firstTokenMs,
          totalMs: Math.round(performance.now() - start),
          fallbackMode: mcpTimedOut ? "mcp_timeout" : "none",
          providerUsed: cfg.provider,
          modelUsed: cfg.model,
          fullText: accumulated.replace(/["'”’]+$/, "").trim(),
        };
      }
    } catch (err) {
      if (req.signal.aborted) {
        return {
          firstTokenMs,
          totalMs: Math.round(performance.now() - start),
          fallbackMode: "none",
          providerUsed: cfg.provider,
          modelUsed: cfg.model,
          fullText: accumulated.trim(),
        };
      }
      const isTimeout =
        err instanceof Error && err.message.includes("LLM_FIRST_TOKEN_TIMEOUT");
      if (!isTimeout) {
        this.activeMode = "fallback_nllb";
      }
      yield req.nllbDraft;
      return {
        firstTokenMs: Math.round(performance.now() - start),
        totalMs: Math.round(performance.now() - start),
        fallbackMode: isTimeout
          ? mcpTimedOut
            ? "mcp_and_llm_fallback"
            : "llm_timeout"
          : mcpTimedOut
            ? "mcp_and_llm_fallback"
            : "llm_unavailable",
        providerUsed: cfg.provider,
        modelUsed: cfg.model,
        fullText: req.nllbDraft,
      };
    } finally {
      clearTimeout(firstTokenTimer);
      req.signal.removeEventListener("abort", onParentAbort);
    }

    yield req.nllbDraft;
    return {
      firstTokenMs: Math.round(performance.now() - start),
      totalMs: Math.round(performance.now() - start),
      fallbackMode: "llm_unavailable",
      providerUsed: cfg.provider,
      modelUsed: cfg.model,
      fullText: req.nllbDraft,
    };
  }

  private createProviderStream(
    cfg: AiRuntimeConfig,
    userPrompt: string,
    signal: AbortSignal
  ): AsyncGenerator<string> {
    switch (cfg.provider) {
      case "ollama":
        return this.streamFromOllama(cfg, userPrompt, signal);
      case "gemini":
        return this.streamFromGemini(cfg, userPrompt, signal);
      case "claude":
        return this.streamFromClaude(cfg, userPrompt, signal);
      case "llama_cpp":
      case "openai":
      case "grok":
      case "openai_compatible":
        return this.streamFromOpenAiCompatible(cfg, userPrompt, signal);
      default:
        return this.streamFromOllama(cfg, userPrompt, signal);
    }
  }

  private async *streamFromOllama(
    cfg: AiRuntimeConfig,
    userPrompt: string,
    signal: AbortSignal
  ): AsyncGenerator<string> {
    const base = (cfg.baseUrl || "http://127.0.0.1:11434").replace(/\/$/, "");
    const response = await fetch(`${base}/api/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal,
      body: JSON.stringify({
        model: cfg.model,
        stream: true,
        keep_alive: -1,
        options: {
          temperature: cfg.temperature ?? 0.1,
          num_predict: 220,
        },
        messages: [
          { role: "system", content: SYSTEM_PROMPT },
          { role: "user", content: userPrompt },
        ],
      }),
    });
    if (!response.ok || !response.body) {
      throw new Error(`Ollama HTTP ${response.status}`);
    }
    for await (const line of iterateLines(response.body)) {
      const parsed = JSON.parse(line) as { message?: { content?: string } };
      if (parsed.message?.content) yield parsed.message.content;
    }
  }

  private async *streamFromGemini(
    cfg: AiRuntimeConfig,
    userPrompt: string,
    signal: AbortSignal
  ): AsyncGenerator<string> {
    const base = (
      cfg.baseUrl || "https://generativelanguage.googleapis.com/v1beta"
    ).replace(/\/$/, "");
    const modelPath = cfg.model.startsWith("models/") ? cfg.model : `models/${cfg.model}`;
    const url = `${base}/${modelPath}:streamGenerateContent?alt=sse&key=${encodeURIComponent(cfg.apiKey!)}`;

    const response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal,
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: SYSTEM_PROMPT }] },
        contents: [{ role: "user", parts: [{ text: userPrompt }] }],
        generationConfig: {
          temperature: cfg.temperature ?? 0.1,
          maxOutputTokens: 256,
        },
      }),
    });
    if (!response.ok || !response.body) {
      throw new Error(`Gemini HTTP ${response.status}`);
    }

    for await (const line of iterateLines(response.body)) {
      if (!line.startsWith("data:")) continue;
      const payload = line.slice(5).trim();
      if (!payload || payload === "[DONE]") continue;
      const parsed = JSON.parse(payload) as {
        candidates?: { content?: { parts?: { text?: string }[] } }[];
      };
      const parts = parsed.candidates?.[0]?.content?.parts ?? [];
      for (const p of parts) {
        if (p.text) yield p.text;
      }
    }
  }

  private async *streamFromClaude(
    cfg: AiRuntimeConfig,
    userPrompt: string,
    signal: AbortSignal
  ): AsyncGenerator<string> {
    const base = (cfg.baseUrl || "https://api.anthropic.com/v1").replace(/\/$/, "");
    const response = await fetch(`${base}/messages`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-api-key": cfg.apiKey!,
        "anthropic-version": "2023-06-01",
      },
      signal,
      body: JSON.stringify({
        model: cfg.model,
        max_tokens: 256,
        temperature: cfg.temperature ?? 0.1,
        stream: true,
        system: SYSTEM_PROMPT,
        messages: [{ role: "user", content: userPrompt }],
      }),
    });
    if (!response.ok || !response.body) {
      throw new Error(`Claude HTTP ${response.status}`);
    }

    for await (const line of iterateLines(response.body)) {
      if (!line.startsWith("data:")) continue;
      const payload = line.slice(5).trim();
      if (!payload || payload === "[DONE]") continue;
      const parsed = JSON.parse(payload) as {
        type?: string;
        delta?: { type?: string; text?: string };
      };
      if (parsed.type === "content_block_delta" && parsed.delta?.text) {
        yield parsed.delta.text;
      }
    }
  }

  private async *streamFromOpenAiCompatible(
    cfg: AiRuntimeConfig,
    userPrompt: string,
    signal: AbortSignal
  ): AsyncGenerator<string> {
    const defaultBase =
      PROVIDER_CATALOG[cfg.provider].defaultBaseUrl ?? "https://api.openai.com/v1";
    const base = (cfg.baseUrl || defaultBase).replace(/\/$/, "");
    const endpoint = base.endsWith("/chat/completions")
      ? base
      : `${base}/chat/completions`;

    const headers: Record<string, string> = {
      "Content-Type": "application/json",
    };
    if (cfg.apiKey) {
      headers.Authorization = `Bearer ${cfg.apiKey}`;
    }

    const response = await fetch(endpoint, {
      method: "POST",
      headers,
      signal,
      body: JSON.stringify({
        model: cfg.model,
        stream: true,
        temperature: cfg.temperature ?? 0.1,
        max_tokens: 256,
        messages: [
          { role: "system", content: SYSTEM_PROMPT },
          { role: "user", content: userPrompt },
        ],
      }),
    });
    if (!response.ok || !response.body) {
      throw new Error(`${cfg.provider} HTTP ${response.status}`);
    }

    for await (const line of iterateLines(response.body)) {
      if (!line.startsWith("data:")) continue;
      const payload = line.slice(5).trim();
      if (!payload || payload === "[DONE]") return;
      const parsed = JSON.parse(payload) as {
        choices?: { delta?: { content?: string } }[];
      };
      const delta = parsed.choices?.[0]?.delta?.content;
      if (delta) yield delta;
    }
  }
}

async function* iterateLines(body: ReadableStream<Uint8Array>): AsyncGenerator<string> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let lineBuf = "";
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      lineBuf += decoder.decode(value, { stream: true });
      const lines = lineBuf.split("\n");
      lineBuf = lines.pop() ?? "";
      for (const line of lines) {
        const trimmed = line.trim();
        if (trimmed) yield trimmed;
      }
    }
    const last = lineBuf.trim();
    if (last) yield last;
  } finally {
    reader.releaseLock();
  }
}
