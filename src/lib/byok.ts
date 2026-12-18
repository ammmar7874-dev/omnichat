import type { ModelInfo } from "./data";

export interface ChatTurn { role: "user" | "assistant"; content: string }

/** Providers the user can bring a key for, with where to get a free one. */
export const KEY_PROVIDERS = [
  { provider: "Groq", hint: "Free key, no card — console.groq.com", models: "Llama 3.3 70B, Llama 4 Scout, DeepSeek distill" },
  { provider: "Google", hint: "Free key — aistudio.google.com", models: "Gemini 2.5 Flash / Pro" },
  { provider: "OpenAI", hint: "Paid API key — platform.openai.com", models: "GPT-5, GPT-5 mini" },
  { provider: "Anthropic", hint: "Paid API key — console.anthropic.com", models: "Claude Sonnet / Haiku 4.5" },
  { provider: "Mistral", hint: "API key — console.mistral.ai", models: "Mistral Large" },
] as const;

async function readSse(res: Response, extract: (json: unknown) => string, onDelta: (t: string) => void): Promise<string> {
  if (!res.body) throw new Error("Empty response body");
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "", full = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split("\n");
    buffer = lines.pop() ?? "";
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed.startsWith("data:")) continue;
      const data = trimmed.slice(5).trim();
      if (!data || data === "[DONE]") continue;
      try {
        const piece = extract(JSON.parse(data));
        if (piece) { full += piece; onDelta(full); }
      } catch { /* keep-alive or partial frame */ }
    }
  }
  return full;
}

const openAiDelta = (j: unknown) =>
  (j as { choices?: { delta?: { content?: string } }[] })?.choices?.[0]?.delta?.content ?? "";

/**
 * Stream a live reply from the provider using the user's own key.
 * Keys live in localStorage and go directly from browser to provider.
 */
export async function streamLive(
  model: ModelInfo,
  key: string,
  history: ChatTurn[],
  systemPrompt: string,
  temperature: number,
  onDelta: (fullText: string) => void,
  signal: AbortSignal,
): Promise<string> {
  const messages = [
    ...(systemPrompt ? [{ role: "system", content: systemPrompt }] : []),
    ...history,
  ];

  if (model.provider === "Groq" || model.provider === "OpenAI" || model.provider === "Mistral") {
    const base = model.provider === "Groq" ? "https://api.groq.com/openai/v1"
      : model.provider === "Mistral" ? "https://api.mistral.ai/v1"
      : "https://api.openai.com/v1";
    const res = await fetch(`${base}/chat/completions`, {
      method: "POST", signal,
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
      body: JSON.stringify({ model: model.apiModel, messages, temperature, stream: true }),
    });
    if (!res.ok) throw new Error(`${model.provider} replied ${res.status}: ${(await res.text()).slice(0, 180)}`);
    return readSse(res, openAiDelta, onDelta);
  }

  if (model.provider === "Google") {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${model.apiModel}:streamGenerateContent?alt=sse&key=${encodeURIComponent(key)}`;
    const res = await fetch(url, {
      method: "POST", signal,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ...(systemPrompt ? { systemInstruction: { parts: [{ text: systemPrompt }] } } : {}),
        contents: history.map((m) => ({ role: m.role === "assistant" ? "model" : "user", parts: [{ text: m.content }] })),
        generationConfig: { temperature },
      }),
    });
    if (!res.ok) throw new Error(`Gemini replied ${res.status}: ${(await res.text()).slice(0, 180)}`);
    return readSse(res, (j) =>
      (j as { candidates?: { content?: { parts?: { text?: string }[] } }[] })
        ?.candidates?.[0]?.content?.parts?.map((p) => p.text ?? "").join("") ?? "", onDelta);
  }

  // Anthropic
  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST", signal,
    headers: {
      "Content-Type": "application/json",
      "x-api-key": key,
      "anthropic-version": "2023-06-01",
      "anthropic-dangerous-direct-browser-access": "true",
    },
    body: JSON.stringify({
      model: model.apiModel, max_tokens: 2048, temperature, stream: true,
      ...(systemPrompt ? { system: systemPrompt } : {}),
      messages: history,
    }),
  });
  if (!res.ok) throw new Error(`Anthropic replied ${res.status}: ${(await res.text()).slice(0, 180)}`);
  return readSse(res, (j) => {
    const e = j as { type?: string; delta?: { text?: string } };
    return e.type === "content_block_delta" ? e.delta?.text ?? "" : "";
  }, onDelta);
}
