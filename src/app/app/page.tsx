"use client";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Markdown from "@/components/Markdown";
import {
  MODELS, SEED_CONVERSATIONS, SEED_PERSONAS, SEED_PROMPTS, USAGE_SEED, FOLDERS, modelById,
  type Conversation, type Message, type Persona, type PromptTemplate,
} from "@/lib/data";
import { demoAnswer, countTokens, costOf, fmtCost, fmtCtx } from "@/lib/engine";
import { streamLive, KEY_PROVIDERS } from "@/lib/byok";
import { askFreeAi, testFreeAi, FREE_ENGINE_LABEL } from "@/lib/free";

type View = "chat" | "models" | "personas" | "prompts" | "usage" | "settings";
interface Settings { density: "comfortable" | "compact"; enterToSend: boolean; defaultModel: string; engineMode: "free" | "byok" | "demo" }
interface Toast { id: string; text: string; undo?: () => void }
interface Store { conversations: Conversation[]; personas: Persona[]; prompts: PromptTemplate[]; settings: Settings; keys: Record<string, string> }

const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
const timeFmt = (ts: number) => new Date(ts).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
const dayFmt = (ts: number) => new Date(ts).toLocaleDateString([], { month: "short", day: "numeric" });

function download(name: string, content: string, type = "text/plain") {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const a = document.createElement("a"); a.href = url; a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 800);
}
const convToMd = (c: Conversation) =>
  `# ${c.title}\n\n_Model: ${modelById(c.modelId).name} · Exported from OmniChat ${new Date().toLocaleDateString()}_\n\n` +
  c.messages.map((m) => `## ${m.role === "user" ? "You" : modelById(m.modelId ?? c.modelId).name} · ${dayFmt(m.ts)} ${timeFmt(m.ts)}\n\n${m.content}`).join("\n\n---\n\n");

