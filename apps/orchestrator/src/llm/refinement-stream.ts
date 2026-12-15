import type {
  DialectHint,
  DomainMode,
  FallbackMode,
  LangCode,
  RetrieveContextResult,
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
}

export interface RefinementStats {
  firstTokenMs: number;
  totalMs: number;
  fallbackMode: FallbackMode;
  fullText: string;
}

const SYSTEM_PROMPT = `You are an expert Sri Lankan Sinhala-Tamil real-time interpreter.
Refine the NLLB Baseline Translation into natural, accurate spoken target language.

STRICT CONSTRAINTS:
1. Return ONLY the final translated target text. Never output explanations, notes, or quotation marks.
2. Mandatory Glossary Substitutions: You MUST use the exact Target Term listed in [GLOSSARY] if the concept appears.
3. Regional Dialect Alignment: Adapt vocabulary and verb endings to match [DIALECT] (e.g., Jaffna Tamil vs. Up-Country Tamil).
4. ASR Error Correction: Use [HISTORY] to fix homophone or phonetic errors in the Source ASR text.`;

export function buildRefinementUserPrompt(req: RefinementRequest): string {
  const glossaryPayload = req.context.glossary_matches.map((g) => ({
    source_term: g.source_term,
    target_term: g.target_term,
    note: g.context_note,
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
  public activeMode: "ollama" | "llama_cpp" | "fallback_nllb" = "fallback_nllb";

  constructor(
    private readonly provider: "ollama" | "llama_cpp",
    private readonly ollamaHost: string,
    private readonly ollamaModel: string,
    private readonly llamaCppUrl: string,
    private readonly firstTokenTimeoutMs = 800
  ) {}

  async refreshHealth(): Promise<"ollama" | "llama_cpp" | "fallback_nllb"> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 800);
    try {
      if (this.provider === "ollama") {
        const res = await fetch(`${this.ollamaHost.replace(/\/$/, "")}/api/tags`, {
          signal: controller.signal,
        });
        this.activeMode = res.ok ? "ollama" : "fallback_nllb";
      } else {
        const res = await fetch(`${this.llamaCppUrl.replace(/\/$/, "")}/health`, {
          signal: controller.signal,
        });
        this.activeMode = res.ok ? "llama_cpp" : "fallback_nllb";
      }
    } catch {
      this.activeMode = "fallback_nllb";
    } finally {
      clearTimeout(timer);
    }
    return this.activeMode;
  }

  /**
   * Streams refined target tokens from Ollama or llama.cpp HTTP with an 800ms
   * first-token circuit breaker that degrades gracefully to `nllbDraft`.
   */
  async *streamRefinedTokens(
    req: RefinementRequest,
    mcpTimedOut: boolean
  ): AsyncGenerator<string, RefinementStats> {
    const start = performance.now();
    const userPrompt = buildRefinementUserPrompt(req);

    // Fast path: if LLM server is known unreachable and quick check fails, degrade immediately
    // without blocking 800ms on a closed port.
    const abortController = new AbortController();
    const onParentAbort = () => abortController.abort();
    req.signal.addEventListener("abort", onParentAbort, { once: true });

    let gotFirstToken = false;
    let firstTokenMs = 0;
    let accumulated = "";

    const firstTokenTimer = setTimeout(() => {
      if (!gotFirstToken) {
        abortController.abort(new Error("LLM_FIRST_TOKEN_TIMEOUT"));
      }
    }, this.firstTokenTimeoutMs);

    try {
      const tokenIterable =
        this.provider === "ollama"
          ? this.streamFromOllama(userPrompt, abortController.signal)
          : this.streamFromLlamaCpp(userPrompt, abortController.signal);

      for await (const rawChunk of tokenIterable) {
        if (req.signal.aborted) break;
        if (!rawChunk) continue;

        if (!gotFirstToken) {
          gotFirstToken = true;
          clearTimeout(firstTokenTimer);
          firstTokenMs = Math.round(performance.now() - start);
          this.activeMode = this.provider;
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
          fullText: accumulated.replace(/["'”’]+$/, "").trim(),
        };
      }
    } catch (err) {
      if (req.signal.aborted) {
        return {
          firstTokenMs,
          totalMs: Math.round(performance.now() - start),
          fallbackMode: "none",
          fullText: accumulated.trim(),
        };
      }
      const isTimeout =
        err instanceof Error && err.message.includes("LLM_FIRST_TOKEN_TIMEOUT");
      if (!isTimeout) {
        this.activeMode = "fallback_nllb";
      }
      const fallbackText = req.nllbDraft;
      yield fallbackText;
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
        fullText: fallbackText,
      };
    } finally {
      clearTimeout(firstTokenTimer);
      req.signal.removeEventListener("abort", onParentAbort);
    }

    // Empty output fallback
    yield req.nllbDraft;
    return {
      firstTokenMs: Math.round(performance.now() - start),
      totalMs: Math.round(performance.now() - start),
      fallbackMode: "llm_unavailable",
      fullText: req.nllbDraft,
    };
  }

  private async *streamFromOllama(
    userPrompt: string,
    signal: AbortSignal
  ): AsyncGenerator<string> {
    const response = await fetch(`${this.ollamaHost.replace(/\/$/, "")}/api/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal,
      body: JSON.stringify({
        model: this.ollamaModel,
        stream: true,
        keep_alive: -1,
        options: {
          temperature: 0.1,
          num_predict: 180,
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

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let lineBuf = "";

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      lineBuf += decoder.decode(value, { stream: true });
      const lines = lineBuf.split("\n");
      lineBuf = lines.pop() ?? "";

      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed) continue;
        const parsed = JSON.parse(trimmed) as {
          message?: { content?: string };
          done?: boolean;
        };
        if (parsed.message?.content) {
          yield parsed.message.content;
        }
      }
    }
  }

  private async *streamFromLlamaCpp(
    userPrompt: string,
    signal: AbortSignal
  ): AsyncGenerator<string> {
    const response = await fetch(
      `${this.llamaCppUrl.replace(/\/$/, "")}/v1/chat/completions`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal,
        body: JSON.stringify({
          stream: true,
          temperature: 0.1,
          max_tokens: 180,
          messages: [
            { role: "system", content: SYSTEM_PROMPT },
            { role: "user", content: userPrompt },
          ],
        }),
      }
    );

    if (!response.ok || !response.body) {
      throw new Error(`llama.cpp HTTP ${response.status}`);
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let lineBuf = "";

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      lineBuf += decoder.decode(value, { stream: true });
      const lines = lineBuf.split("\n");
      lineBuf = lines.pop() ?? "";

      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed.startsWith("data:")) continue;
        const payload = trimmed.slice(5).trim();
        if (payload === "[DONE]") return;
        const parsed = JSON.parse(payload) as {
          choices?: { delta?: { content?: string } }[];
        };
        const delta = parsed.choices?.[0]?.delta?.content;
        if (delta) yield delta;
      }
    }
  }
}
