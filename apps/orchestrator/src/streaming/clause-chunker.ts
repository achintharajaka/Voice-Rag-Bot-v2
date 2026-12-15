/**
 * Web TransformStream splitting streamed LLM tokens at clause punctuation boundaries
 * (. ? ! , ; । \n) or max clause length while respecting Sinhala/Tamil word boundaries.
 */
const CLAUSE_BOUNDARY_RE = /(?<=[.?!,;।\n])\s+/;
const TRAILING_PUNCT_RE = /[.?!,;।\n]$/;

export function createClauseChunkerTransform(
  maxClauseChars = 65
): TransformStream<string, string> {
  let buffer = "";

  const flushSafePrefix = (
    controller: TransformStreamDefaultController<string>
  ): void => {
    // 1. Flush any completed clauses delimited by punctuation + whitespace
    while (true) {
      const match = CLAUSE_BOUNDARY_RE.exec(buffer);
      if (!match || match.index === undefined) break;
      const splitEnd = match.index + match[0].length;
      const clause = buffer.slice(0, splitEnd).trim();
      buffer = buffer.slice(splitEnd);
      if (clause.length > 0) {
        controller.enqueue(clause);
      }
    }

    // 2. If buffer exceeds maxClauseChars, split cleanly at the last whitespace
    // so Indic combining vowel signs (halant/matras) are never split mid-syllable.
    while (buffer.length >= maxClauseChars) {
      const slice = buffer.slice(0, maxClauseChars);
      let breakIdx = -1;
      for (let i = slice.length - 1; i >= Math.floor(maxClauseChars * 0.4); i--) {
        if (/\s/.test(slice[i]!)) {
          breakIdx = i;
          break;
        }
      }

      if (breakIdx > 0) {
        const chunk = buffer.slice(0, breakIdx).trim();
        buffer = buffer.slice(breakIdx).trimStart();
        if (chunk.length > 0) {
          controller.enqueue(chunk);
        }
      } else if (TRAILING_PUNCT_RE.test(slice)) {
        const chunk = slice.trim();
        buffer = buffer.slice(maxClauseChars).trimStart();
        if (chunk.length > 0) {
          controller.enqueue(chunk);
        }
      } else {
        // Wait for next whitespace if a single very long token is still streaming
        break;
      }
    }
  };

  return new TransformStream<string, string>({
    transform(chunk, controller) {
      if (!chunk) return;
      buffer += chunk;
      flushSafePrefix(controller);
    },
    flush(controller) {
      const tail = buffer.trim();
      buffer = "";
      if (tail.length > 0) {
        controller.enqueue(tail);
      }
    },
  });
}

export async function* streamClausesFromTokens(
  tokens: AsyncIterable<string>,
  maxClauseChars = 65
): AsyncGenerator<string> {
  const transform = createClauseChunkerTransform(maxClauseChars);
  const writer = transform.writable.getWriter();
  const reader = transform.readable.getReader();

  const pumpPromise = (async () => {
    try {
      for await (const token of tokens) {
        await writer.write(token);
      }
      await writer.close();
    } catch (err) {
      await writer.abort(err);
    }
  })();

  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      if (value) yield value;
    }
  } finally {
    reader.releaseLock();
    await pumpPromise;
  }
}