export default function Workspace() {
  const [store, setStore] = useState<Store | null>(null);
  const [view, setView] = useState<View>("chat");
  const [activeId, setActiveId] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [composer, setComposer] = useState("");
  const [compareOn, setCompareOn] = useState(false);
  const [compareModelId, setCompareModelId] = useState("claude-sonnet");
  const [attachment, setAttachment] = useState<{ name: string; text: string } | null>(null);
  const [streaming, setStreaming] = useState<Record<string, string>>({});
  const [isGenerating, setIsGenerating] = useState(false);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [paletteQ, setPaletteQ] = useState("");
  const [personaDraft, setPersonaDraft] = useState<Persona | null>(null);
  const [convSettings, setConvSettings] = useState(false);
  const [promptUse, setPromptUse] = useState<PromptTemplate | null>(null);
  const [promptVars, setPromptVars] = useState<Record<string, string>>({});
  const [editingId, setEditingId] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const importRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    try {
      const raw = localStorage.getItem("omnichat-v1");
      if (raw) {
        const parsed = JSON.parse(raw) as Store;
        parsed.settings = Object.assign({ density: "comfortable", enterToSend: true, defaultModel: "gemini-flash", engineMode: "free" } as Settings, parsed.settings);
        setStore(parsed);
        setActiveId(parsed.conversations.find((c) => !c.archived)?.id ?? null);
        return;
      }
    } catch { /* fresh seed below */ }
    const fresh: Store = {
      conversations: SEED_CONVERSATIONS, personas: SEED_PERSONAS, prompts: SEED_PROMPTS,
      settings: { density: "comfortable", enterToSend: true, defaultModel: "gemini-flash", engineMode: "free" }, keys: {},
    };
    setStore(fresh);
    setActiveId(SEED_CONVERSATIONS[0].id);
  }, []);

  useEffect(() => {
    if (store) try { localStorage.setItem("omnichat-v1", JSON.stringify(store)); } catch { /* quota */ }
  }, [store]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") { e.preventDefault(); setPaletteOpen((o) => !o); }
      if (e.key === "Escape") { setPaletteOpen(false); setPersonaDraft(null); setConvSettings(false); setPromptUse(null); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const toast = useCallback((text: string, undo?: () => void) => {
    const id = uid();
    setToasts((t) => [...t, { id, text, undo }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 6000);
  }, []);

  const active = store?.conversations.find((c) => c.id === activeId) ?? null;
  const personaOf = (c: Conversation | null) => store?.personas.find((p) => p.id === c?.personaId) ?? null;

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
  }, [active?.messages.length, streaming, view]);

  const patchConv = useCallback((id: string, patch: Partial<Conversation> | ((c: Conversation) => Partial<Conversation>)) => {
    setStore((s) => s && ({
      ...s,
      conversations: s.conversations.map((c) => c.id === id
        ? { ...c, ...(typeof patch === "function" ? patch(c) : patch), updatedAt: Date.now() } : c),
    }));
  }, []);

  /* ---------- generation ---------- */
  const generate = useCallback(async (
    conv: Conversation, modelId: string, prompt: string, msgId: string,
    history: { role: "user" | "assistant"; content: string }[], attachText?: string,
    side: "primary" | "compare" = "primary",
  ): Promise<Message> => {
    const model = modelById(modelId);
    const persona = store?.personas.find((p) => p.id === conv.personaId) ?? null;
    const key = store?.keys[model.provider]?.trim();
    const tokensIn = countTokens(prompt) + (attachText ? countTokens(attachText) : 0) + (persona ? countTokens(persona.systemPrompt) : 0);
    let text = "", live = false, engine = "Demo engine (in-browser)";
    const signal = abortRef.current?.signal;
    const mode = store?.settings.engineMode ?? "free";
    // Compare honesty: primary side uses the free live engine (or BYOK);
    // the challenger uses its own BYOK key if present, else the demo engine.
    // The actual engine is labelled under every answer — never disguised.
    if (mode === "free" && side === "primary") {
      try {
        text = await askFreeAi(history, persona?.systemPrompt ?? "", attachText,
          signal ?? new AbortController().signal,
          (full) => setStreaming((s) => ({ ...s, [msgId]: full })));
        live = true; engine = FREE_ENGINE_LABEL;
      } catch (err) {
        if ((err as Error).name === "AbortError") throw err;
        toast(`Free AI is rate-limited right now — answered with the demo engine instead. (${(err as Error).message.slice(0, 80)})`);
      }
    }
    if (!live && key && mode !== "demo") {
      try {
        text = await streamLive(model, key, history, persona?.systemPrompt ?? "", persona?.temperature ?? 0.7,
          (full) => setStreaming((s) => ({ ...s, [msgId]: full })), signal ?? new AbortController().signal);
        live = true; engine = `Live · your ${model.provider} key`;
      } catch (err) {
        if ((err as Error).name === "AbortError") throw err;
        toast(`Live ${model.provider} call failed — answered with the demo engine instead. (${(err as Error).message.slice(0, 90)})`);
      }
    }
    if (!live) {
      const full = demoAnswer(prompt, model, persona, attachText);
      const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      if (reduced) { text = full; setStreaming((s) => ({ ...s, [msgId]: full })); }
      else {
        let i = 0;
        await new Promise<void>((resolve) => {
          const tick = () => {
            if (signal?.aborted) { text = full.slice(0, i) + "\n\n*(stopped)*"; resolve(); return; }
            i = Math.min(full.length, i + 5 + Math.floor(Math.random() * 7));
            setStreaming((s) => ({ ...s, [msgId]: full.slice(0, i) }));
            if (i >= full.length) { text = full; resolve(); }
            else setTimeout(tick, model.speed >= 95 ? 9 : 16);
          };
          tick();
        });
      }
    }
    const tokensOut = countTokens(text);
    return {
      id: msgId, role: "assistant", content: text, modelId, personaId: persona?.id,
      ts: Date.now(), tokensIn, tokensOut,
      cost: engine.startsWith("Live · your") ? costOf(model, tokensIn, tokensOut) : 0,
      live, engine,
    };
  }, [store, toast]);

  const runTurn = useCallback(async (conv: Conversation, prompt: string, baseMessages: Message[], attachText?: string) => {
    setIsGenerating(true);
    abortRef.current = new AbortController();
    const history = baseMessages.map((m) => ({ role: m.role, content: m.content }));
    const modelIds = compareOn && compareModelId !== conv.modelId ? [conv.modelId, compareModelId] : [conv.modelId];
    const group = modelIds.length > 1 ? uid() : undefined;
    const placeholders: Message[] = modelIds.map((mid) => ({
      id: uid(), role: "assistant", content: "", modelId: mid, ts: Date.now(), compareGroup: group,
    }));
    patchConv(conv.id, { messages: [...baseMessages, ...placeholders] });
    try {
      const results = await Promise.all(placeholders.map((ph, i) =>
        generate(conv, modelIds[i], prompt, ph.id, history, attachText, i === 0 ? "primary" : "compare")
          .then((m) => ({ ...m, compareGroup: group }))));
      patchConv(conv.id, (c) => ({
        messages: c.messages.map((m) => results.find((r) => r.id === m.id) ?? m),
      }));
    } catch { /* aborted */ }
    setStreaming({});
    setIsGenerating(false);
  }, [compareOn, compareModelId, generate, patchConv]);

  const send = useCallback(async (override?: string) => {
    if (!store || isGenerating) return;
    const text = (override ?? composer).trim();
    if (!text) return;
    let conv = active;
    let base: Message[];
    if (editingId && conv) {
      const idx = conv.messages.findIndex((m) => m.id === editingId);
      base = idx >= 0 ? conv.messages.slice(0, idx) : conv.messages;
      setEditingId(null);
    } else base = conv?.messages ?? [];
    if (!conv) {
      conv = {
        id: uid(), title: text.slice(0, 52) + (text.length > 52 ? "…" : ""), folder: "Research",
        tags: [], pinned: false, archived: false, modelId: store.settings.defaultModel,
        personaId: null, createdAt: Date.now(), updatedAt: Date.now(), messages: [],
      };
      const created = conv;
      setStore((s) => s && ({ ...s, conversations: [created, ...s.conversations] }));
      setActiveId(created.id);
      base = [];
    }
    const userMsg: Message = {
      id: uid(), role: "user",
      content: attachment ? `${text}\n\n📎 ${attachment.name} (${attachment.text.split(/\s+/).length.toLocaleString()} words attached)` : text,
      ts: Date.now(), tokensIn: countTokens(text),
    };
    const withUser = [...base, userMsg];
    patchConv(conv.id, { messages: withUser,
      title: (conv.title === "Untitled conversation" && base.length === 0)
        ? text.slice(0, 52) + (text.length > 52 ? "…" : "") : conv.title });
    setComposer("");
    const attachText = attachment?.text;
    setAttachment(null);
    await runTurn(conv, text, withUser, attachText);
  }, [store, isGenerating, composer, active, editingId, attachment, patchConv, runTurn]);

  const newChat = (personaId: string | null = null, modelId?: string) => {
    if (!store) return;
    const conv: Conversation = {
      id: uid(), title: "Untitled conversation", folder: "Research", tags: [], pinned: false, archived: false,
      modelId: modelId ?? store.settings.defaultModel, personaId,
      createdAt: Date.now(), updatedAt: Date.now(), messages: [],
    };
    setStore((s) => s && ({ ...s, conversations: [conv, ...s.conversations] }));
    setActiveId(conv.id); setView("chat"); setSidebarOpen(false);
  };

  const deleteConv = (c: Conversation) => {
    setStore((s) => s && ({ ...s, conversations: s.conversations.filter((x) => x.id !== c.id) }));
    if (activeId === c.id) setActiveId(null);
    toast(`Deleted “${c.title}”`, () =>
      setStore((s) => s && ({ ...s, conversations: [c, ...s.conversations] })));
  };

  const regenerate = async () => {
    if (!active || isGenerating) return;
    const msgs = [...active.messages];
    while (msgs.length && msgs[msgs.length - 1].role === "assistant") msgs.pop();
    const lastUser = [...msgs].reverse().find((m) => m.role === "user");
    if (!lastUser) return;
    patchConv(active.id, { messages: msgs });
    await runTurn(active, lastUser.content.replace(/\n\n📎.*$/s, ""), msgs);
  };

  const branchFrom = (m: Message) => {
    if (!active || !store) return;
    const idx = active.messages.findIndex((x) => x.id === m.id);
    const copy: Conversation = {
      ...active, id: uid(), title: `${active.title} (branch)`, pinned: false,
      messages: active.messages.slice(0, idx + 1).map((x) => ({ ...x })),
      createdAt: Date.now(), updatedAt: Date.now(),
    };
    setStore((s) => s && ({ ...s, conversations: [copy, ...s.conversations] }));
    setActiveId(copy.id);
    toast("Branched — the original thread is untouched.");
  };

  const vote = (group: string, winnerId: string) => {
    if (!active) return;
    patchConv(active.id, (c) => ({
      messages: c.messages.map((m) => m.compareGroup === group
        ? { ...m, vote: m.id === winnerId ? "win" as const : "lose" as const } : m),
    }));
    toast("Vote recorded — see standings in Usage.");
  };

  /* ---------- derived ---------- */
  const filtered = useMemo(() => {
    if (!store) return [];
    const q = search.trim().toLowerCase();
    return store.conversations.filter((c) => !q ||
      c.title.toLowerCase().includes(q) || c.tags.some((t) => t.includes(q)) ||
      c.messages.some((m) => m.content.toLowerCase().includes(q)));
  }, [store, search]);

  const compareStats = useMemo(() => {
    const stats = new Map<string, { wins: number; losses: number }>();
    for (const c of store?.conversations ?? []) for (const m of c.messages) {
      if (!m.vote || !m.modelId) continue;
      const s = stats.get(m.modelId) ?? { wins: 0, losses: 0 };
      if (m.vote === "win") s.wins++; else s.losses++;
      stats.set(m.modelId, s);
    }
    return [...stats.entries()].map(([id, s]) => ({ model: modelById(id), ...s }))
      .sort((a, b) => b.wins - a.wins);
  }, [store]);

  const usageByModel = useMemo(() => {
    const map = new Map<string, { tokens: number; cost: number; replies: number }>();
    for (const c of store?.conversations ?? []) for (const m of c.messages) {
      if (m.role !== "assistant" || !m.modelId) continue;
      const u = map.get(m.modelId) ?? { tokens: 0, cost: 0, replies: 0 };
      u.tokens += (m.tokensIn ?? 0) + (m.tokensOut ?? 0); u.cost += m.cost ?? 0; u.replies++;
      map.set(m.modelId, u);
    }
    return [...map.entries()].map(([id, u]) => ({ model: modelById(id), ...u })).sort((a, b) => b.tokens - a.tokens);
  }, [store]);

  if (!store) return <main className="login-wrap"><p className="serif" style={{ fontSize: "1.4rem" }}>Opening the salon…</p></main>;

  const activePersona = personaOf(active);
  const activeModel = active ? modelById(active.modelId) : modelById(store.settings.defaultModel);
  const engineMode = store.settings.engineMode ?? "free";
  const liveReady = engineMode === "free" || (engineMode === "byok" && !!store.keys[activeModel.provider]?.trim());
  const convCost = active?.messages.reduce((a, m) => a + (m.cost ?? 0), 0) ?? 0;
  const convTokens = active?.messages.reduce((a, m) => a + (m.tokensIn ?? 0) + (m.tokensOut ?? 0), 0) ?? 0;
  const foldersPresent = [...new Set(filtered.filter((c) => !c.archived).map((c) => c.folder))];
  const archived = filtered.filter((c) => c.archived);

  const renderTocItem = (c: Conversation) => {
    const last = c.messages[c.messages.length - 1];
    return (
      <button key={c.id} className={`toc-item ${c.id === activeId && view === "chat" ? "active" : ""}`}
        onClick={() => { setActiveId(c.id); setView("chat"); setSidebarOpen(false); }}>
        <span className="toc-title">
          <span className="t">{c.pinned ? "📌 " : ""}{c.title}</span>
          <span className="dots-leader" /><span className="pg">{dayFmt(c.updatedAt)}</span>
        </span>
        <span className="toc-sub">{modelById(c.modelId).name} · {c.messages.length} msgs{c.tags.length ? ` · #${c.tags.join(" #")}` : ""}{last ? ` · ${last.content.slice(0, 42)}…` : ""}</span>
      </button>
    );
  };

  const renderMessage = (m: Message) => {
    const isUser = m.role === "user";
    const persona = store.personas.find((p) => p.id === m.personaId);
    const model = m.modelId ? modelById(m.modelId) : null;
    const text = streaming[m.id] ?? m.content;
    return (
      <div key={m.id} className={`msg ${isUser ? "user" : "assistant"}`}>
        {isUser
          ? <span className="avatar-initials" aria-hidden="true">✦</span>
          : persona
            // eslint-disable-next-line @next/next/no-img-element
            ? <img className="avatar" src={persona.avatar} alt={persona.name} />
            : <span className="avatar-initials" aria-hidden="true">{(model?.name ?? "O").charAt(0)}</span>}
        <div className="msg-body">
          <div className="msg-head">
            <span className="who">{isUser ? "You" : persona ? persona.name : model?.name ?? "OmniChat"}</span>
            {!isUser && model && <span className="chip chip-wine">{model.name}</span>}
            {!isUser && m.content && (
              <span className={`chip ${m.engine?.startsWith("Live") ? "chip-live" : "chip-gold"}`}>
                {m.engine ?? "seeded example"}</span>)}
            <span className="meta">{timeFmt(m.ts)}
              {m.tokensOut ? ` · ${m.tokensIn ?? 0}→${m.tokensOut} tok · ${fmtCost(m.cost ?? 0)}` : ""}</span>
          </div>
          {text
            ? <Markdown text={text} />
            : <span className="typing" aria-label="Thinking"><i /><i /><i /></span>}
          {streaming[m.id] !== undefined && text && <span className="streaming-caret" />}
          {m.content && (
            <div className="msg-actions">
              <button onClick={() => { navigator.clipboard?.writeText(m.content).catch(() => {}); toast("Copied to clipboard."); }}>Copy</button>
              {isUser && <button onClick={() => { setComposer(m.content.replace(/\n\n📎.*$/s, "")); setEditingId(m.id); toast("Editing — sending will replace this message and everything after it."); }}>Edit &amp; resend</button>}
              <button onClick={() => branchFrom(m)}>Branch from here</button>
              {!isUser && active?.messages[active.messages.length - 1]?.id === m.id && (
                <button onClick={regenerate} disabled={isGenerating}>Regenerate</button>)}
            </div>
          )}
        </div>
      </div>
    );
  };

  const renderChat = () => {
    if (!active || active.messages.length === 0) {
      return (
        <div className="empty-state">
          <p className="eyebrow">The salon is quiet</p>
          <h3>What shall we discuss?</h3>
          <p>{activePersona
            ? `${activePersona.name} (${activePersona.role}) is seated across from you, pouring ${activeModel.name}.`
            : `Pouring ${activeModel.name}. Ask anything — maths is computed exactly, summaries are extractive, and code comes with reasons.`}</p>
          <div className="suggestions">
            {["What is 15% of 2400, per year?", "Write a debounce function in TypeScript",
              "Translate how are you to Urdu", "Explain RAG chunking for Urdu PDFs",
              "Give me ideas for a girls' coding club", "Draft an outreach email about a Flutter app"]
              .map((s) => <button key={s} onClick={() => send(s)}>{s}</button>)}
          </div>
        </div>
      );
    }
    const rows: React.ReactNode[] = [];
    const msgs = active.messages;
    for (let i = 0; i < msgs.length; i++) {
      const m = msgs[i];
      if (m.compareGroup) {
        const group = msgs.filter((x) => x.compareGroup === m.compareGroup);
        if (group[0].id !== m.id) continue;
        rows.push(
          <div key={m.compareGroup} className="compare-grid">
            {group.map((g) => (
              <div key={g.id} className={`compare-card ${g.vote === "win" ? "winner" : ""}`}>
                <div className="compare-head">
                  <b className="serif">{modelById(g.modelId ?? "").name}</b><span className="compare-requested">requested</span>
                  {g.content && <span className={`chip ${g.engine?.startsWith("Live") ? "chip-live" : "chip-gold"}`}>{g.engine ?? "seeded example"}</span>}
                  <span className="meta" style={{ fontSize: ".74rem", color: "var(--muted)", fontFamily: "var(--font-mono),monospace" }}>
                    {g.tokensOut ? `${g.tokensOut} tok · ${fmtCost(g.cost ?? 0)}` : ""}</span>
                  {g.vote === "win" && <span className="chip chip-gold">★ your pick</span>}
                </div>
                {(streaming[g.id] ?? g.content)
                  ? <Markdown text={streaming[g.id] ?? g.content} />
                  : <span className="typing"><i /><i /><i /></span>}
                {g.content && (
                  <button className={`vote-btn ${g.vote === "win" ? "picked" : ""}`}
                    onClick={() => vote(m.compareGroup!, g.id)}>
                    {g.vote === "win" ? "★ Winner" : "Vote for this answer"}
                  </button>
                )}
              </div>
            ))}
          </div>,
        );
      } else rows.push(renderMessage(m));
    }
    return <>{rows}</>;
  };

  const navBtn = (v: View, icon: string, label: string) => (
    <button className={view === v ? "active" : ""} onClick={() => { setView(v); setSidebarOpen(false); }}>
      <span className="ic">{icon}</span>{label}
    </button>
  );

  return (
    <>
    <div className="masthead">
      <Link href="/" className="mast-brand">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img className="brand-logo" src="/logo.png" alt="OmniChat crest" />
        <span className="mast-word">Omni<em>Chat</em></span>
      </Link>
      <span className="mast-rule" />
      <span className="mast-tag">The champagne salon · Issue № 11 · {new Date().toLocaleDateString([], { weekday: "long", day: "numeric", month: "long" })}</span>
      <span className={`chip ${liveReady ? "chip-live" : "chip-gold"}`}>
        {engineMode === "free" ? "● live free AI" : liveReady ? "● live · your key" : "○ demo engine"}</span>
    </div>
    <div className={`shell ${store.settings.density === "compact" ? "density-compact" : ""}`}>
      {sidebarOpen && <div className="overlay" onClick={() => setSidebarOpen(false)} />}
      <aside className={`sidebar ${sidebarOpen ? "open" : ""}`}>
        <div className="side-head">
          <Link href="/" className="logo logo-row">{/* eslint-disable-next-line @next/next/no-img-element */}<img className="brand-logo sm" src="/logo.png" alt="" />Omni<em>Chat</em></Link>
          <div style={{ fontSize: ".76rem", color: "rgba(234,223,200,.6)", marginTop: ".15rem" }}>
            the index · {store.conversations.filter((c) => !c.archived).length} conversations
          </div>
        </div>
        <div className="side-search">
          <input value={search} onChange={(e) => setSearch(e.target.value)}
            placeholder="Search every message…" aria-label="Search conversations" />
          <span className="kbd">⌘K</span>
        </div>
        <div className="side-actions">
          <button className="new-btn" onClick={() => newChat()}>＋ New conversation</button>
        </div>
        <div className="side-scroll">
          {filtered.filter((c) => c.pinned && !c.archived).length > 0 && (
            <><div className="folder-label">Pinned to the front</div>
              {filtered.filter((c) => c.pinned && !c.archived).map(renderTocItem)}</>
          )}
          {foldersPresent.map((f) => (
            <div key={f}>
              <div className="folder-label">{f}</div>
              {filtered.filter((c) => !c.archived && !c.pinned && c.folder === f)
                .sort((a, b) => b.updatedAt - a.updatedAt).map(renderTocItem)}
            </div>
          ))}
          {archived.length > 0 && (
            <><div className="folder-label">Archived shelf</div>{archived.map(renderTocItem)}</>
          )}
          {filtered.length === 0 && (
            <p style={{ padding: ".8rem .6rem", fontSize: ".86rem", color: "rgba(234,223,200,.6)" }}>
              Nothing matches “{search}”. Try a word from inside a message.</p>
          )}
        </div>
        <div className="side-foot">
          <nav className="side-nav">
            {navBtn("chat", "💬", "Chat")}{navBtn("models", "🍷", "Cellar")}
            {navBtn("personas", "🎭", "Personas")}{navBtn("prompts", "📜", "Prompts")}
            {navBtn("usage", "📊", "Usage")}
          </nav>
          <nav className="side-nav" style={{ gridTemplateColumns: "1fr 1fr", marginTop: ".3rem" }}>
            {navBtn("settings", "⚙️", "Settings & keys")}
            <button onClick={() => { try { localStorage.removeItem("omnichat-session"); } catch {} window.location.href = "/login"; }}>
              <span className="ic">🚪</span>Sign out
            </button>
          </nav>
        </div>
      </aside>

      <main className="main">
        <div className="main-head">
          <button className="icon-btn mobile-bar" onClick={() => setSidebarOpen(true)} aria-label="Open conversations">☰</button>
          <h2>{view === "chat" ? (active?.title ?? "New conversation")
            : { models: "The model cellar", personas: "Resident personas", prompts: "Prompt library", usage: "Usage & standings", settings: "Settings & keys" }[view]}</h2>
          {view === "chat" && active && (
            <>
              <span className={liveReady ? "chip chip-live" : "chip chip-gold"}>
                {engineMode === "free" ? "● live free AI · no key"
                  : liveReady ? `● live · ${activeModel.provider} key` : "○ demo engine"}</span>
              <span className="cost-meter">{convTokens.toLocaleString()} tok · <b>{fmtCost(convCost)}</b></span>
            </>
          )}
          <div className="head-tools">
            <button className="icon-btn" onClick={() => setPaletteOpen(true)}>⌘K</button>
            {view === "chat" && active && (
              <>
                <select className="model-select" aria-label="Persona" value={active.personaId ?? ""}
                  onChange={(e) => patchConv(active.id, { personaId: e.target.value || null })}>
                  <option value="">No persona</option>
                  {store.personas.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                </select>
                <select className="model-select" aria-label="Model" value={active.modelId}
                  onChange={(e) => { patchConv(active.id, { modelId: e.target.value }); toast(`Now pouring ${modelById(e.target.value).name} — mid-conversation switch, history kept.`); }}>
                  {MODELS.map((m) => <option key={m.id} value={m.id}>{m.name}{store.keys[m.provider] ? " ●" : ""}</option>)}
                </select>
                <button className={`icon-btn ${compareOn ? "on" : ""}`} onClick={() => setCompareOn((o) => !o)}
                  title="Same prompt to two models">⚖ Compare</button>
                {compareOn && (
                  <select className="model-select" aria-label="Compare against" value={compareModelId}
                    onChange={(e) => setCompareModelId(e.target.value)}>
                    {MODELS.filter((m) => m.id !== active.modelId).map((m) => <option key={m.id} value={m.id}>vs {m.name}</option>)}
                  </select>
                )}
                <button className="icon-btn" onClick={() => setConvSettings(true)}>⋯</button>
              </>
            )}
          </div>
        </div>

        {view === "chat" && (
          <>
            <div className="chat-scroll" ref={scrollRef}>
              <div className="chat-col">{renderChat()}</div>
            </div>
            <div className="composer-wrap">
              <div className="composer">
                {attachment && (
                  <span className="attach-chip">📎 {attachment.name} · {attachment.text.split(/\s+/).length.toLocaleString()} words
                    <button onClick={() => setAttachment(null)} aria-label="Remove attachment">✕</button></span>
                )}
                {editingId && <span className="chip chip-gold" style={{ marginLeft: ".4rem" }}>editing a message</span>}
                <textarea rows={2} value={composer} placeholder={
                    compareOn ? `Ask once — ${activeModel.name} and ${modelById(compareModelId).name} both answer…`
                    : `Message ${activePersona ? activePersona.name : activeModel.name}… (try “summarise:” + paste a long text)`}
                  onChange={(e) => setComposer(e.target.value)}
                  onKeyDown={(e) => {
                    if (store.settings.enterToSend && e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(); }
                  }} />
                <div className="composer-row">
                  <button className="icon-btn" title="Attach a .txt or .md file as context"
                    onClick={() => fileRef.current?.click()}>📎 Attach</button>
                  <input ref={fileRef} type="file" accept=".txt,.md,.csv,.json" hidden
                    onChange={async (e) => {
                      const f = e.target.files?.[0]; e.target.value = "";
                      if (!f) return;
                      if (f.size > 400_000) { toast("That file is over 400KB — trim it and try again."); return; }
                      setAttachment({ name: f.name, text: await f.text() });
                      toast(`Attached ${f.name}. Ask for a summary or questions against it.`);
                    }} />
                  <button className="icon-btn" onClick={() => setView("prompts")}>📜 Prompts</button>
                  <span className="spacer" />
                  <span style={{ fontSize: ".76rem", color: "var(--muted)", fontFamily: "var(--font-mono),monospace" }}>
                    ~{countTokens(composer)} tok · {engineMode === "byok" && liveReady ? fmtCost(costOf(activeModel, countTokens(composer), 0)) + " in" : "$0.00"}</span>
                  {isGenerating
                    ? <button className="send-btn" onClick={() => abortRef.current?.abort()}>■ Stop</button>
                    : <button className="send-btn" onClick={() => send()} disabled={!composer.trim()}>Send ↑</button>}
                </div>
              </div>
              <p style={{ textAlign: "center", fontSize: ".76rem", color: "var(--muted)", margin: ".55rem 0 0" }}>
                {engineMode === "free"
                  ? "Live free AI via Pollinations (keyless, rate-limited — answers queue politely). The answering engine is labelled under every reply; it is not the commercial model named above."
                  : liveReady
                    ? `Live via your ${activeModel.provider} key — sent browser → provider, never through OmniChat.`
                    : "Demo engine: maths computed, summaries extractive, code templated. Switch to Live free AI or add a key in Settings."}
              </p>
            </div>
          </>
        )}

        {view !== "chat" && (
          <div className="view-scroll"><div className="view-col">
            {view === "models" && <ModelsView store={store} compareStats={compareStats}
              onUse={(id) => { if (active) patchConv(active.id, { modelId: id }); setStore((s) => s && ({ ...s, settings: { ...s.settings, defaultModel: id } })); setView("chat"); toast(`Now pouring ${modelById(id).name}.`); }}
              onCompare={(id) => { setCompareModelId(id); setCompareOn(true); setView("chat"); toast(`Compare on: ${activeModel.name} vs ${modelById(id).name}. Ask something.`); }} />}
            {view === "personas" && <PersonasView store={store}
              onChat={(pid) => newChat(pid)}
              onEdit={(p) => setPersonaDraft({ ...p })}
              onNew={() => setPersonaDraft({ id: uid(), name: "", role: "", avatar: SEED_PERSONAS[0].avatar, systemPrompt: "", temperature: 0.7, style: "custom", blurb: "" })}
              onDelete={(p) => {
                setStore((s) => s && ({ ...s, personas: s.personas.filter((x) => x.id !== p.id) }));
                toast(`Removed ${p.name}.`, () => setStore((s) => s && ({ ...s, personas: [...s.personas, p] })));
              }} />}
            {view === "prompts" && <PromptsView store={store}
              onUse={(p) => { setPromptUse(p); setPromptVars({}); }}
              onAdd={(p) => { setStore((s) => s && ({ ...s, prompts: [p, ...s.prompts] })); toast("Prompt shelved in the library."); }}
              onDelete={(p) => {
                setStore((s) => s && ({ ...s, prompts: s.prompts.filter((x) => x.id !== p.id) }));
                toast(`Deleted “${p.title}”.`, () => setStore((s) => s && ({ ...s, prompts: [p, ...s.prompts] })));
              }} />}
            {view === "usage" && <UsageView usageByModel={usageByModel} compareStats={compareStats} store={store} />}
            {view === "settings" && <SettingsView store={store} setStore={setStore} toast={toast}
              importRef={importRef} />}
          </div></div>
        )}
      </main>

      {/* conversation settings drawer */}
      {convSettings && active && (
        <>
          <div className="overlay" onClick={() => setConvSettings(false)} />
          <div className="drawer" role="dialog" aria-label="Conversation settings">
            <p className="eyebrow">Conversation</p>
            <h3>Settings &amp; export</h3>
            <div className="field"><label>Title</label>
              <input value={active.title} onChange={(e) => patchConv(active.id, { title: e.target.value })} /></div>
            <div className="field"><label>Folder</label>
              <select value={active.folder} onChange={(e) => patchConv(active.id, { folder: e.target.value })}>
                {[...new Set([...FOLDERS, active.folder])].map((f) => <option key={f}>{f}</option>)}
              </select></div>
            <div className="field"><label>Tags (comma separated)</label>
              <input value={active.tags.join(", ")}
                onChange={(e) => patchConv(active.id, { tags: e.target.value.split(",").map((t) => t.trim().toLowerCase()).filter(Boolean) })} /></div>
            <div className="toggle-row"><span><b>Pin to front</b></span>
              <button className={`toggle ${active.pinned ? "on" : ""}`} aria-label="Toggle pin"
                onClick={() => patchConv(active.id, { pinned: !active.pinned })} /></div>
            <div className="toggle-row"><span><b>Archived</b></span>
              <button className={`toggle ${active.archived ? "on" : ""}`} aria-label="Toggle archive"
                onClick={() => { patchConv(active.id, { archived: !active.archived }); toast(active.archived ? "Back on the shelf." : "Archived — find it on the archived shelf."); }} /></div>
            <hr className="gold-rule" style={{ margin: "1.2rem 0" }} />
            <div className="row-btns">
              <button className="btn btn-sm" onClick={() => download(`${active.title.replace(/[^\w-]+/g, "-")}.md`, convToMd(active), "text/markdown")}>Export .md</button>
              <button className="btn btn-sm btn-ghost" onClick={() => download(`${active.title.replace(/[^\w-]+/g, "-")}.json`, JSON.stringify(active, null, 2), "application/json")}>Export .json</button>
              <button className="btn btn-sm btn-ghost" onClick={() => { navigator.clipboard?.writeText(convToMd(active)).catch(() => {}); toast("Markdown copied."); }}>Copy as Markdown</button>
            </div>
            <p style={{ fontSize: ".86rem", color: "var(--muted)" }}>
              {active.messages.length} messages · {convTokens.toLocaleString()} tokens · {fmtCost(convCost)} at list prices</p>
            <button className="btn btn-sm" style={{ background: "#7c2418", borderColor: "#7c2418", marginTop: ".6rem" }}
              onClick={() => { setConvSettings(false); deleteConv(active); }}>Delete conversation</button>
          </div>
        </>
      )}

      {/* persona editor drawer */}
      {personaDraft && (
        <>
          <div className="overlay" onClick={() => setPersonaDraft(null)} />
          <div className="drawer" role="dialog" aria-label="Edit persona">
            <p className="eyebrow">Persona</p>
            <h3>{personaDraft.name ? `Edit ${personaDraft.name}` : "A new resident"}</h3>
            <div className="field"><label>Name</label>
              <input value={personaDraft.name} placeholder="e.g. Fatima Noor"
                onChange={(e) => setPersonaDraft({ ...personaDraft, name: e.target.value })} /></div>
            <div className="field"><label>Role</label>
              <input value={personaDraft.role} placeholder="e.g. Product mentor · Karachi"
                onChange={(e) => setPersonaDraft({ ...personaDraft, role: e.target.value })} /></div>
            <div className="field"><label>Avatar photo URL</label>
              <input value={personaDraft.avatar} onChange={(e) => setPersonaDraft({ ...personaDraft, avatar: e.target.value })} /></div>
            <div className="field"><label>System prompt — how they think and speak</label>
              <textarea rows={5} value={personaDraft.systemPrompt}
                placeholder="You are… Always… Never…"
                onChange={(e) => setPersonaDraft({ ...personaDraft, systemPrompt: e.target.value })} /></div>
            <div className="field"><label>Temperature: {personaDraft.temperature.toFixed(2)} {personaDraft.temperature < 0.35 ? "(precise)" : personaDraft.temperature > 0.85 ? "(wild)" : "(balanced)"}</label>
              <input type="range" min={0} max={1.2} step={0.05} value={personaDraft.temperature}
                onChange={(e) => setPersonaDraft({ ...personaDraft, temperature: parseFloat(e.target.value) })} /></div>
            <div className="field"><label>One-line blurb</label>
              <input value={personaDraft.blurb} onChange={(e) => setPersonaDraft({ ...personaDraft, blurb: e.target.value })} /></div>
            <div className="row-btns" style={{ marginTop: "1.3rem" }}>
              <button className="btn btn-sm" disabled={!personaDraft.name.trim() || !personaDraft.systemPrompt.trim()}
                onClick={() => {
                  setStore((s) => s && ({
                    ...s,
                    personas: s.personas.some((p) => p.id === personaDraft.id)
                      ? s.personas.map((p) => p.id === personaDraft.id ? personaDraft : p)
                      : [...s.personas, personaDraft],
                  }));
                  toast(`${personaDraft.name} is seated at the salon.`);
                  setPersonaDraft(null);
                }}>Save persona</button>
              <button className="btn btn-sm btn-ghost" onClick={() => setPersonaDraft(null)}>Cancel</button>
            </div>
          </div>
        </>
      )}

      {/* prompt variables modal */}
      {promptUse && (
        <div className="modal">
          <div className="overlay" onClick={() => setPromptUse(null)} />
          <div className="modal-card" role="dialog" aria-label="Fill prompt variables" style={{ position: "relative" }}>
            <p className="eyebrow">Prompt library</p>
            <h3>{promptUse.title}</h3>
            {[...new Set([...promptUse.body.matchAll(/\{\{(\w+)\}\}/g)].map((m) => m[1]))].map((v) => (
              <div className="field" key={v}><label>{v}</label>
                {v === "code" || v === "text"
                  ? <textarea rows={5} value={promptVars[v] ?? ""} onChange={(e) => setPromptVars({ ...promptVars, [v]: e.target.value })} />
                  : <input value={promptVars[v] ?? ""} onChange={(e) => setPromptVars({ ...promptVars, [v]: e.target.value })} />}
              </div>
            ))}
            <div className="row-btns" style={{ marginTop: "1.3rem" }}>
              <button className="btn btn-sm" onClick={() => {
                const filled = promptUse.body.replace(/\{\{(\w+)\}\}/g, (_, v) => promptVars[v]?.trim() || `{{${v}}}`);
                setComposer(filled); setPromptUse(null); setView("chat");
                toast("Prompt poured into the composer — review, then send.");
              }}>Insert into composer</button>
              <button className="btn btn-sm btn-ghost" onClick={() => setPromptUse(null)}>Cancel</button>
            </div>
          </div>
        </div>
      )}

      {/* command palette */}
      {paletteOpen && (
        <div className="palette">
          <div className="overlay" onClick={() => setPaletteOpen(false)} />
          <div className="palette-card" role="dialog" aria-label="Command palette" style={{ position: "relative" }}>
            <input autoFocus value={paletteQ} onChange={(e) => setPaletteQ(e.target.value)}
              placeholder="Jump to a conversation, or type a command…" />
            <div className="palette-list">
              {[
                { t: "＋ New conversation", s: "command", fn: () => newChat() },
                { t: "🍷 Open the model cellar", s: "view", fn: () => setView("models") },
                { t: "🎭 Resident personas", s: "view", fn: () => setView("personas") },
                { t: "📜 Prompt library", s: "view", fn: () => setView("prompts") },
                { t: "📊 Usage & standings", s: "view", fn: () => setView("usage") },
                { t: "⚙️ Settings & keys", s: "view", fn: () => setView("settings") },
                { t: "⚖ Toggle compare mode", s: "command", fn: () => { setCompareOn((o) => !o); setView("chat"); } },
              ].filter((a) => a.t.toLowerCase().includes(paletteQ.toLowerCase()))
                .map((a) => (
                  <button key={a.t} className="palette-item" onClick={() => { a.fn(); setPaletteOpen(false); setPaletteQ(""); }}>
                    <span className="pi-t">{a.t}</span><span className="pi-s">{a.s}</span>
                  </button>
                ))}
              {store.conversations
                .filter((c) => c.title.toLowerCase().includes(paletteQ.toLowerCase()) ||
                  c.messages.some((m) => m.content.toLowerCase().includes(paletteQ.toLowerCase())))
                .slice(0, 8)
                .map((c) => (
                  <button key={c.id} className="palette-item"
                    onClick={() => { setActiveId(c.id); setView("chat"); setPaletteOpen(false); setPaletteQ(""); }}>
                    <span className="pi-t">💬 {c.title}</span><span className="pi-s">{c.folder} · {dayFmt(c.updatedAt)}</span>
                  </button>
                ))}
            </div>
          </div>
        </div>
      )}

      <div className="toasts" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} className="toast"><span>{t.text}</span>
            {t.undo && <button onClick={() => { t.undo?.(); setToasts((x) => x.filter((y) => y.id !== t.id)); }}>Undo</button>}
          </div>
        ))}
      </div>
    </div>
    </>
  );
}

