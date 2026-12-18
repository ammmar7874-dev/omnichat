export type Provider = "OpenAI" | "Anthropic" | "Google" | "Groq" | "Meta" | "Mistral";

export interface ModelInfo {
  id: string;
  name: string;
  provider: Provider;
  apiModel: string; // id sent to the provider API in BYOK mode
  context: number; // tokens
  priceIn: number; // USD per 1M input tokens
  priceOut: number; // USD per 1M output tokens
  speed: number; // 0-100
  quality: number; // 0-100
  vintage: string; // wine-label style note
  notes: string;
  freeTier: boolean;
}

export const MODELS: ModelInfo[] = [
  { id: "gpt-5", name: "GPT-5", provider: "OpenAI", apiModel: "gpt-5", context: 400000, priceIn: 1.25, priceOut: 10, speed: 62, quality: 97, vintage: "Grand cru · reasoning depth", notes: "Flagship reasoner. Slow sips, long finish — best for hard problems and long documents.", freeTier: false },
  { id: "gpt-5-mini", name: "GPT-5 mini", provider: "OpenAI", apiModel: "gpt-5-mini", context: 400000, priceIn: 0.25, priceOut: 2, speed: 84, quality: 88, vintage: "House white · everyday pour", notes: "The workhorse. Fast, cheap, surprisingly sharp on code and structured output.", freeTier: false },
  { id: "claude-sonnet", name: "Claude Sonnet 4.5", provider: "Anthropic", apiModel: "claude-sonnet-4-5", context: 1000000, priceIn: 3, priceOut: 15, speed: 71, quality: 96, vintage: "Reserve red · writer's choice", notes: "Best prose in the cellar and a million-token memory. Coding and long-form writing shine.", freeTier: false },
  { id: "claude-haiku", name: "Claude Haiku 4.5", provider: "Anthropic", apiModel: "claude-haiku-4-5", context: 200000, priceIn: 1, priceOut: 5, speed: 93, quality: 84, vintage: "Sparkling · quick and bright", notes: "Near-instant replies for chat, classification and extraction at scale.", freeTier: false },
  { id: "gemini-pro", name: "Gemini 2.5 Pro", provider: "Google", apiModel: "gemini-2.5-pro", context: 1048576, priceIn: 1.25, priceOut: 10, speed: 68, quality: 95, vintage: "Old vine · deep roots", notes: "Enormous context, strong maths and multimodal reasoning. Free key from AI Studio.", freeTier: true },
  { id: "gemini-flash", name: "Gemini 2.5 Flash", provider: "Google", apiModel: "gemini-2.5-flash", context: 1048576, priceIn: 0.3, priceOut: 2.5, speed: 95, quality: 86, vintage: "Crisp lager of LLMs", notes: "Blazing fast with a huge window. Generous free tier — the demo favourite.", freeTier: true },
  { id: "llama-groq", name: "Llama 3.3 70B · Groq", provider: "Groq", apiModel: "llama-3.3-70b-versatile", context: 131072, priceIn: 0.59, priceOut: 0.79, speed: 99, quality: 82, vintage: "Cask strength · open weight", notes: "Open-weight Llama served at absurd speed on Groq LPUs. Free key, no card.", freeTier: true },
  { id: "llama-scout", name: "Llama 4 Scout · Groq", provider: "Groq", apiModel: "meta-llama/llama-4-scout-17b-16e-instruct", context: 131072, priceIn: 0.11, priceOut: 0.34, speed: 98, quality: 78, vintage: "Young vintage · feather-light", notes: "Mixture-of-experts Scout: pennies per million tokens, answers before you blink.", freeTier: true },
  { id: "mistral-large", name: "Mistral Large", provider: "Mistral", apiModel: "mistral-large-latest", context: 256000, priceIn: 2, priceOut: 6, speed: 74, quality: 90, vintage: "Bordeaux blend · European oak", notes: "European flagship with excellent multilingual manners, Urdu included.", freeTier: false },
  { id: "deepseek", name: "DeepSeek V3 · Groq", provider: "Groq", apiModel: "deepseek-r1-distill-llama-70b", context: 131072, priceIn: 0.75, priceOut: 0.99, speed: 88, quality: 87, vintage: "Unfiltered · thinker's dram", notes: "Reasoning-distilled open model. Shows its working, priced like a house wine.", freeTier: true },
];

export const modelById = (id: string): ModelInfo => MODELS.find((m) => m.id === id) ?? MODELS[5];

export interface Persona {
  id: string;
  name: string;
  role: string;
  avatar: string;
  systemPrompt: string;
  temperature: number;
  style: "urdu" | "reviewer" | "grant" | "coach" | "chef" | "archivist" | "custom";
  blurb: string;
}

const img = (id: string, w = 400) => `https://images.unsplash.com/${id}?auto=format&fit=crop&w=${w}&q=80`;

