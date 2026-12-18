import type { ChatTurn } from "./byok";

/**
 * Live free AI via Pollinations' keyless text endpoint.
 * Honest limits: anonymous tier is rate-limited (roughly one request every
 * few seconds) and can queue or refuse under load. We serialise calls with a
 * minimum gap, time out, and let the caller fall back to the demo engine
 * with a clear label. The answering model is Pollinations' "openai" route —
 * never presented as the commercial model selected in the UI.
 */
export const FREE_ENGINE_LABEL = "Live free AI · Pollinations";

let queue: Promise<unknown> = Promise.resolve();
let lastCallAt = 0;
const MIN_GAP_MS = 3500;

function buildPrompt(history: ChatTurn[], attachText?: string): string {
  const recent = history.slice(-8);
  const transcript = recent
    .map((m) => `${m.role === "user" ? "User" : "Assistant"}: ${m.content.slice(0, 1500)}`)
    .join("\n\n");
  const attach = attachText ? `\n\nAttached document (use it to answer):\n${attachText.slice(0, 6000)}` : "";
  return `${transcript}${attach}\n\nAssistant:`;
}

export async function askFreeAi(
  history: ChatTurn[],
  systemPrompt: string,
  attachText: string | undefined,
  signal: AbortSignal,
  onDelta: (fullText: string) => void,
): Promise<string> {
  const run = async (): Promise<string> => {
    const wait = Math.max(0, lastCallAt + MIN_GAP_MS - Date.now());
    if (wait > 0) await new Promise((r) => setTimeout(r, wait));
    lastCallAt = Date.now();

    const prompt = buildPrompt(history, attachText);
    const system = systemPrompt ||
      "You are OmniChat, a helpful multi-model chat assistant. Answer clearly in Markdown when useful.";
    const url = `https://text.pollinations.ai/${encodeURIComponent(prompt.slice(0, 7000))}` +
      `?model=openai-fast&system=${encodeURIComponent(system.slice(0, 1200))}`;

    const timeout = new AbortController();
    const timer = setTimeout(() => timeout.abort(), 45000);
    const onAbort = () => timeout.abort();
    signal.addEventListener("abort", onAbort, { once: true });
    try {
      const res = await fetch(url, { signal: timeout.signal, headers: { Accept: "text/plain" } });
      if (!res.ok) throw new Error(`Free AI replied ${res.status} (rate limit or queue full)`);
      const text = (await res.text()).trim();
      if (!text || text.startsWith("{") && /error/i.test(text.slice(0, 200))) {
        throw new Error("Free AI returned an empty or error response");
      }
      // Reveal progressively so the reading experience matches streaming.
      const reduced = typeof window !== "undefined" &&
        window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      if (reduced) { onDelta(text); return text; }
      const words = text.split(/(?<=\s)/);
      let shown = "";
      for (let i = 0; i < words.length; i += 6) {
        if (signal.aborted) throw new DOMException("Aborted", "AbortError");
        shown += words.slice(i, i + 6).join("");
        onDelta(shown);
        await new Promise((r) => setTimeout(r, 24));
      }
      onDelta(text);
      return text;
    } finally {
      clearTimeout(timer);
      signal.removeEventListener("abort", onAbort);
    }
  };
  const result = queue.then(run, run);
  queue = result.catch(() => undefined);
  return result;
}

/** Small real connectivity check for Settings. */
export async function testFreeAi(signal: AbortSignal): Promise<string> {
  return askFreeAi(
    [{ role: "user", content: "Reply with exactly: OmniChat free engine online." }],
    "Reply briefly.", undefined, signal, () => undefined,
  );
}