/* ================= sub-views ================= */

function ModelsView({ store, compareStats, onUse, onCompare }: {
  store: Store; compareStats: { model: ReturnType<typeof modelById>; wins: number; losses: number }[];
  onUse: (id: string) => void; onCompare: (id: string) => void;
}) {
  return (
    <>
      <h2>The model cellar</h2>
      <p className="lede">Ten names on the list, honestly labelled. By default answers come from the
        <b> live free AI engine</b> (Pollinations, keyless, $0.00) and say so under every reply.
        A ● means you saved that provider's key, so BYOK mode answers with the real named model.
        Prices are per million tokens at list, charged only on your own key.</p>
      <div className="cellar" style={{ marginTop: 0 }}>
        {MODELS.map((m) => {
          const stat = compareStats.find((s) => s.model.id === m.id);
          return (
            <article key={m.id} className="wine-label">
              <div className="prov">{m.provider}{store.keys[m.provider] ? " · ● your key saved" : m.freeTier ? " · free key available" : ""}</div>
              <h3>{m.name}</h3>
              <div className="vintage">{m.vintage}</div>
              <p>{m.notes}</p>
              <div className="bar-row"><span>Speed</span><span className="bar gold"><i style={{ width: `${m.speed}%` }} /></span><span>{m.speed}</span></div>
              <div className="bar-row"><span>Quality</span><span className="bar"><i style={{ width: `${m.quality}%` }} /></span><span>{m.quality}</span></div>
              <div className="spec"><span>Context <b>{fmtCtx(m.context)}</b></span><span><b>${m.priceIn}</b> in · <b>${m.priceOut}</b> out /1M</span></div>
              {stat && <p style={{ fontSize: ".82rem", margin: ".55rem 0 0" }}>⚖ Compare record: <b>{stat.wins}W – {stat.losses}L</b></p>}
              <div className="row-btns" style={{ marginTop: ".8rem" }}>
                <button className="btn btn-sm" onClick={() => onUse(m.id)}>Pour this</button>
                <button className="btn btn-sm btn-ghost" onClick={() => onCompare(m.id)}>Compare vs current</button>
              </div>
            </article>
          );
        })}
      </div>
    </>
  );
}