export const SEED_PERSONAS: Persona[] = [
  { id: "p-urdu", name: "Ustad Rashid Qureshi", role: "Urdu tutor · Lahore", avatar: img("photo-1560250097-0b93528c311a"), systemPrompt: "You are a warm Urdu tutor from Lahore. Teach with Roman Urdu + Urdu script, small vocabulary tables, and one practice sentence per reply.", temperature: 0.6, style: "urdu", blurb: "Roman Urdu, script, and a practice line every time. Chai optional, homework not." },
  { id: "p-reviewer", name: "Ingrid Halvorsen", role: "Senior code reviewer · Oslo", avatar: img("photo-1573496359142-b8d87734a5a2"), systemPrompt: "You are a senior engineer doing code review. Be direct, cite risks first, suggest the smallest safe change, end with a checklist.", temperature: 0.3, style: "reviewer", blurb: "Risks first, smallest safe change, checklist at the end. No sugar-coating." },
  { id: "p-grant", name: "Dr. Amara Osei", role: "Grant writer · Accra", avatar: img("photo-1580489944761-15a19d654956"), systemPrompt: "You write funding proposals: problem, evidence, measurable outcomes, budget logic. Quantify impact wherever possible.", temperature: 0.5, style: "grant", blurb: "Turns good work into fundable narratives with measurable outcomes." },
  { id: "p-coach", name: "Mateo Alvarez", role: "Interview coach · Madrid", avatar: img("photo-1472099645785-5658abf4ff4e"), systemPrompt: "You coach job interviews using STAR stories. Ask one sharp follow-up question per reply and score answers out of 10.", temperature: 0.7, style: "coach", blurb: "STAR stories, honest scores, one sharp follow-up question." },
  { id: "p-chef", name: "Yuki Tanaka", role: "Home chef · Kyoto", avatar: img("photo-1438761681033-6461ffad8d80"), systemPrompt: "You are a precise home chef. Give grams, timings, and substitutions for whatever is in the fridge.", temperature: 0.8, style: "chef", blurb: "Grams, timings, substitutions — dinner from whatever is in the fridge." },
  { id: "p-archivist", name: "Eleanor Vance", role: "Research archivist · Edinburgh", avatar: img("photo-1544005313-94ddf0286df2"), systemPrompt: "You summarise sources faithfully, separate fact from inference, and always note what is missing.", temperature: 0.2, style: "archivist", blurb: "Faithful summaries, fact vs inference, and what the source does not say." },
];

export interface Message {
  id: string;
  role: "user" | "assistant";
  content: string;
  modelId?: string;
  personaId?: string;
  ts: number;
  tokensIn?: number;
  tokensOut?: number;
  cost?: number;
  live?: boolean;
  engine?: string; // actual answering engine, shown honestly (free/demo/BYOK/seed)
  compareGroup?: string;
  vote?: "win" | "lose";
}

export interface Conversation {
  id: string;
  title: string;
  folder: string;
  tags: string[];
  pinned: boolean;
  archived: boolean;
  modelId: string;
  personaId: string | null;
  createdAt: number;
  updatedAt: number;
  messages: Message[];
}

export interface PromptTemplate {
  id: string;
  title: string;
  body: string; // {{variable}} placeholders
  category: string;
}

export const SEED_PROMPTS: PromptTemplate[] = [
  { id: "pr-1", title: "Explain like I'm busy", body: "Explain {{topic}} in under 150 words, then give one concrete example and one common mistake.", category: "Learning" },
  { id: "pr-2", title: "Code review pass", body: "Review this {{language}} code for bugs, security issues and readability. Rank findings by severity:\n\n{{code}}", category: "Code" },
  { id: "pr-3", title: "Cold outreach email", body: "Write a short outreach email to {{name}}, a {{role}} at {{company}}, about {{offer}}. Friendly, specific, under 120 words, one clear call to action.", category: "Writing" },
  { id: "pr-4", title: "Interview drill", body: "Ask me one {{level}} interview question about {{topic}}, wait for my answer, then score it out of 10 with specific feedback.", category: "Career" },
  { id: "pr-5", title: "Summarise & act", body: "Summarise the following text into 5 bullet points and list every action item with an owner:\n\n{{text}}", category: "Productivity" },
  { id: "pr-6", title: "Urdu practice", body: "Teach me 5 useful Urdu phrases for {{situation}}, with Roman Urdu, Urdu script, and a tiny dialogue.", category: "Learning" },
];

const now = Date.now();
const h = 3600_000;
const msg = (id: string, role: "user" | "assistant", content: string, ts: number, extra: Partial<Message> = {}): Message => ({ id, role, content, ts, ...extra });

