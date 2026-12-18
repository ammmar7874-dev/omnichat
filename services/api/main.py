"""
OmniChat — FastAPI chat gateway (production companion service).

The Next.js app runs standalone in demo/BYOK mode. This service is the
server-side gateway for a hosted deployment: it routes one chat request to
the right provider, streams tokens back as Server-Sent Events, counts
tokens, and prices every reply from a single catalog.

Run (free, local):
    pip install -r requirements.txt
    uvicorn main:app --reload --port 8000

Provider keys come from the environment (never hard-code):
    GROQ_API_KEY, GEMINI_API_KEY, OPENAI_API_KEY, ANTHROPIC_API_KEY
Without a key the gateway answers from a small offline demo engine so the
streaming contract can be tested end to end for free.
"""

from __future__ import annotations

import asyncio
import json
import os
import re
import time
from typing import AsyncIterator, Literal

import httpx
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field

app = FastAPI(title="OmniChat Gateway", version="1.0.0")
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:3000"],
    allow_methods=["*"],
    allow_headers=["*"],
)

# ---------------------------------------------------------------- catalog
# price = USD per 1M tokens (input, output), mirroring src/lib/data.ts
MODELS: dict[str, dict] = {
    "gpt-5":          {"provider": "OpenAI",    "api_model": "gpt-5",                              "context": 400_000,   "price": (1.25, 10.0)},
    "gpt-5-mini":     {"provider": "OpenAI",    "api_model": "gpt-5-mini",                         "context": 400_000,   "price": (0.25, 2.0)},
    "claude-sonnet":  {"provider": "Anthropic", "api_model": "claude-sonnet-4-5",                  "context": 1_000_000, "price": (3.0, 15.0)},
    "claude-haiku":   {"provider": "Anthropic", "api_model": "claude-haiku-4-5",                   "context": 200_000,   "price": (1.0, 5.0)},
    "gemini-pro":     {"provider": "Google",    "api_model": "gemini-2.5-pro",                     "context": 1_048_576, "price": (1.25, 10.0)},
    "gemini-flash":   {"provider": "Google",    "api_model": "gemini-2.5-flash",                   "context": 1_048_576, "price": (0.30, 2.5)},
    "llama-groq":     {"provider": "Groq",      "api_model": "llama-3.3-70b-versatile",            "context": 131_072,   "price": (0.59, 0.79)},
    "llama-scout":    {"provider": "Groq",      "api_model": "meta-llama/llama-4-scout-17b-16e-instruct", "context": 131_072, "price": (0.11, 0.34)},
    "mistral-large":  {"provider": "Mistral",   "api_model": "mistral-large-latest",               "context": 256_000,   "price": (2.0, 6.0)},
    "deepseek":       {"provider": "Groq",      "api_model": "deepseek-r1-distill-llama-70b",      "context": 131_072,   "price": (0.75, 0.99)},
}

PROVIDER_ENV = {
    "Groq": "GROQ_API_KEY",
    "Google": "GEMINI_API_KEY",
    "OpenAI": "OPENAI_API_KEY",
    "Anthropic": "ANTHROPIC_API_KEY",
    "Mistral": "MISTRAL_API_KEY",
}

OPENAI_COMPAT_BASE = {
    "Groq": "https://api.groq.com/openai/v1",
    "OpenAI": "https://api.openai.com/v1",
    "Mistral": "https://api.mistral.ai/v1",
}


