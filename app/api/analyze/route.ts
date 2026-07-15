import { NextRequest, NextResponse } from "next/server";
import { loadConfig } from "@/lib/store";
import {
  getPullRequest,
  getChangedFiles,
  getPullRequestComments,
  GitHubError,
} from "@/lib/github";
import { resolveDocumentation } from "@/lib/docs";
import { analyzeDocGaps, renderComment } from "@/lib/analyzer";
import { logger } from "@/lib/logger";

export const runtime = "nodejs";

/**
 * Analyze a PR for documentation gaps. Fetches the PR's metadata, diff, and
 * comments, compares them against the baseline documentation, and returns the
 * suggested additions/edits plus a ready-to-post comment body. Read-only —
 * posting the comment is a separate, explicit action.
 */
export async function POST(req: NextRequest) {
  const config = loadConfig();
  if (!config) {
    return NextResponse.json({ error: "Not connected. Set a token and repo in Settings first." }, { status: 400 });
  }

  let body: { pr?: number | string };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const prNumber = Number(body.pr);
  if (!Number.isInteger(prNumber) || prNumber <= 0) {
    return NextResponse.json({ error: "A positive PR number is required" }, { status: 400 });
  }

  const { githubToken, repoOwner, repoName } = config;

  try {
    logger.info("analyze.started", { repo: `${repoOwner}/${repoName}`, pr: prNumber });

    const [pr, files, comments] = await Promise.all([
      getPullRequest(githubToken, repoOwner, repoName, prNumber),
      getChangedFiles(githubToken, repoOwner, repoName, prNumber),
      getPullRequestComments(githubToken, repoOwner, repoName, prNumber),
    ]);

    const doc = await resolveDocumentation(config);
    const report = analyzeDocGaps({ pr, files, comments, documentation: doc.content });
    const commentBody = renderComment(pr, report);

    logger.info("analyze.completed", {
      repo: `${repoOwner}/${repoName}`,
      pr: prNumber,
      engine: report.engine,
      docSource: doc.source,
      suggestions: report.suggestions.length,
      filesChanged: files.length,
    });

    return NextResponse.json({
      pr,
      report,
      commentBody,
      filesChanged: files.length,
      docSource: doc.source,
      docLabel: doc.label,
    });
  } catch (err) {
    const status = err instanceof GitHubError ? err.status : 500;
    const message =
      status === 404
        ? `PR #${prNumber} not found in ${repoOwner}/${repoName}.`
        : err instanceof Error
          ? err.message
          : "Analysis failed.";
    logger.error("analyze.failed", { repo: `${repoOwner}/${repoName}`, pr: prNumber, status });
    return NextResponse.json({ error: message }, { status: status === 404 ? 404 : 502 });
  }
}