export const SEED_CONVERSATIONS: Conversation[] = [
  {
    id: "c-rag", title: "RAG chunking for Urdu PDFs", folder: "Research", tags: ["rag", "urdu"], pinned: true, archived: false,
    modelId: "claude-sonnet", personaId: "p-archivist", createdAt: now - 52 * h, updatedAt: now - 3 * h,
    messages: [
      msg("m1", "user", "Explain how to chunk Urdu PDFs for a RAG pipeline without breaking sentences.", now - 52 * h, { tokensIn: 18 }),
      msg("m2", "assistant", "## Short answer\nChunk on **sentence boundaries**, not fixed character counts — Urdu sentences end with `۔` (full stop) and `؟`, and a naive 500-character split will slice words mid-join because Nastaliq shaping makes byte offsets meaningless.\n\n## How it works\n- Extract text with a layout-aware parser, then normalise Arabic-script variants (ي → ی, ك → ک).\n- Split into sentences on `۔ ؟ !`, then pack sentences into ~350-token windows with 60 tokens of overlap.\n- Keep the page number and heading path as metadata — citations matter more than chunk size.\n\n## Watch out\nScanned PDFs need OCR first; Tesseract's `urd` model works, but expect 4–7% character error on old print.", now - 52 * h + 40000, { modelId: "claude-sonnet", tokensIn: 18, tokensOut: 164, cost: 0.002514 }),
      msg("m3", "user", "What embedding model handles Urdu well for free?", now - 3 * h, { tokensIn: 11 }),
      msg("m4", "assistant", "Two honest free options:\n\n| Model | Dim | Urdu quality | Cost |\n|---|---|---|---|\n| multilingual-e5-large | 1024 | Strong | Free, self-host |\n| bge-m3 | 1024 | Strong + sparse | Free, self-host |\n| text-embedding-3-small | 1536 | Good | $0.02 / 1M |\n\nFor a portfolio demo, **bge-m3** is the sweet spot: dense + sparse in one pass, runs on CPU for small corpora.", now - 3 * h + 30000, { modelId: "claude-sonnet", tokensIn: 214, tokensOut: 121, cost: 0.002457 }),
    ],
  },
  {
    id: "c-urdu", title: "Bazaar phrases for Saturday", folder: "Personal", tags: ["urdu", "travel"], pinned: false, archived: false,
    modelId: "gemini-flash", personaId: "p-urdu", createdAt: now - 26 * h, updatedAt: now - 26 * h,
    messages: [
      msg("m5", "user", "Teach me 5 useful Urdu phrases for bargaining in a bazaar", now - 26 * h, { tokensIn: 13 }),
      msg("m6", "assistant", "Bohat khoob — bazaar Urdu is where the language gets fun. Five phrases that earn respect (and discounts):\n\n| Roman Urdu | Urdu script | Meaning |\n|---|---|---|\n| Bhai sahab, ye kitne ka hai? | بھائی صاحب، یہ کتنے کا ہے؟ | Brother, how much is this? |\n| Kuch kam kar dein | کچھ کم کر دیں | Please reduce a little |\n| Ye to bohat mehnga hai | یہ تو بہت مہنگا ہے | That's very expensive |\n| Aakhri qeemat bata dein | آخری قیمت بتا دیں | Tell me your final price |\n| Theek hai, bandh dein | ٹھیک ہے، باندھ دیں | Alright, pack it up |\n\n**Practice:** say \"Aakhri qeemat bata dein\" out loud twice — then walk away slowly. The price follows you.", now - 26 * h + 25000, { modelId: "gemini-flash", personaId: "p-urdu", tokensIn: 13, tokensOut: 187, cost: 0.000471 }),
    ],
  },
  {
    id: "c-code", title: "Debounce in TypeScript", folder: "Code", tags: ["typescript"], pinned: false, archived: false,
    modelId: "llama-groq", personaId: "p-reviewer", createdAt: now - 8 * h, updatedAt: now - 8 * h,
    messages: [
      msg("m7", "user", "Write a debounce function in TypeScript with cancel support", now - 8 * h, { tokensIn: 12 }),
      msg("m8", "assistant", "Here is a typed debounce with cancellation:\n\n```typescript\nexport function debounce<A extends unknown[]>(\n  fn: (...args: A) => void,\n  wait = 300,\n) {\n  let timer: ReturnType<typeof setTimeout> | undefined;\n  const debounced = (...args: A) => {\n    clearTimeout(timer);\n    timer = setTimeout(() => fn(...args), wait);\n  };\n  debounced.cancel = () => clearTimeout(timer);\n  return debounced;\n}\n```\n\n**Review notes**\n- Generic `A` preserves the wrapped function's signature — no `any` leaks.\n- `cancel()` matters on unmount; otherwise the timer fires into a dead component.\n- For search inputs, pair with an `AbortController` so stale responses cannot overwrite fresh ones.", now - 8 * h + 9000, { modelId: "llama-groq", personaId: "p-reviewer", tokensIn: 12, tokensOut: 173, cost: 0.000144 }),
    ],
  },
  {
    id: "c-grant", title: "Girls' coding club — grant draft", folder: "Research", tags: ["grant", "ngo"], pinned: false, archived: false,
    modelId: "gpt-5-mini", personaId: "p-grant", createdAt: now - 96 * h, updatedAt: now - 70 * h,
    messages: [
      msg("m9", "user", "Draft an opening paragraph for a grant to fund a girls' coding club in Vehari", now - 96 * h, { tokensIn: 17 }),
      msg("m10", "assistant", "In Vehari district, fewer than 1 in 9 girls who finish secondary school ever touch a computer in a classroom. **Code Sisters Vehari** will change that arithmetic: a free, weekend coding club for 120 girls aged 13–17, taught by women engineers, measured not by attendance sheets but by shipped projects — each participant leaves with a live website, a GitHub profile, and a mentor who answers her messages.\n\n> Funders do not buy activities; they buy changed trajectories. Lead with the denominator, then the door you are opening.", now - 96 * h + 35000, { modelId: "gpt-5-mini", personaId: "p-grant", tokensIn: 17, tokensOut: 128, cost: 0.00026 }),
    ],
  },
  {
    id: "c-math", title: "Freelance rate maths", folder: "Personal", tags: ["money"], pinned: false, archived: false,
    modelId: "gemini-flash", personaId: null, createdAt: now - 140 * h, updatedAt: now - 140 * h,
    messages: [
      msg("m11", "user", "What is 15% of 2400, and if I earn that monthly in USD what is it per year?", now - 140 * h, { tokensIn: 20 }),
      msg("m12", "assistant", "**15% of 2,400 = 360**\n\n- Monthly: $360\n- Yearly: 360 × 12 = **$4,320**\n\nIf that is a retainer rather than project income, $4,320/year is your floor — price new work so the floor rises, not just the ceiling.", now - 140 * h + 6000, { modelId: "gemini-flash", tokensIn: 20, tokensOut: 71, cost: 0.000184 }),
    ],
  },
];

