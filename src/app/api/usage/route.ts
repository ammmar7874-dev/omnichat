import { NextResponse } from "next/server";
import { USAGE_SEED } from "@/lib/data";
export function GET() {
  const totalTokens = USAGE_SEED.reduce((a, u) => a + u.tokens, 0);
  const totalCost = Number(USAGE_SEED.reduce((a, u) => a + u.cost, 0).toFixed(3));
  return NextResponse.json({ days: USAGE_SEED.length, totalTokens, totalCost, usage: USAGE_SEED });
}
