import { NextRequest, NextResponse } from "next/server";
import { readDocumentation, writeDocumentation } from "@/lib/docs";
import { logger } from "@/lib/logger";

export const runtime = "nodejs";

export async function GET() {
  return NextResponse.json({ content: readDocumentation() });
}

export async function PUT(req: NextRequest) {
  let body: { content?: string };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }
  if (typeof body.content !== "string") {
    return NextResponse.json({ error: "content (string) is required" }, { status: 400 });
  }
  writeDocumentation(body.content);
  logger.info("documentation.updated", { bytes: body.content.length });
  return NextResponse.json({ content: body.content });
}
