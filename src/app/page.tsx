"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { MODELS, SEED_PERSONAS, COVER_PHOTOS, HERO_PHOTO } from "@/lib/data";
import { fmtCtx } from "@/lib/engine";

const VIGNETTES = [
  {
    q: "Explain RAG chunking for Urdu PDFs, briefly",
    model: "Requested: Claude Sonnet 4.5",
    engine: "Answered by: Live free AI · Pollinations",
    a: "Chunk on sentence boundaries — Urdu ends sentences with ۔ and ؟, and fixed-size splits slice Nastaliq words mid-join. Pack sentences into ~350-token windows with 60 tokens of overlap, and keep page + heading as metadata so citations stay honest.",
    meta: ["164 tokens out", "$0.00", "queued politely"],
  },
  {
    q: "Teach me a bazaar bargaining phrase",
    model: "Persona: Ustad Rashid Qureshi",
    engine: "Answered by: Live free AI · Pollinations",
    a: "“Aakhri qeemat bata dein” — آخری قیمت بتا دیں — tell me your final price. Say it warmly, then walk away slowly. In every bazaar from Lahore to Karachi, the price follows the customer who is leaving.",
    meta: ["187 tokens out", "$0.00", "no key needed"],
  },
  {
    q: "What is 15% of 2,400 a month, per year?",
    model: "Compare mode · two answers, one vote",
    engine: "Free engine vs demo engine, labelled",
    a: "15% of 2,400 = 360. Monthly $360, yearly $4,320. In compare mode both engines answer side by side and each card names who actually wrote it — no disguises.",
    meta: ["71 tokens out", "$0.00", "vote recorded"],
  },
];

