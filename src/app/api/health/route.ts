import { NextResponse } from "next/server";
export function GET() {
  return NextResponse.json({ status: "ok", service: "omnichat", mode: "live-free-ai-default", engines: ["pollinations-free", "byok", "demo"], version: "1.0.0", time: new Date().toISOString() });
}
