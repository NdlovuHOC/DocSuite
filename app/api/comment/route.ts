import { NextRequest, NextResponse } from "next/server";
import { loadConfig } from "@/lib/store";
import { postPullRequestComment, GitHubError } from "@/lib/github";
import { logger } from "@/lib/logger";

export const runtime = "nodejs";

/**
 * Post the suggested documentation updates as a comment on the PR, addressed
 * to the author. Outward-facing action — the UI only calls this on an explicit
 * "Post to PR" click, never automatically.
 */
export async function POST(req: NextRequest) {
  const config = loadConfig();
  if (!config) {
    return NextResponse.json({ error: "Not connected. Set a token and repo in Settings first." }, { status: 400 });
  }

  let body: { pr?: number | string; body?: string };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const prNumber = Number(body.pr);
  const commentBody = (body.body ?? "").trim();
  if (!Number.isInteger(prNumber) || prNumber <= 0) {
    return NextResponse.json({ error: "A positive PR number is required" }, { status: 400 });
  }
  if (!commentBody) {
    return NextResponse.json({ error: "A non-empty comment body is required" }, { status: 400 });
  }

  const { githubToken, repoOwner, repoName } = config;
  try {
    const { htmlUrl } = await postPullRequestComment(
      githubToken,
      repoOwner,
      repoName,
      prNumber,
      commentBody,
    );
    return NextResponse.json({ htmlUrl });
  } catch (err) {
    const status = err instanceof GitHubError ? err.status : 500;
    const message =
      status === 403
        ? "GitHub rejected the comment — the token likely lacks write access to this repo."
        : err instanceof Error
          ? err.message
          : "Failed to post comment.";
    logger.error("comment.failed", { repo: `${repoOwner}/${repoName}`, pr: prNumber, status });
    return NextResponse.json({ error: message }, { status: status === 403 ? 403 : 502 });
  }
}