function Interview() {
  const [idx, setIdx] = useState(0);
  const [typed, setTyped] = useState(0);
  const [shown, setShown] = useState(0);
  const v = VIGNETTES[idx];
  useEffect(() => {
    setTyped(0); setShown(0);
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduced) { setTyped(v.q.length); setShown(v.a.length); return; }
    let t = 0, s = 0;
    const typeTimer = setInterval(() => {
      t++; setTyped(t);
      if (t >= v.q.length) {
        clearInterval(typeTimer);
        const streamTimer = setInterval(() => {
          s += 3; setShown(Math.min(s, v.a.length));
          if (s >= v.a.length) clearInterval(streamTimer);
        }, 16);
      }
    }, 34);
    const next = setTimeout(() => setIdx((i) => (i + 1) % VIGNETTES.length), 8600);
    return () => { clearInterval(typeTimer); clearTimeout(next); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [idx]);
  return (
    <div className="interview" aria-label="Interview column preview">
      <p className="kicker">The interview · {String(idx + 1).padStart(2, "0")} / 03</p>
      <p className="v-q">“{v.q.slice(0, typed)}{typed < v.q.length && <span className="caret" />}”</p>
      <p className="v-byline">{v.model}<br /><span>{v.engine}</span></p>
      <p className="v-a">{v.a.slice(0, shown)}{shown > 0 && shown < v.a.length && <span className="streaming-caret" />}</p>
      {shown >= v.a.length && (
        <div className="v-meta">{v.meta.map((m) => <span key={m} className="chip">{m}</span>)}</div>
      )}
      <div className="interview-dots">
        {VIGNETTES.map((_, i) => (
          <button key={i} aria-label={`Interview ${i + 1}`} className={i === idx ? "on" : ""} onClick={() => setIdx(i)} />
        ))}
      </div>
    </div>
  );
}

export default function Landing() {
  const today = new Date().toLocaleDateString([], { weekday: "long", day: "numeric", month: "long", year: "numeric" });
  return (
    <>
      <header className="cover-top">
        <div className="wrap cover-top-in">
          <span className="cover-date">{today} · Lahore — London — Kyoto</span>
          <nav className="topnav">
            <a href="#index">The index</a><a href="#portraits">Portraits</a>
            <a href="#honesty">Honest engines</a><a href="#subscribe">Subscribe</a><a href="#faq">FAQ</a>
          </nav>
          <Link href="/login" className="btn btn-sm">Enter — free</Link>
        </div>
      </header>

      {/* ---------- magazine cover ---------- */}
      <section className="cover wrap">
        <div className="masthead-big rise">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img className="brand-logo lg" src="/logo.png" alt="OmniChat champagne crest" />
          <h1 className="wordmark">Omni<em>Chat</em></h1>
          <p className="cover-strap">The champagne salon for language models · Issue № 11 · Live free AI inside</p>
        </div>
        <div className="cover-grid">
          <div className="cover-lines rise">
            <p className="cover-line"><b>10</b><span>models on the list — GPT, Claude, Gemini, Llama &amp; friends</span></p>
            <p className="cover-line"><b>$0</b><span>live free AI, no key, no card — labelled honestly</span></p>
            <p className="cover-line"><b>06</b><span>resident personas, from Lahore to Edinburgh</span></p>
            <p className="cover-line plum"><b>01</b><span>rule: every answer names the engine that wrote it</span></p>
            <div className="hero-ctas">
              <Link href="/login" className="btn">Start chatting — free</Link>
              <a href="#index" className="btn btn-ghost">Read the index</a>
            </div>
            <p className="hero-note">Demo login <b>demo@omnichat.app</b> / <b>demo1234</b> · pre-filled</p>
          </div>
          <figure className="cover-photo rise">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={HERO_PHOTO} alt="Fashion editorial portrait in warm light" />
            <figcaption>Cover story — one table, every model worth talking to. Photography via Unsplash.</figcaption>
          </figure>
          <Interview />
        </div>
        <div className="cover-strip" aria-hidden="true">
          {COVER_PHOTOS.slice(0, 5).map((src, i) => (
            // eslint-disable-next-line @next/next/no-img-element
            <img key={i} src={src} alt="" loading="lazy" style={{ animationDelay: `${i * 90}ms` }} />
          ))}
        </div>
      </section>

      {/* ---------- editorial index of models ---------- */}
      <section className="section wrap" id="index">
        <p className="kicker">Chapter one · The list</p>
        <h2 className="spread-title">An index of <em>ten names</em></h2>
        <p className="lede">Hover a name to see its portrait. By default the <b>live free engine</b> answers for
          whichever name you pick — and the reply says so. Save a provider key and the real named model takes the chair.</p>
        <div className="index-list">
          {MODELS.map((m, i) => (
            <article key={m.id} className="index-row">
              <span className="index-num">{String(i + 1).padStart(2, "0")}</span>
              <div className="index-main">
                <h3>{m.name}</h3>
                <p>{m.notes}</p>
                <div className="bar-row"><span>Speed</span><span className="bar gold"><i style={{ width: `${m.speed}%` }} /></span><span>{m.speed}</span></div>
                <div className="bar-row"><span>Quality</span><span className="bar plum"><i style={{ width: `${m.quality}%` }} /></span><span>{m.quality}</span></div>
              </div>
              <div className="index-spec">
                <span>{m.provider}{m.freeTier ? " · free key" : ""}</span>
                <span>Context <b>{fmtCtx(m.context)}</b></span>
                <span><b>${m.priceIn}</b> in · <b>${m.priceOut}</b> out /1M</span>
                <span className="index-vintage">{m.vintage}</span>
              </div>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img className="index-photo" src={COVER_PHOTOS[i % COVER_PHOTOS.length]} alt="" loading="lazy" />
            </article>
          ))}
        </div>
      </section>

      {/* ---------- portrait spread ---------- */}
      <section className="section wrap" id="portraits">
        <p className="kicker">Chapter two · The residents</p>
        <h2 className="spread-title">Six portraits, <em>six ways of thinking</em></h2>
        <p className="lede">A persona is a system prompt plus a temperature — sent to the live engine with every
          message, and shaping demo answers when offline. Write your own in a minute.</p>
        <div className="portrait-spread">
          {SEED_PERSONAS.map((p, i) => (
            <article key={p.id} className={`portrait ${i % 3 === 1 ? "tall" : ""}`}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={p.avatar.replace("w=400", "w=800")} alt={`Portrait of ${p.name}`} loading="lazy" />
              <div className="portrait-cap">
                <span className="portrait-num">{String(i + 1).padStart(2, "0")}</span>
                <h3>{p.name}</h3>
                <div className="role">{p.role} · temp {p.temperature.toFixed(2)}</div>
                <p>{p.blurb}</p>
              </div>
            </article>
          ))}
        </div>
      </section>

      {/* ---------- honesty spread ---------- */}
      <section className="section wrap" id="honesty">
        <div className="honesty-grid">
          <div>
            <p className="kicker">Chapter three · No disguises</p>
            <h2 className="spread-title">Three engines, <em>labelled in print</em></h2>
            <ul className="feature-list">
              <li><span className="n">i.</span><div><b>Live free AI</b><span>Real LLM answers via Pollinations' keyless endpoint. Rate-limited, so calls queue politely; cost $0.00, printed under every reply.</span></div></li>
              <li><span className="n">ii.</span><div><b>Your own key</b><span>Groq and Gemini keys are free; OpenAI/Anthropic work too. Then the real named model answers and list-price cost is metered exactly.</span></div></li>
              <li><span className="n">iii.</span><div><b>Demo engine</b><span>Offline in your browser: exact maths, extractive summaries, templated code, phrasebook Urdu. Used in compare mode's second chair — and labelled.</span></div></li>
              <li><span className="n">iv.</span><div><b>Compare, fairly</b><span>One prompt, two chairs, each card naming its actual engine. Vote; standings are kept in Usage.</span></div></li>
            </ul>
          </div>
          <figure className="honesty-photo">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={COVER_PHOTOS[3]} alt="Editorial fashion photograph" loading="lazy" />
            <figcaption>“The label is part of the garment.” — house rule № 1</figcaption>
          </figure>
        </div>
      </section>

      {/* ---------- subscription card ---------- */}
      <section className="section wrap" id="subscribe">
        <p className="kicker">Chapter four · Membership</p>
        <h2 className="spread-title">Subscribe to <em>the salon</em></h2>
        <p className="lede">The demo is the product — everything works today, free, in your browser.
          The card below shows how a hosted edition would price the same room.</p>
        <div className="sub-card">
          <div className="sub-head">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img className="brand-logo" src="/logo.png" alt="" />
            <div><b className="serif">OmniChat</b><span>Subscription card · cut along the line ✂</span></div>
            <span className="sub-issue">№ 11</span>
          </div>
          <div className="sub-cols">
            <div className="sub-col">
              <h3>Guest</h3><div className="price">$0</div><div className="per">forever, no card</div>
              <ul><li>Live free AI, all 10 names</li><li>6 resident personas</li><li>Compare mode + voting</li><li>Your data stays in your browser</li></ul>
              <Link href="/login" className="btn btn-ghost">Walk in</Link>
            </div>
            <div className="sub-col featured">
              <h3>Member</h3><div className="price">$8</div><div className="per">per month, hosted</div>
              <ul><li>Bring-your-own-key, synced devices</li><li>Unlimited personas &amp; prompts</li><li>Usage analytics and budgets</li><li>Priority support from a human</li></ul>
              <Link href="/login" className="btn">Try the demo first</Link>
            </div>
            <div className="sub-col">
              <h3>Patron</h3><div className="price">$24</div><div className="per">per month, hosted</div>
              <ul><li>Team salons, shared personas</li><li>Admin cost controls per seat</li><li>SSO and audit log</li><li>Self-host the FastAPI gateway</li></ul>
              <Link href="/login" className="btn btn-ghost">See it working</Link>
            </div>
          </div>
        </div>
      </section>

      <section className="section wrap" id="faq" style={{ paddingTop: 0 }}>
        <p className="kicker" style={{ textAlign: "center" }}>Appendix</p>
        <h2 className="spread-title" style={{ textAlign: "center" }}>Questions, <em>answered plainly</em></h2>
        <div className="faq">
          <details><summary>Is the free AI really live? Which model answers?</summary>
            <p>Yes — answers come from Pollinations' keyless text endpoint (its “openai” route) directly from your browser. It is rate-limited, so OmniChat queues calls a few seconds apart and falls back to the labelled demo engine if the free tier is busy. It is never presented as GPT-5 or Claude; the engine line under each reply tells the truth.</p></details>
          <details><summary>How do I get the real named models?</summary>
            <p>Save a provider key in Settings and switch the engine to “My own key”. Groq (Llama, DeepSeek) and Google AI Studio (Gemini) issue free keys without a card; OpenAI and Anthropic keys work if you have them. Keys never leave your browser.</p></details>
          <details><summary>How is cost calculated?</summary>
            <p>Free-engine and demo replies cost $0.00 and are recorded that way. On your own key, tokens are estimated at roughly four characters per token and multiplied by the model's published price per million tokens.</p></details>
          <details><summary>Can I take my conversations with me?</summary>
            <p>Export any conversation as Markdown or JSON, import JSON back in, branch a thread from any message, attach text files as context, and search across everything you have ever asked.</p></details>
        </div>
      </section>

      <footer className="footer">
        <div className="wrap cols">
          <div>
            <div className="logo logo-row">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img className="brand-logo sm" src="/logo.png" alt="" />Omni<em>Chat</em>
            </div>
            <p>Colophon: set in Instrument Serif &amp; Inter.<br />Printed on pearl ivory, bound in champagne.</p>
          </div>
          <div>
            <p><b>The issue</b></p>
            <p><a href="#index">The index</a><br /><a href="#portraits">Portraits</a><br /><a href="#subscribe">Subscribe</a></p>
          </div>
          <div>
            <p><b>Fine print</b></p>
            <p>Original code, inspired by the multi-model<br />workspace pattern of LibreChat (MIT).<br />Demo data lives in your browser only.</p>
          </div>
        </div>
      </footer>
    </>
  );
}