function PersonasView({ store, onChat, onEdit, onNew, onDelete }: {
  store: Store; onChat: (id: string) => void; onEdit: (p: Persona) => void; onNew: () => void; onDelete: (p: Persona) => void;
}) {
  return (
    <>
      <h2>Resident personas</h2>
      <p className="lede">Each persona is a system prompt plus a temperature — a way of thinking, not just a costume.
        In demo mode they reshape answers (checklists, vocabulary tables, STAR drills); with a live key the full
        system prompt is sent to the model.</p>
      <button className="btn" onClick={onNew} style={{ marginBottom: "1.4rem" }}>＋ Seat a new persona</button>
      <div className="grid-2">
        {store.personas.map((p) => (
          <article key={p.id} className="card persona-manage">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={p.avatar} alt={p.name} />
            <div className="pm-body">
              <h3 className="serif" style={{ fontSize: "1.2rem" }}>{p.name}</h3>
              <span className="chip chip-wine">{p.role}</span>{" "}
              <span className="chip">temp {p.temperature.toFixed(2)}</span>
              <p>{p.blurb || p.systemPrompt.slice(0, 110) + "…"}</p>
              <div className="row-btns">
                <button className="btn btn-sm" onClick={() => onChat(p.id)}>Chat with {p.name.split(" ").slice(-1)[0]}</button>
                <button className="btn btn-sm btn-ghost" onClick={() => onEdit(p)}>Edit</button>
                <button className="btn btn-sm btn-ghost" onClick={() => onDelete(p)}>Remove</button>
              </div>
            </div>
          </article>
        ))}
      </div>
    </>
  );
}

