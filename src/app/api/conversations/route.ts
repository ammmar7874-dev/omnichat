import { NextResponse } from "next/server";
import { SEED_CONVERSATIONS } from "@/lib/data";
export function GET() {
  const conversations = SEED_CONVERSATIONS.map(({ messages, ...rest }) => ({
    ...rest,
    messageCount: messages.length,
    totalCost: Number(messages.reduce((a, m) => a + (m.cost ?? 0), 0).toFixed(6)),
  }));
  return NextResponse.json({ count: conversations.length, conversations });
}
