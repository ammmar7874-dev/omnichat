import { NextResponse } from "next/server";
import { MODELS } from "@/lib/data";
export function GET() {
  return NextResponse.json({ count: MODELS.length, models: MODELS });
}