function PromptsView({ store, onUse, onAdd, onDelete }: {
  store: Store; onUse: (p: PromptTemplate) => void; onAdd: (p: PromptTemplate) => void; onDelete: (p: PromptTemplate) => void;
}) {
  const [title, setTitle] = useState(""); const [body, setBody] = useState(""); const [category, setCategory] = useState("Custom");
  return (
    <>
      <h2>Prompt library</h2>
      <p className="lede">Reusable prompts with <code className="md-code-inline">{"{{variables}}"}</code> — using one asks
        for the blanks, then pours the finished text into your composer.</p>
      <div className="grid-2">
        {store.prompts.map((p) => (
          <article key={p.id} className="card prompt-card">
            <span className="chip chip-gold">{p.category}</span>
            <h3 className="serif" style={{ margin: ".5rem 0" }}>{p.title}</h3>
            <pre>{p.body}</pre>
            <div className="row-btns">
              <button className="btn btn-sm" onClick={() => onUse(p)}>Use prompt</button>
              <button className="btn btn-sm btn-ghost" onClick={() => onDelete(p)}>Delete</button>
            </div>
          </article>
        ))}
      </div>
      <div className="card" style={{ marginTop: "1.4rem", maxWidth: 640 }}>
        <h3 className="serif" style={{ fontSize: "1.25rem" }}>Shelve a new prompt</h3>
        <div className="field"><label>Title</label>
          <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Bug report sharpener" /></div>
        <div className="field"><label>Category</label>
          <input value={category} onChange={(e) => setCategory(e.target.value)} /></div>
        <div className="field"><label>Body — use {"{{variables}}"} for blanks</label>
          <textarea rows={4} value={body} onChange={(e) => setBody(e.target.value)}
            placeholder={"Rewrite this bug report for {{audience}}:\n\n{{report}}"} /></div>
        <button className="btn btn-sm" style={{ marginTop: "1rem" }} disabled={!title.trim() || !body.trim()}
          onClick={() => { onAdd({ id: uid(), title: title.trim(), body: body.trim(), category: category.trim() || "Custom" }); setTitle(""); setBody(""); }}>
          Add to library</button>
      </div>
    </>
  );
}

