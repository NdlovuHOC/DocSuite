import { NextResponse } from "next/server";
import { readRecentLogs } from "@/lib/logger";

export const runtime = "nodejs";

export async function GET() {
  return NextResponse.json({ entries: readRecentLogs(100) });
}
