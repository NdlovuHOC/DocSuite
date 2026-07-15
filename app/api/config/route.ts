import { NextRequest, NextResponse } from "next/server";
import { loadConfig, saveConfig, toPublicConfig, type AppConfig } from "@/lib/store";
import { verifyRepoAccess, GitHubError } from "@/lib/github";
import { logger } from "@/lib/logger";

export const runtime = "nodejs";

/** Current config, token stripped. */
export async function GET() {
  return NextResponse.json(toPublicConfig(loadConfig()));
}

/**
 * Save the GitHub token + target repo. This is the "grant permission to access
 * a repo" step: the token is validated against the repo before it's stored, so
 * the app never persists a credential it can't actually use.
 */
export async function POST(req: NextRequest) {
  let body: { githubToken?: string; repoOwner?: string; repoName?: string };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const repoOwner = (body.repoOwner ?? "").trim();
  const repoName = (body.repoName ?? "").trim();
  const existing = loadConfig();
  // Allow keeping the stored token when only the repo is being changed.
  const githubToken = (body.githubToken ?? "").trim() || existing?.githubToken || "";

  if (!githubToken || !repoOwner || !repoName) {
    return NextResponse.json(
      { error: "githubToken, repoOwner, and repoName are all required" },
      { status: 400 },
    );
  }

  try {
    const access = await verifyRepoAccess(githubToken, repoOwner, repoName);
    const config: AppConfig = {
      // Preserve any Confluence connection / doc-source selection.
      ...existing,
      githubToken,
      repoOwner,
      repoName,
      connectedLogin: access.login,
      connectedAt: new Date().toISOString(),
    };
    saveConfig(config);
    logger.info("config.connected", {
      repo: access.repoFullName,
      login: access.login,
      canPush: access.permissions?.push ?? false,
    });
    return NextResponse.json(toPublicConfig(config));
  } catch (err) {
    const status = err instanceof GitHubError ? err.status : 500;
    const message =
      status === 404
        ? "Repository not found, or the token can't access it."
        : status === 401
          ? "GitHub rejected the token (invalid or expired)."
          : err instanceof Error
            ? err.message
            : "Failed to verify repository access.";
    logger.warn("config.connect_failed", { repoOwner, repoName, status });
    return NextResponse.json({ error: message }, { status: status === 401 || status === 404 ? 400 : 502 });
  }
}
