import type { ModelInfo, Persona } from "./data";

/** Rough but consistent token estimate (≈4 chars/token, min 1). */
export const countTokens = (text: string) => Math.max(1, Math.ceil(text.length / 4));

export const costOf = (model: ModelInfo, tokensIn: number, tokensOut: number) =>
  (tokensIn / 1_000_000) * model.priceIn + (tokensOut / 1_000_000) * model.priceOut;

export const fmtCost = (c: number) => (c === 0 ? "$0.00" : c < 0.01 ? `$${c.toFixed(4)}` : `$${c.toFixed(2)}`);
export const fmtCtx = (n: number) => (n >= 1_000_000 ? `${(n / 1_000_000).toFixed(n % 1_000_000 === 0 ? 0 : 2)}M` : `${Math.round(n / 1000)}K`);

/* ---------------- math ---------------- */
function safeEval(expr: string): number | null {
  const cleaned = expr.replace(/,/g, "").replace(/×/g, "*").replace(/÷/g, "/").replace(/\^/g, "**");
  if (!/^[\d\s+\-*/().%*]+$/.test(cleaned) || !/\d/.test(cleaned)) return null;
  try {
    const v = Function(`"use strict"; return (${cleaned})`)() as unknown;
    return typeof v === "number" && Number.isFinite(v) ? v : null;
  } catch { return null; }
}
const num = (n: number) => (Number.isInteger(n) ? n.toLocaleString("en-US") : String(Math.round(n * 10000) / 10000));

function mathAnswer(q: string): string | null {
  const pct = q.match(/([\d,.]+)\s*%\s*of\s*([\d,.]+)/i);
  if (pct) {
    const p = parseFloat(pct[1].replace(/,/g, "")), base = parseFloat(pct[2].replace(/,/g, ""));
    const r = (p / 100) * base;
    return `**${num(p)}% of ${num(base)} = ${num(r)}**\n\n- Working: ${num(base)} × ${num(p / 100)} = ${num(r)}\n- The remaining ${num(100 - p)}% is ${num(base - r)}\n- If that figure repeats monthly, a year of it is ${num(r * 12)}`;
  }
  const sqrt = q.match(/square root of\s*([\d,.]+)/i);
  if (sqrt) { const n = parseFloat(sqrt[1].replace(/,/g, "")); return `**√${num(n)} = ${num(Math.sqrt(n))}**\n\nCheck: ${num(Math.sqrt(n))} × ${num(Math.sqrt(n))} ≈ ${num(n)}.`; }
  const exprMatch = q.match(/(?:what is|calculate|compute|=)?\s*([\d][\d\s,.+\-*/()^%×÷]*[\d)])\s*\??$/i);
  if (exprMatch && /[+\-*/^×÷]/.test(exprMatch[1])) {
    const v = safeEval(exprMatch[1]);
    if (v !== null) return `**${exprMatch[1].trim()} = ${num(v)}**\n\nComputed exactly, not estimated — arithmetic is the one place a model should never improvise.`;
  }
  const conv = q.match(/([\d,.]+)\s*(usd|dollars?)\s*(?:to|in)\s*(pkr|rupees?)/i);
  if (conv) {
    const usd = parseFloat(conv[1].replace(/,/g, "")), rate = 278.4;
    return `**$${num(usd)} ≈ PKR ${num(Math.round(usd * rate))}**\n\nAt an indicative rate of PKR ${rate} per dollar. Check the live interbank rate before invoicing — it moves daily.`;
  }
  return null;
}