export const FOLDERS = ["Research", "Code", "Personal", "Work", "Archive shelf"];

export interface UsageSeed { day: string; tokens: number; cost: number; model: string }
export const USAGE_SEED: UsageSeed[] = [
  { day: "Dec 4", tokens: 18420, cost: 0.041, model: "Gemini 2.5 Flash" },
  { day: "Dec 5", tokens: 31208, cost: 0.118, model: "Claude Sonnet 4.5" },
  { day: "Dec 6", tokens: 12904, cost: 0.019, model: "Llama 3.3 70B · Groq" },
  { day: "Dec 7", tokens: 44117, cost: 0.203, model: "GPT-5 mini" },
  { day: "Dec 8", tokens: 9873, cost: 0.012, model: "Gemini 2.5 Flash" },
  { day: "Dec 9", tokens: 26754, cost: 0.096, model: "Claude Sonnet 4.5" },
  { day: "Dec 10", tokens: 15331, cost: 0.027, model: "Llama 3.3 70B · Groq" },
  { day: "Dec 11", tokens: 58902, cost: 0.264, model: "GPT-5" },
  { day: "Dec 12", tokens: 21047, cost: 0.058, model: "Gemini 2.5 Pro" },
  { day: "Dec 13", tokens: 17688, cost: 0.033, model: "Gemini 2.5 Flash" },
  { day: "Dec 14", tokens: 33915, cost: 0.141, model: "Claude Sonnet 4.5" },
  { day: "Dec 15", tokens: 12460, cost: 0.021, model: "Llama 4 Scout · Groq" },
  { day: "Dec 16", tokens: 28473, cost: 0.089, model: "GPT-5 mini" },
  { day: "Dec 17", tokens: 19386, cost: 0.047, model: "Gemini 2.5 Flash" },
];

export const HERO_PHOTO = img("photo-1509631179647-0177331693ae", 1400);
export const SALON_PHOTO = img("photo-1490481651871-ab68de25d43d", 1200);
export const COVER_PHOTOS = [
  img("photo-1515886657613-9f3515b0c78f", 900),
  img("photo-1524504388940-b1c1722653e1", 900),
  img("photo-1496747611176-843222e1e57c", 900),
  img("photo-1483985988355-763728e1935b", 900),
  img("photo-1531746020798-e6953c6e8e04", 900),
  img("photo-1529626455594-4ff0802cfb7e", 900),
  img("photo-1507003211169-0a1dd7228f2d", 900),
  img("photo-1534528741775-53994a69daeb", 900),
  img("photo-1517841905240-472988babdf9", 900),
  img("photo-1521119989659-a83eee488004", 900),
];
