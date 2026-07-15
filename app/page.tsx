"use client";

import { useEffect, useState } from "react";
import Link from "next/link";

interface Suggestion {
  action: "add" | "edit";
  target: string;
  title: string;
  rationale: string;
}
interface Report {
  engine: string;
  summary: string;
  suggestions: Suggestion[];
}
interface PrMeta {
  number: number;
  title: string;
  authorLogin: string;
  htmlUrl: string;
  headRef: string;
}
interface AnalyzeResult {
  pr: PrMeta;
  report: Report;
  commentBody: string;
  filesChanged: number;
  docSource: "local" | "confluence";
  docLabel: string;
}
interface PublicConfig {
  repoOwner: string;
  repoName: string;
  hasToken: boolean;
}

export default function AnalyzePage() {
  const [config, setConfig] = useState<PublicConfig | null>(null);
  const [pr, setPr] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<AnalyzeResult | null>(null);
  const [posting, setPosting] = useState(false);
  const [postedUrl, setPostedUrl] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/config")
      .then((r) => r.json())
      .then(setConfig)
      .catch(() => {});
  }, []);

  async function analyze(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    setResult(null);
    setPostedUrl(null);
    try {
      const res = await fetch("/api/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pr }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Analysis failed.");
      setResult(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Analysis failed.");
    } finally {
      setLoading(false);
    }
  }

  async function postComment() {
    if (!result) return;
    setPosting(true);
    setError(null);
    try {
      const res = await fetch("/api/comment", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pr: result.pr.number, body: result.commentBody }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Failed to post comment.");
      setPostedUrl(data.htmlUrl);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to post comment.");
    } finally {
      setPosting(false);
    }
  }

  const connected = config?.hasToken;

  return (
    <div>
      <h1 className="text-2xl font-semibold">Analyze a pull request</h1>
      <p className="mt-2 text-sm text-foreground/70">
        Enter a PR number. Doc Suite reads its diff and comments, compares them against your baseline
        documentation, and proposes the additions or edits needed to keep the docs current.
      </p>

      {!connected ? (
        <div className="mt-6 rounded-lg border border-amber-500/40 bg-amber-500/5 p-4 text-sm">
          No repository connected yet.{" "}
          <Link href="/settings" className="font-medium underline">
            Connect one in Settings
          </Link>{" "}
          to get started.
        </div>
      ) : (
        <form onSubmit={analyze} className="mt-6 flex items-end gap-3">
          <label className="block">
            <span className="text-sm font-medium">
              PR number in {config?.repoOwner}/{config?.repoName}
            </span>
            <input
              value={pr}
              onChange={(e) => setPr(e.target.value)}
              inputMode="numeric"
              placeholder="42"
              className="mt-1 w-40 rounded-md border border-black/15 bg-transparent px-3 py-2 text-sm dark:border-white/20"
            />
          </label>
          <button
            type="submit"
            disabled={loading || !pr}
            className="rounded-md bg-foreground px-4 py-2 text-sm font-medium text-background disabled:opacity-50"
          >
            {loading ? "Analyzing…" : "Analyze"}
          </button>
        </form>
      )}

      {error && <p className="mt-4 text-sm text-red-600 dark:text-red-400">{error}</p>}

      {result && (
        <section className="mt-8">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="text-lg font-semibold">
              <a href={result.pr.htmlUrl} target="_blank" rel="noreferrer" className="hover:underline">
                #{result.pr.number} — {result.pr.title}
              </a>
            </h2>
            <span className="text-xs text-foreground/60">
              by {result.pr.authorLogin} · {result.filesChanged} file
              {result.filesChanged === 1 ? "" : "s"} changed · checked against {result.docLabel} ·
              engine: {result.report.engine}
            </span>
          </div>

          <p className="mt-3 text-sm text-foreground/80">{result.report.summary}</p>

          <ol className="mt-5 space-y-3">
            {result.report.suggestions.map((s, i) => (
              <li key={i} className="rounded-lg border border-black/10 p-4 dark:border-white/15">
                <div className="flex items-center gap-2">
                  <span
                    className={`rounded px-2 py-0.5 text-xs font-medium ${
                      s.action === "add"
                        ? "bg-blue-600/10 text-blue-700 dark:text-blue-300"
                        : "bg-purple-600/10 text-purple-700 dark:text-purple-300"
                    }`}
                  >
                    {s.action === "add" ? "ADD" : "EDIT"}
                  </span>
                  <span className="text-xs text-foreground/60">{s.target}</span>
                </div>
                <div className="mt-2 text-sm font-medium">{s.title}</div>
                <div className="mt-1 text-sm text-foreground/70">{s.rationale}</div>
              </li>
            ))}
          </ol>

          <div className="mt-6 rounded-lg border border-black/10 dark:border-white/15">
            <div className="border-b border-black/10 px-4 py-2 text-xs font-medium text-foreground/60 dark:border-white/15">
              Comment preview (posted to the PR, addressed to @{result.pr.authorLogin})
            </div>
            <pre className="overflow-x-auto whitespace-pre-wrap px-4 py-3 font-mono text-xs leading-relaxed">
              {result.commentBody}
            </pre>
          </div>

          <div className="mt-4 flex items-center gap-3">
            <button
              onClick={postComment}
              disabled={posting || !!postedUrl}
              className="rounded-md bg-foreground px-4 py-2 text-sm font-medium text-background disabled:opacity-50"
            >
              {posting ? "Posting…" : postedUrl ? "Posted ✓" : "Post to PR"}
            </button>
            {postedUrl && (
              <a href={postedUrl} target="_blank" rel="noreferrer" className="text-sm underline">
                View comment on GitHub
              </a>
            )}
          </div>
        </section>
      )}
    </div>
  );
}