function UsageView({ usageByModel, compareStats, store }: {
  usageByModel: { model: ReturnType<typeof modelById>; tokens: number; cost: number; replies: number }[];
  compareStats: { model: ReturnType<typeof modelById>; wins: number; losses: number }[];
  store: Store;
}) {
  const liveTokens = usageByModel.reduce((a, u) => a + u.tokens, 0);
  const liveCost = usageByModel.reduce((a, u) => a + u.cost, 0);
  const seedTokens = USAGE_SEED.reduce((a, u) => a + u.tokens, 0);
  const seedCost = USAGE_SEED.reduce((a, u) => a + u.cost, 0);
  const chart = [...USAGE_SEED.map((u) => ({ day: u.day, tokens: u.tokens })),
    { day: "Today", tokens: Math.max(liveTokens, 1) }];
  const max = Math.max(...chart.map((c) => c.tokens));
  return (
    <>
      <h2>Usage &amp; standings</h2>
      <p className="lede">Fourteen days of seeded sample history (labelled as such), plus everything you
        actually poured in this browser. Free-engine and demo replies cost <b>$0.00</b> and are recorded
        that way; only replies on your own key carry list-price cost.</p>
      <div className="stat-row">
        <div className="stat-card"><b>{((seedTokens + liveTokens) / 1000).toFixed(1)}K</b><span>tokens, 14 days + today</span></div>
        <div className="stat-card"><b>{fmtCost(liveCost)}</b><span>your actual cost this browser (seed sample {fmtCost(seedCost)})</span></div>
        <div className="stat-card"><b>{store.conversations.length}</b><span>conversations on the shelf</span></div>
        <div className="stat-card"><b>{compareStats.reduce((a, s) => a + s.wins, 0)}</b><span>compare votes cast</span></div>
      </div>
      <div className="card" style={{ marginBottom: "1.2rem" }}>
        <h3 className="serif" style={{ fontSize: "1.2rem" }}>Tokens per day</h3>
        <div className="chart">
          {chart.map((c) => (
            <div key={c.day} className="chart-col" title={`${c.day}: ${c.tokens.toLocaleString()} tokens`}>
              <div className="chart-bar" style={{ height: `${Math.max(3, (c.tokens / max) * 100)}%` }} />
              <span>{c.day}</span>
            </div>
          ))}
        </div>
      </div>
      <div className="grid-2">
        <div className="card">
          <h3 className="serif" style={{ fontSize: "1.2rem", marginBottom: ".6rem" }}>By model (this browser)</h3>
          {usageByModel.length === 0
            ? <p style={{ color: "var(--muted)" }}>No replies yet — ask something in Chat.</p>
            : <div className="table-scroll"><table className="simple">
                <thead><tr><th>Model</th><th>Replies</th><th>Tokens</th><th>Cost</th></tr></thead>
                <tbody>{usageByModel.map((u) => (
                  <tr key={u.model.id}><td>{u.model.name}</td><td>{u.replies}</td>
                    <td>{u.tokens.toLocaleString()}</td><td>{fmtCost(u.cost)}</td></tr>))}
                </tbody></table></div>}
        </div>
        <div className="card">
          <h3 className="serif" style={{ fontSize: "1.2rem", marginBottom: ".6rem" }}>⚖ Compare standings</h3>
          {compareStats.length === 0
            ? <p style={{ color: "var(--muted)" }}>No votes yet. Turn on Compare in Chat, ask once, and crown a winner.</p>
            : <div className="table-scroll"><table className="simple">
                <thead><tr><th>Model</th><th>Won</th><th>Lost</th><th>Win rate</th></tr></thead>
                <tbody>{compareStats.map((s) => (
                  <tr key={s.model.id}><td>{s.model.name}</td><td>{s.wins}</td><td>{s.losses}</td>
                    <td>{Math.round((s.wins / Math.max(1, s.wins + s.losses)) * 100)}%</td></tr>))}
                </tbody></table></div>}
        </div>
      </div>
    </>
  );
}