def count_tokens(text: str) -> int:
    """Consistent ~4 chars/token estimate (swap for tiktoken in production)."""
    return max(1, (len(text) + 3) // 4)


def price_reply(model_id: str, tokens_in: int, tokens_out: int) -> float:
    price_in, price_out = MODELS[model_id]["price"]
    return round(tokens_in / 1e6 * price_in + tokens_out / 1e6 * price_out, 6)


# ---------------------------------------------------------------- schemas
class ChatTurn(BaseModel):
    role: Literal["user", "assistant"]
    content: str


class ChatRequest(BaseModel):
    model_id: str = "gemini-flash"
    messages: list[ChatTurn] = Field(min_length=1)
    system_prompt: str = ""
    temperature: float = Field(default=0.7, ge=0, le=2)
    stream: bool = True


class ChatResponse(BaseModel):
    model_id: str
    provider: str
    live: bool
    content: str
    tokens_in: int
    tokens_out: int
    cost_usd: float
    latency_ms: int


# ------------------------------------------------------------- demo engine
def demo_reply(prompt: str) -> str:
    """Tiny offline engine so the gateway works with zero keys."""
    pct = re.search(r"([\d,.]+)\s*%\s*of\s*([\d,.]+)", prompt, re.I)
    if pct:
        p, base = float(pct[1].replace(",", "")), float(pct[2].replace(",", ""))
        return f"{p:g}% of {base:,.0f} = {p / 100 * base:,.2f}. Computed exactly by the gateway demo engine."
    return (
        "Demo gateway reply — set GROQ_API_KEY or GEMINI_API_KEY (both free) "
        "and this same endpoint streams live model tokens instead. "
        f"You asked: “{prompt[:160]}”"
    )


# ---------------------------------------------------------- provider calls
async def stream_openai_compat(model: dict, key: str, req: ChatRequest) -> AsyncIterator[str]:
    messages = ([{"role": "system", "content": req.system_prompt}] if req.system_prompt else []) + [
        m.model_dump() for m in req.messages
    ]
    async with httpx.AsyncClient(timeout=120) as client:
        async with client.stream(
            "POST",
            f"{OPENAI_COMPAT_BASE[model['provider']]}/chat/completions",
            headers={"Authorization": f"Bearer {key}"},
            json={"model": model["api_model"], "messages": messages,
                  "temperature": req.temperature, "stream": True},
        ) as res:
            res.raise_for_status()
            async for line in res.aiter_lines():
                if not line.startswith("data:"):
                    continue
                data = line[5:].strip()
                if not data or data == "[DONE]":
                    continue
                delta = json.loads(data)["choices"][0]["delta"].get("content") or ""
                if delta:
                    yield delta


async def stream_gemini(model: dict, key: str, req: ChatRequest) -> AsyncIterator[str]:
    url = (f"https://generativelanguage.googleapis.com/v1beta/models/"
           f"{model['api_model']}:streamGenerateContent?alt=sse&key={key}")
    body: dict = {
        "contents": [
            {"role": "model" if m.role == "assistant" else "user",
             "parts": [{"text": m.content}]}
            for m in req.messages
        ],
        "generationConfig": {"temperature": req.temperature},
    }
    if req.system_prompt:
        body["systemInstruction"] = {"parts": [{"text": req.system_prompt}]}
    async with httpx.AsyncClient(timeout=120) as client:
        async with client.stream("POST", url, json=body) as res:
            res.raise_for_status()
            async for line in res.aiter_lines():
                if not line.startswith("data:"):
                    continue
                chunk = json.loads(line[5:])
                parts = chunk["candidates"][0]["content"]["parts"]
                text = "".join(p.get("text", "") for p in parts)
                if text:
                    yield text


async def stream_anthropic(model: dict, key: str, req: ChatRequest) -> AsyncIterator[str]:
    body: dict = {
        "model": model["api_model"], "max_tokens": 2048,
        "temperature": req.temperature, "stream": True,
        "messages": [m.model_dump() for m in req.messages],
    }
    if req.system_prompt:
        body["system"] = req.system_prompt
    async with httpx.AsyncClient(timeout=120) as client:
        async with client.stream(
            "POST", "https://api.anthropic.com/v1/messages",
            headers={"x-api-key": key, "anthropic-version": "2023-06-01"},
            json=body,
        ) as res:
            res.raise_for_status()
            async for line in res.aiter_lines():
                if not line.startswith("data:"):
                    continue
                event = json.loads(line[5:])
                if event.get("type") == "content_block_delta":
                    text = event["delta"].get("text", "")
                    if text:
                        yield text


async def route_stream(model_id: str, req: ChatRequest) -> AsyncIterator[tuple[str, bool]]:
    """Yield (text_piece, live). Falls back to the demo engine without a key."""
    model = MODELS[model_id]
    key = os.environ.get(PROVIDER_ENV[model["provider"]], "").strip()
    if not key:
        text = demo_reply(req.messages[-1].content)
        for i in range(0, len(text), 24):
            yield text[i:i + 24], False
            await asyncio.sleep(0.02)
        return
    if model["provider"] in OPENAI_COMPAT_BASE:
        source = stream_openai_compat(model, key, req)
    elif model["provider"] == "Google":
        source = stream_gemini(model, key, req)
    else:
        source = stream_anthropic(model, key, req)
    async for piece in source:
        yield piece, True


# ------------------------------------------------------------------ routes
@app.get("/health")
def health() -> dict:
    return {
        "status": "ok",
        "service": "omnichat-gateway",
        "providers_configured": [p for p, env in PROVIDER_ENV.items() if os.environ.get(env)],
    }


@app.get("/models")
def list_models() -> dict:
    return {"count": len(MODELS), "models": [{"id": k, **v} for k, v in MODELS.items()]}


@app.post("/chat", response_model=ChatResponse)
async def chat(req: ChatRequest) -> ChatResponse:
    if req.model_id not in MODELS:
        raise HTTPException(404, f"Unknown model '{req.model_id}' — see GET /models")
    started = time.perf_counter()
    pieces, live = [], False
    async for piece, is_live in route_stream(req.model_id, req):
        pieces.append(piece)
        live = is_live
    content = "".join(pieces)
    tokens_in = sum(count_tokens(m.content) for m in req.messages) + count_tokens(req.system_prompt)
    tokens_out = count_tokens(content)
    return ChatResponse(
        model_id=req.model_id,
        provider=MODELS[req.model_id]["provider"],
        live=live,
        content=content,
        tokens_in=tokens_in,
        tokens_out=tokens_out,
        cost_usd=price_reply(req.model_id, tokens_in, tokens_out),
        latency_ms=int((time.perf_counter() - started) * 1000),
    )


@app.post("/chat/stream")
async def chat_stream(req: ChatRequest) -> StreamingResponse:
    """SSE: `data: {"delta": "..."}` frames, then a final usage frame."""
    if req.model_id not in MODELS:
        raise HTTPException(404, f"Unknown model '{req.model_id}' — see GET /models")

    async def events() -> AsyncIterator[str]:
        started = time.perf_counter()
        full, live = "", False
        try:
            async for piece, is_live in route_stream(req.model_id, req):
                full += piece
                live = is_live
                yield f"data: {json.dumps({'delta': piece})}\n\n"
        except httpx.HTTPStatusError as exc:
            yield f"data: {json.dumps({'error': f'provider replied {exc.response.status_code}'})}\n\n"
            return
        tokens_in = sum(count_tokens(m.content) for m in req.messages) + count_tokens(req.system_prompt)
        tokens_out = count_tokens(full)
        usage = {
            "done": True, "live": live, "tokens_in": tokens_in, "tokens_out": tokens_out,
            "cost_usd": price_reply(req.model_id, tokens_in, tokens_out),
            "latency_ms": int((time.perf_counter() - started) * 1000),
        }
        yield f"data: {json.dumps(usage)}\n\n"

    return StreamingResponse(events(), media_type="text/event-stream")
