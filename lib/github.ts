import { logger } from "./logger";

/**
 * Minimal GitHub REST client over fetch — no SDK dependency. The token is
 * passed in by the caller (loaded from the app config store), never read from
 * the environment, and is never logged.
 */
const API = "https://api.github.com";

function headers(token: string, accept = "application/vnd.github+json") {
  return {
    Authorization: `Bearer ${token}`,
    Accept: accept,
    "X-GitHub-Api-Version": "2022-11-28",
    "User-Agent": "doc-suite",
  };
}

export class GitHubError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = "GitHubError";
  }
}

async function gh<T>(token: string, pathname: string, accept?: string): Promise<T> {
  const res = await fetch(`${API}${pathname}`, { headers: headers(token, accept) });
  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    throw new GitHubError(`GitHub ${res.status} on ${pathname}: ${detail.slice(0, 200)}`, res.status);
  }
  // The diff media type returns text, not JSON.
  if (accept === "application/vnd.github.v3.diff") {
    return (await res.text()) as unknown as T;
  }
  return (await res.json()) as T;
}

export interface RepoAccess {
  login: string;
  repoFullName: string;
  permissions?: Record<string, boolean>;
}

/**
 * The "grant permission to access a repo" check: confirm the token is valid
 * and can see the target repo. Returns the authenticated login so the app can
 * show who it's acting as.
 */
export async function verifyRepoAccess(
  token: string,
  owner: string,
  repo: string,
): Promise<RepoAccess> {
  const user = await gh<{ login: string }>(token, "/user");
  const repoInfo = await gh<{ full_name: string; permissions?: Record<string, boolean> }>(
    token,
    `/repos/${owner}/${repo}`,
  );
  return { login: user.login, repoFullName: repoInfo.full_name, permissions: repoInfo.permissions };
}

export interface PullRequestMeta {
  number: number;
  title: string;
  body: string | null;
  authorLogin: string;
  state: string;
  htmlUrl: string;
  headRef: string;
  baseRef: string;
}

export interface ChangedFile {
  filename: string;
  status: string;
  additions: number;
  deletions: number;
  patch?: string;
}

export interface IssueComment {
  author: string;
  body: string;
  createdAt: string;
}

export async function getPullRequest(
  token: string,
  owner: string,
  repo: string,
  number: number,
): Promise<PullRequestMeta> {
  const pr = await gh<{
    number: number;
    title: string;
    body: string | null;
    user: { login: string };
    state: string;
    html_url: string;
    head: { ref: string };
    base: { ref: string };
  }>(token, `/repos/${owner}/${repo}/pulls/${number}`);

  return {
    number: pr.number,
    title: pr.title,
    body: pr.body,
    authorLogin: pr.user?.login ?? "unknown",
    state: pr.state,
    htmlUrl: pr.html_url,
    headRef: pr.head?.ref ?? "",
    baseRef: pr.base?.ref ?? "",
  };
}

export async function getChangedFiles(
  token: string,
  owner: string,
  repo: string,
  number: number,
): Promise<ChangedFile[]> {
  // GitHub caps at 3000 files across 100/page; one page is plenty for the MVP.
  const files = await gh<
    { filename: string; status: string; additions: number; deletions: number; patch?: string }[]
  >(token, `/repos/${owner}/${repo}/pulls/${number}/files?per_page=100`);
  return files.map((f) => ({
    filename: f.filename,
    status: f.status,
    additions: f.additions,
    deletions: f.deletions,
    patch: f.patch,
  }));
}

export async function getPullRequestComments(
  token: string,
  owner: string,
  repo: string,
  number: number,
): Promise<IssueComment[]> {
  const comments = await gh<{ user: { login: string }; body: string; created_at: string }[]>(
    token,
    `/repos/${owner}/${repo}/issues/${number}/comments?per_page=100`,
  );
  return comments.map((c) => ({
    author: c.user?.login ?? "unknown",
    body: c.body ?? "",
    createdAt: c.created_at,
  }));
}

/**
 * Post a comment on the PR (PRs are issues for the comments API). This is the
 * "message the person who made the PR" step — the caller @-mentions the author
 * in the body. Outward-facing, so the UI only calls it on an explicit click.
 */
export async function postPullRequestComment(
  token: string,
  owner: string,
  repo: string,
  number: number,
  body: string,
): Promise<{ htmlUrl: string }> {
  const res = await fetch(`${API}/repos/${owner}/${repo}/issues/${number}/comments`, {
    method: "POST",
    headers: { ...headers(token), "Content-Type": "application/json" },
    body: JSON.stringify({ body }),
  });
  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    throw new GitHubError(`GitHub ${res.status} posting comment: ${detail.slice(0, 200)}`, res.status);
  }
  const data = (await res.json()) as { html_url: string };
  logger.info("github.comment_posted", { owner, repo, number });
  return { htmlUrl: data.html_url };
}