function SettingsView({ store, setStore, toast, importRef }: {
  store: Store;
  setStore: React.Dispatch<React.SetStateAction<Store | null>>;
  toast: (t: string, undo?: () => void) => void;
  importRef: React.RefObject<HTMLInputElement | null>;
}) {
  const [keyDrafts, setKeyDrafts] = useState<Record<string, string>>({});
  const [freeTest, setFreeTest] = useState("");
  const mode = store.settings.engineMode ?? "free";
  const patchSettings = (patch: Partial<Settings>) =>
    setStore((s) => s && ({ ...s, settings: { ...s.settings, ...patch } }));
  return (
    <>
      <h2>Settings &amp; keys</h2>
      <p className="lede">Default is <b>Live free AI</b> — real answers, no key, $0.00. Keys below are optional:
        stored only in this browser and sent directly to the provider for the real named models.</p>
      <div className="card engine-card">
        <h3 className="serif" style={{ fontSize: "1.25rem" }}>Answering engine</h3>
        <div className="engine-modes" role="radiogroup" aria-label="Answering engine">
          {([
            ["free", "Live free AI", "Pollinations keyless endpoint. Real LLM answers, rate-limited (calls queue ~3.5s apart), labelled honestly under each reply."],
            ["byok", "My own key", "The real named model answers via your saved provider key. List-price cost metered."],
            ["demo", "Demo engine", "In-browser only: exact maths, extractive summaries, templated code. Works offline."],
          ] as const).map(([value, label, desc]) => (
            <button key={value} role="radio" aria-checked={mode === value}
              className={`engine-mode ${mode === value ? "on" : ""}`}
              onClick={() => { patchSettings({ engineMode: value }); toast(`Engine: ${label}.`); }}>
              <b>{mode === value ? "● " : "○ "}{label}</b><span>{desc}</span>
            </button>
          ))}
        </div>
        <div className="row-btns" style={{ marginTop: ".9rem" }}>
          <button className="btn btn-sm btn-ghost" onClick={async () => {
            setFreeTest("Calling the free engine…");
            try { setFreeTest(await testFreeAi(new AbortController().signal)); }
            catch (e) { setFreeTest(`Free engine unreachable right now: ${(e as Error).message.slice(0, 110)}`); }
          }}>Test free connection</button>
          {freeTest && <span style={{ fontSize: ".86rem" }}>{freeTest}</span>}
        </div>
      </div>
      <div className="settings-grid">
        <div className="card">
          <h3 className="serif" style={{ fontSize: "1.25rem" }}>Bring your own key</h3>
          {KEY_PROVIDERS.map(({ provider, hint, models }) => {
            const saved = store.keys[provider];
            return (
              <div className="key-row" key={provider}>
                <div><b>{provider}</b><div style={{ fontSize: ".76rem", color: "var(--muted)" }}>{models}</div></div>
                <input type="password" placeholder={saved ? "•••••••••••• (saved)" : hint}
                  value={keyDrafts[provider] ?? ""}
                  onChange={(e) => setKeyDrafts({ ...keyDrafts, [provider]: e.target.value })}
                  aria-label={`${provider} API key`} />
                <div className="row-btns">
                  <button className="btn btn-sm" disabled={!keyDrafts[provider]?.trim()}
                    onClick={() => {
                      setStore((s) => s && ({ ...s, keys: { ...s.keys, [provider]: keyDrafts[provider].trim() } }));
                      setKeyDrafts({ ...keyDrafts, [provider]: "" });
                      toast(`${provider} key saved — its models are now live.`);
                    }}>Save</button>
                  {saved && <button className="btn btn-sm btn-ghost"
                    onClick={() => {
                      setStore((s) => { if (!s) return s; const keys = { ...s.keys }; delete keys[provider]; return { ...s, keys }; });
                      toast(`${provider} key removed — back to demo pours.`);
                    }}>Remove</button>}
                </div>
              </div>
            );
          })}
          <p style={{ fontSize: ".84rem", color: "var(--muted)", marginBottom: 0 }}>
            A ● beside a model in the picker means its provider key is saved. Live replies stream token by token;
            if a call fails, OmniChat falls back to the demo engine and tells you why.</p>
        </div>

        <div className="card">
          <h3 className="serif" style={{ fontSize: "1.25rem" }}>The room</h3>
          <div className="toggle-row">
            <span><b>Compact density</b><br /><small style={{ color: "var(--muted)" }}>Tighter spacing for long threads</small></span>
            <button className={`toggle ${store.settings.density === "compact" ? "on" : ""}`} aria-label="Toggle density"
              onClick={() => patchSettings({ density: store.settings.density === "compact" ? "comfortable" : "compact" })} />
          </div>
          <div className="toggle-row">
            <span><b>Enter to send</b><br /><small style={{ color: "var(--muted)" }}>Shift+Enter always makes a new line</small></span>
            <button className={`toggle ${store.settings.enterToSend ? "on" : ""}`} aria-label="Toggle enter to send"
              onClick={() => patchSettings({ enterToSend: !store.settings.enterToSend })} />
          </div>
          <div className="field"><label>Default model for new conversations</label>
            <select value={store.settings.defaultModel} onChange={(e) => patchSettings({ defaultModel: e.target.value })}>
              {MODELS.map((m) => <option key={m.id} value={m.id}>{m.name} — {m.provider}</option>)}
            </select></div>
        </div>

        <div className="card">
          <h3 className="serif" style={{ fontSize: "1.25rem" }}>Your data</h3>
          <p style={{ color: "var(--espresso-2)", fontSize: ".94rem" }}>
            Everything lives in local storage. Export the whole shelf, import it elsewhere, or reset to the seeded salon.</p>
          <div className="row-btns">
            <button className="btn btn-sm" onClick={() =>
              download("omnichat-conversations.json", JSON.stringify(store.conversations, null, 2), "application/json")}>
              Export all conversations</button>
            <button className="btn btn-sm btn-ghost" onClick={() => importRef.current?.click()}>Import conversations</button>
            <input ref={importRef} type="file" accept=".json" hidden
              onChange={async (e) => {
                const f = e.target.files?.[0]; e.target.value = "";
                if (!f) return;
                try {
                  const parsed = JSON.parse(await f.text()) as unknown;
                  const list = (Array.isArray(parsed) ? parsed : [parsed]) as Conversation[];
                  const valid = list.filter((c) => c && typeof c.title === "string" && Array.isArray(c.messages));
                  if (!valid.length) { toast("No valid conversations found in that file."); return; }
                  setStore((s) => s && ({
                    ...s,
                    conversations: [...valid.map((c) => ({ ...c, id: uid() })), ...s.conversations],
                  }));
                  toast(`Imported ${valid.length} conversation${valid.length > 1 ? "s" : ""}.`);
                } catch { toast("That file is not valid JSON."); }
              }} />
            <button className="btn btn-sm btn-ghost" onClick={() => {
              const backup = store;
              setStore({
                conversations: SEED_CONVERSATIONS, personas: SEED_PERSONAS, prompts: SEED_PROMPTS,
                settings: { density: "comfortable", enterToSend: true, defaultModel: "gemini-flash", engineMode: "free" }, keys: store.keys,
              });
              toast("Salon reset to the seeded state (keys kept).", () => setStore(backup));
            }}>Reset demo data</button>
          </div>
        </div>
      </div>
    </>
  );
}
