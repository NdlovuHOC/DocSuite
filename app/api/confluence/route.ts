import { NextRequest, NextResponse } from "next/server";
import { loadConfig, saveConfig, toPublicConfig, type AppConfig } from "@/lib/store";
import { verifyConfluence, normalizeBaseUrl, parsePageId, ConfluenceError } from "@/lib/confluence";
import { logger } from "@/lib/logger";

export const runtime = "nodejs";

/**
 * Connect a Confluence Cloud page as the baseline documentation source, or
 * disconnect and revert to the local doc. Credentials are validated against
 * the page before being stored (in-app, never in .env).
 */
export async function POST(req: NextRequest) {
  let body: {
    disconnect?: boolean;
    baseUrl?: string;
    email?: string;
    token?: string;
    pageId?: string;
  };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const existing = loadConfig();

  // Disconnect: drop the Confluence config and switch the doc source to local.
  if (body.disconnect) {
    if (existing) {
      const next: AppConfig = { ...existing, docSource: "local" };
      delete next.confluence;
      saveConfig(next);
      logger.info("confluence.disconnected");
      return NextResponse.json(toPublicConfig(next));
    }
    return NextResponse.json(toPublicConfig(existing));
  }

  const baseUrl = normalizeBaseUrl(body.baseUrl ?? "");
  const email = (body.email ?? "").trim();
  const pageId = parsePageId(body.pageId ?? "");
  // Keep the stored token when only the page/base is being changed.
  const token = (body.token ?? "").trim() || existing?.confluence?.token || "";

  if (!baseUrl || !email || !token || !pageId) {
    return NextResponse.json(
      { error: "baseUrl, email, token, and pageId are all required" },
      { status: 400 },
    );
  }

  try {
    const { title } = await verifyConfluence({ baseUrl, email, token, pageId });
    const config: AppConfig = {
      ...(existing ?? { githubToken: "", repoOwner: "", repoName: "" }),
      docSource: "confluence",
      confluence: {
        baseUrl,
        email,
        token,
        pageId,
        pageTitle: title,
        connectedAt: new Date().toISOString(),
      },
    };
    saveConfig(config);
    logger.info("confluence.connected", { pageId, title });
    return NextResponse.json(toPublicConfig(config));
  } catch (err) {
    const status = err instanceof ConfluenceError ? err.status : 500;
    const message =
      status === 401
        ? "Confluence rejected the credentials (check the email + API token)."
        : status === 404
          ? "Page not found, or the token can't access it."
          : err instanceof Error
            ? err.message
            : "Failed to verify Confluence access.";
    logger.warn("confluence.connect_failed", { pageId, status });
    return NextResponse.json(
      { error: message },
      { status: status === 401 || status === 404 ? 400 : 502 },
    );
  }
}