/* ---------------- summarize (extractive) ---------------- */
const STOP = new Set("the a an and or but if then else of at by for with about into through after over between out against during without before under around among is are was were be been being have has had do does did will would shall should can could may might must i you he she it we they this that these those as to in on from not no yes so very just also more most other some such only own same than too".split(" "));
export function summarize(text: string, maxSentences = 5): string {
  const sentences = text.replace(/\s+/g, " ").match(/[^.!?۔]+[.!?۔]+/g)?.map((s) => s.trim()).filter((s) => s.length > 25) ?? [];
  if (sentences.length < 3) return "That text is too short to summarise extractively — paste at least a paragraph (3+ sentences) and I will pull out the load-bearing lines.";
  const freq = new Map<string, number>();
  for (const w of text.toLowerCase().match(/[a-z][a-z'-]{2,}/g) ?? []) if (!STOP.has(w)) freq.set(w, (freq.get(w) ?? 0) + 1);
  const scored = sentences.map((s, i) => {
    const words = s.toLowerCase().match(/[a-z][a-z'-]{2,}/g) ?? [];
    const score = words.reduce((a, w) => a + (freq.get(w) ?? 0), 0) / Math.max(6, words.length) + (i === 0 ? 1.2 : 0);
    return { s, i, score };
  });
  const picked = [...scored].sort((a, b) => b.score - a.score).slice(0, Math.min(maxSentences, sentences.length)).sort((a, b) => a.i - b.i);
  const keys = [...freq.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6).map(([w]) => w);
  const wordsIn = text.split(/\s+/).length, wordsOut = picked.reduce((a, p) => a + p.s.split(/\s+/).length, 0);
  return `## Summary (${wordsIn} → ${wordsOut} words, extractive)\n\n${picked.map((p) => `- ${p.s}`).join("\n")}\n\n**Key terms:** ${keys.join(", ")}\n\n> Extractive summary: these are the source's own sentences, ranked by term importance — nothing paraphrased, nothing invented.`;
}

/* ---------------- translate (phrasebook) ---------------- */
const PHRASES: Record<string, Record<string, string>> = {
  urdu: { hello: "السلام علیکم (Assalam-o-Alaikum)", "thank you": "شکریہ (Shukriya)", "how are you": "آپ کیسے ہیں؟ (Aap kaise hain?)", "good morning": "صبح بخیر (Subah bakhair)", "good night": "شب بخیر (Shab bakhair)", please: "براہ کرم (Barah-e-karam)", yes: "جی ہاں (Ji haan)", no: "نہیں (Nahi)", "how much is this": "یہ کتنے کا ہے؟ (Ye kitne ka hai?)", "i love you": "میں آپ سے محبت کرتا ہوں (Main aap se mohabbat karta hoon)", friend: "دوست (Dost)", water: "پانی (Paani)", food: "کھانا (Khana)", house: "گھر (Ghar)", book: "کتاب (Kitaab)", "see you tomorrow": "کل ملتے ہیں (Kal milte hain)", congratulations: "مبارک ہو (Mubarak ho)", "where is the station": "اسٹیشن کہاں ہے؟ (Station kahan hai?)", "i am learning urdu": "میں اردو سیکھ رہا ہوں (Main Urdu seekh raha hoon)" },
  spanish: { hello: "hola", "thank you": "gracias", "how are you": "¿cómo estás?", "good morning": "buenos días", please: "por favor", yes: "sí", no: "no", friend: "amigo", water: "agua", "see you tomorrow": "hasta mañana", congratulations: "felicidades" },
  french: { hello: "bonjour", "thank you": "merci", "how are you": "comment allez-vous ?", "good morning": "bonjour", please: "s'il vous plaît", yes: "oui", no: "non", friend: "ami", water: "eau", "see you tomorrow": "à demain", congratulations: "félicitations" },
  german: { hello: "hallo", "thank you": "danke", "how are you": "wie geht es dir?", "good morning": "guten Morgen", please: "bitte", yes: "ja", no: "nein", friend: "Freund", water: "Wasser", "see you tomorrow": "bis morgen", congratulations: "Glückwunsch" },
};
function translateAnswer(q: string): string | null {
  const m = q.match(/translate\s+["“']?(.+?)["”']?\s+(?:to|into|in)\s+(urdu|spanish|french|german)/i);
  if (!m) return null;
  const phrase = m[1].trim().toLowerCase().replace(/[?.!]+$/, "");
  const lang = m[2].toLowerCase();
  const hit = PHRASES[lang]?.[phrase];
  if (hit) return `**${m[1].trim()}** → ${lang[0].toUpperCase() + lang.slice(1)}: **${hit}**\n\nDemo phrasebook translation. Add a free Groq or Gemini key in Settings → Keys and translations become fully live.`;
  const known = Object.keys(PHRASES[lang] ?? {}).slice(0, 8).join(", ");
  return `My offline demo phrasebook does not carry “${m[1].trim()}” yet. It does know: ${known}…\n\nAdd a free **Groq** or **Gemini** key (Settings → Keys, no card needed) and I will translate anything, live.`;
}

/* ---------------- code ---------------- */
const CODE_TEMPLATES: { match: RegExp; lang: string; title: string; code: string; notes: string[] }[] = [
  { match: /debounce/i, lang: "typescript", title: "Typed debounce with cancel", code: `export function debounce<A extends unknown[]>(\n  fn: (...args: A) => void,\n  wait = 300,\n) {\n  let timer: ReturnType<typeof setTimeout> | undefined;\n  const debounced = (...args: A) => {\n    clearTimeout(timer);\n    timer = setTimeout(() => fn(...args), wait);\n  };\n  debounced.cancel = () => clearTimeout(timer);\n  return debounced;\n}`, notes: ["Generic `A` preserves the wrapped signature — no `any` leaks.", "Call `cancel()` on unmount so the timer never fires into a dead component."] },
  { match: /fibonacci/i, lang: "python", title: "Fibonacci, memoised", code: `from functools import lru_cache\n\n@lru_cache(maxsize=None)\ndef fib(n: int) -> int:\n    if n < 2:\n        return n\n    return fib(n - 1) + fib(n - 2)\n\nprint([fib(i) for i in range(12)])\n# [0, 1, 1, 2, 3, 5, 8, 13, 21, 34, 55, 89]`, notes: ["`lru_cache` turns exponential recursion into linear time.", "For n > 10,000 use iteration — recursion depth will bite first."] },
  { match: /palindrome/i, lang: "python", title: "Palindrome check", code: `def is_palindrome(text: str) -> bool:\n    cleaned = "".join(c.lower() for c in text if c.isalnum())\n    return cleaned == cleaned[::-1]\n\nassert is_palindrome("A man, a plan, a canal: Panama")`, notes: ["Strips punctuation and case before comparing.", "Two-pointer version avoids building the reversed string for huge inputs."] },
  { match: /(fetch|api call|http request)/i, lang: "typescript", title: "Fetch with timeout + retry", code: `async function fetchJson<T>(url: string, retries = 2): Promise<T> {\n  for (let attempt = 0; ; attempt++) {\n    try {\n      const res = await fetch(url, { signal: AbortSignal.timeout(8000) });\n      if (!res.ok) throw new Error(\`HTTP \${res.status}\`);\n      return (await res.json()) as T;\n    } catch (err) {\n      if (attempt >= retries) throw err;\n      await new Promise((r) => setTimeout(r, 400 * 2 ** attempt));\n    }\n  }\n}`, notes: ["Exponential backoff: 400ms, then 800ms — polite to struggling servers.", "`AbortSignal.timeout` is supported in all modern browsers and Node 18+."] },
  { match: /(sort|quicksort)/i, lang: "python", title: "Quicksort, readable edition", code: `def quicksort(items: list[int]) -> list[int]:\n    if len(items) < 2:\n        return items\n    pivot = items[len(items) // 2]\n    left = [x for x in items if x < pivot]\n    mid = [x for x in items if x == pivot]\n    right = [x for x in items if x > pivot]\n    return quicksort(left) + mid + quicksort(right)`, notes: ["Middle pivot avoids the sorted-input worst case.", "In production, just use `sorted()` — Timsort beats hand-rolled code."] },
  { match: /(sql|query|join)/i, lang: "sql", title: "Top customers by revenue", code: `SELECT c.name,\n       COUNT(o.id)        AS orders,\n       SUM(o.total_cents) / 100.0 AS revenue_usd\nFROM customers c\nJOIN orders o ON o.customer_id = c.id\nWHERE o.created_at >= now() - interval '90 days'\nGROUP BY c.name\nORDER BY revenue_usd DESC\nLIMIT 10;`, notes: ["Money in cents, divided at display time — never floats in storage.", "Index `orders(customer_id, created_at)` to keep this fast."] },
  { match: /(flutter|dart|widget)/i, lang: "dart", title: "Debounced search field (Flutter)", code: `class SearchField extends StatefulWidget {\n  const SearchField({super.key, required this.onSearch});\n  final ValueChanged<String> onSearch;\n  @override\n  State<SearchField> createState() => _SearchFieldState();\n}\n\nclass _SearchFieldState extends State<SearchField> {\n  Timer? _timer;\n  @override\n  void dispose() { _timer?.cancel(); super.dispose(); }\n  @override\n  Widget build(BuildContext context) => TextField(\n        decoration: const InputDecoration(hintText: 'Search…'),\n        onChanged: (v) {\n          _timer?.cancel();\n          _timer = Timer(const Duration(milliseconds: 350),\n              () => widget.onSearch(v));\n        },\n      );\n}`, notes: ["Cancelling in `dispose` prevents setState-after-dispose crashes.", "350ms feels instant but cuts API calls by roughly 80%."] },
  { match: /(react component|useeffect|hook)/i, lang: "tsx", title: "useLocalStorage hook", code: `import { useEffect, useState } from "react";\n\nexport function useLocalStorage<T>(key: string, initial: T) {\n  const [value, setValue] = useState<T>(() => {\n    try {\n      const raw = localStorage.getItem(key);\n      return raw ? (JSON.parse(raw) as T) : initial;\n    } catch { return initial; }\n  });\n  useEffect(() => {\n    try { localStorage.setItem(key, JSON.stringify(value)); } catch {}\n  }, [key, value]);\n  return [value, setValue] as const;\n}`, notes: ["Lazy initialiser reads storage once, not on every render.", "Wrap in try/catch — private-mode Safari throws on write."] },
];
function codeAnswer(q: string): string | null {
  const wantsCode = /\b(write|code|function|implement|script|query|component|hook|regex)\b/i.test(q);
  if (!wantsCode) return null;
  const t = CODE_TEMPLATES.find((c) => c.match.test(q));
  if (t) return `## ${t.title}\n\n\`\`\`${t.lang}\n${t.code}\n\`\`\`\n\n**Why it is written this way**\n${t.notes.map((n) => `- ${n}`).join("\n")}\n\nWant tests, a different language, or this adapted to your codebase? Say the word.`;
  const lang = (q.match(/\b(python|typescript|javascript|dart|flutter|sql|go|rust|java|kotlin|swift)\b/i)?.[1] ?? "typescript").toLowerCase();
  return `Here is a clean starting scaffold in **${lang}** — tell me the exact inputs/outputs and I will tailor it:\n\n\`\`\`${lang === "flutter" ? "dart" : lang}\n// 1. Parse and validate inputs at the boundary\n// 2. Keep the core logic pure (no I/O) so it is trivially testable\n// 3. Handle the empty / error case explicitly, never silently\n// 4. Return a typed result; let the caller decide how to present it\n\`\`\`\n\n**Checklist before shipping**\n- Edge cases: empty input, huge input, duplicate input\n- One unit test per branch, named after the behaviour\n- Log failures with context, not just the error message`;
}

/* ---------------- explain / list / write ---------------- */
function topicOf(q: string): string {
  return q.replace(/^(please\s+)?(explain|what is|what are|how does|how do|why does|why do|describe|tell me about)\s+/i, "").replace(/\?+$/, "").trim() || q.trim();
}
function explainAnswer(q: string, detailed: boolean): string {
  const topic = topicOf(q);
  const cap = topic.charAt(0).toUpperCase() + topic.slice(1);
  const base = `## ${cap} — the short version\n\n${cap} is best understood as a system with three parts: **inputs** it accepts, a **mechanism** that transforms them, and **outputs** you can measure. Most confusion comes from mixing up the mechanism with the marketing around it.\n\n## How it actually works\n1. **Start from the constraint.** Every design choice in ${topic} is a trade-off against cost, latency, or accuracy — name which one you are optimising.\n2. **Follow one example end to end.** A single concrete trace teaches more than ten definitions.\n3. **Find the failure mode.** Ask “what breaks first at 10× scale?” — the answer is usually the real architecture.\n\n## A concrete way to learn it\n- Build the smallest possible version this week (an afternoon, not a month).\n- Measure one number before and after each change.\n- Write down what surprised you; surprises are where the learning lives.`;
  if (!detailed) return base + `\n\nWant the deep version with examples and pitfalls? Ask for “the long explanation”.`;
  return base + `\n\n## Common pitfalls\n| Pitfall | Why it hurts | Fix |\n|---|---|---|\n| Copying a tutorial's defaults | Defaults encode someone else's constraints | Re-derive from your own numbers |\n| Optimising before measuring | You polish the wrong bottleneck | Profile first, always |\n| No failure budget | First outage becomes a crisis | Decide acceptable error up front |\n\n## The one-sentence takeaway\n> ${cap} rewards people who measure honestly and iterate in small steps — everything else is decoration.\n\nShall I turn this into a study plan, a comparison table, or working code?`;
}
function listAnswer(q: string): string | null {
  if (!/\b(ideas?|list|ways to|tips|suggestions?|brainstorm)\b/i.test(q)) return null;
  const topic = topicOf(q.replace(/^(give me|list|brainstorm|suggest)\s+/i, ""));
  const items = [
    ["Start embarrassingly small", `A one-evening version of ${topic} that real people can touch beats a perfect plan in a drawer.`],
    ["Borrow an audience", "Post progress where your people already gather; distribution is half the product."],
    ["Charge or commit early", "A waitlist with a price, or a friend with a deadline — commitment reveals truth."],
    ["Automate the boring 20%", "The repetitive slice eats the week; script it before it scales."],
    ["Measure one number weekly", "Pick the metric that would embarrass you if it flatlined, and watch only that."],
    ["Ship the story, not just the thing", "People share narratives. Document decisions, dead ends and numbers."],
    ["Set a kill criterion", "Decide now what result would make you stop — sunk cost is not a strategy."],
  ];
  return `## ${items.length} angles on ${topic}\n\n${items.map(([t, d], i) => `${i + 1}. **${t}.** ${d}`).join("\n")}\n\nWant me to expand any of these into a plan with dates and costs?`;
}
function writeAnswer(q: string): string | null {
  if (!/\b(write|draft|compose)\b.*\b(email|letter|message|cover letter|proposal|post)\b/i.test(q)) return null;
  const about = q.replace(/.*\b(?:about|for|to)\b\s*/i, "").replace(/[?.!]+$/, "").trim();
  return `Here is a draft you can send as-is — adjust the bracketed parts:\n\n> Subject: ${about ? about.charAt(0).toUpperCase() + about.slice(1) : "A quick introduction"}\n>\n> Assalam-o-Alaikum [Name],\n>\n> I am writing about ${about || "an opportunity I believe fits your team"}. In short: I build production software end to end, I ship on schedule, and I can show live work rather than promises.\n>\n> Would a 15-minute call this week suit you? I will bring specifics, not slides.\n>\n> Warm regards,\n> [Your name]\n\n**Why it works:** one ask, one proof point, under 90 words. Busy people reply to short emails.`;
}

/* ---------------- persona flavour ---------------- */
function personaWrap(persona: Persona | null, body: string, q: string): string {
  if (!persona) return body;
  switch (persona.style) {
    case "urdu":
      return `Bohat khoob sawal! (بہت خوب سوال — excellent question.)\n\n${body}\n\n---\n**Aaj ka lafz (word of the day):** کوشش — *koshish* — effort. Har roz thodi koshish, aur Urdu aap ki ho jayegi. Practice: reply using “koshish” in a sentence.`;
    case "reviewer":
      return `${body}\n\n---\n**Review checklist**\n- [ ] Edge cases named, not assumed\n- [ ] Smallest safe change identified\n- [ ] Test added for the behaviour changed`;
    case "grant":
      return `${body}\n\n---\n**Funder's lens:** quantify the denominator, name the measurable outcome, and state the cost per beneficiary. That trio wins grants.`;
    case "coach":
      return `${body}\n\n---\n**Your turn:** give me your answer in STAR format (Situation, Task, Action, Result) — I will score it out of 10 and sharpen the weakest part.`;
    case "chef":
      return `${body}\n\n---\n**From my kitchen notebook:** taste before salting, rest anything roasted for 5 minutes, and a squeeze of lemon fixes more dishes than any spice.`;
    case "archivist":
      return `${body}\n\n---\n*Archivist's note: the above separates what is established from what is inferred. Where evidence is thin, I have said so rather than filling gaps.*`;
    default:
      return body;
  }
}

/**
 * Demo answer engine. `detail` 0..1 derived from model quality so compare
 * mode genuinely differs between models. Temperature adds small variation.
 */
export function demoAnswer(prompt: string, model: ModelInfo, persona: Persona | null, attachment?: string): string {
  const q = prompt.trim();
  const detailed = model.quality >= 90;
  let body: string | null = null;

  if (attachment && /\b(summar|summary|tldr|key points)\b/i.test(q)) body = summarize(attachment);
  if (!body && q.length > 600 && /\b(summar|summary|tldr)\b/i.test(q)) body = summarize(q.replace(/summar\w*[:\s]*/i, ""));
  if (!body) body = mathAnswer(q);
  if (!body) body = translateAnswer(q);
  if (!body) body = codeAnswer(q);
  if (!body) body = writeAnswer(q);
  if (!body) body = listAnswer(q);
  if (!body && /\b(summar|summary|tldr)\b/i.test(q)) body = "Paste the text right after your request (or attach a .txt/.md file with the paperclip) and I will summarise it extractively — the source's own key sentences, ranked, with key terms. Try it with any article or meeting notes.";
  if (!body && /^(hi|hello|hey|salam|assalam)/i.test(q)) body = `Wa alaikum assalam, and welcome to the salon. I am running in **demo mode** right now — no API key needed — but I can still do real work:\n\n- **Maths** — try “what is 15% of 2400”\n- **Code** — try “write a debounce in TypeScript”\n- **Summaries** — paste a long text and ask for a summary\n- **Translation** — try “translate thank you to Urdu”\n\nOr switch models above and turn on **Compare** to watch two models answer side by side. Add a free Groq/Gemini key in Settings for fully live replies.`;
  if (!body) body = explainAnswer(q, detailed);

  if (attachment && !/\b(summar|summary|tldr|key points)\b/i.test(q)) {
    const words = attachment.split(/\s+/).length;
    body += `\n\n*Attached context noted: ${words.toLocaleString()} words. Ask me to summarise it, extract action items, or answer questions against it.*`;
  }
  // Faster/cheaper models answer a touch more tersely in compare mode.
  if (model.speed >= 95 && body.length > 900) body = body.split("\n\n").slice(0, 4).join("\n\n") + "\n\n*(Concise cut — switch to a flagship model for the full treatment.)*";
  return personaWrap(persona, body, q);
}
