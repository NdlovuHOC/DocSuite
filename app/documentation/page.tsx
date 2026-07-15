"use client";

import { useEffect, useState } from "react";

export default function DocumentationPage() {
  const [content, setContent] = useState("");
  const [loaded, setLoaded] = useState(false);
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const [confluenceActive, setConfluenceActive] = useState(false);
  const [confluenceTitle, setConfluenceTitle] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/documentation")
      .then((r) => r.json())
      .then((d: { content: string }) => {
        setContent(d.content);
        setLoaded(true);
      })
      .catch(() => setLoaded(true));
    fetch("/api/config")
      .then((r) => r.json())
      .then((c: { docSource?: string; confluence?: { pageTitle?: string; pageId?: string } }) => {
        if (c.docSource === "confluence") {
          setConfluenceActive(true);
          setConfluenceTitle(c.confluence?.pageTitle ?? c.confluence?.pageId ?? null);
        }
      })
      .catch(() => {});
  }, []);

  async function save() {
    setSaving(true);
    setStatus(null);
    try {
      const res = await fetch("/api/documentation", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ content }),
      });
      if (!res.ok) throw new Error("Save failed");
      setStatus("Saved.");
    } catch {
      setStatus("Save failed.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div>
      <h1 className="text-2xl font-semibold">Documentation</h1>
      <p className="mt-2 text-sm text-foreground/70">
        The baseline documentation each pull request is checked against. Keep it current with your
        repository — the analysis flags where a PR outpaces what&apos;s written here.
      </p>

      {confluenceActive && (
        <div className="mt-4 rounded-lg border border-amber-500/40 bg-amber-500/5 p-4 text-sm">
          Confluence is the active documentation source
          {confluenceTitle ? ` (“${confluenceTitle}”)` : ""}, so analysis uses that page. This local
          copy is the fallback — edit it here or switch back in{" "}
          <a href="/settings" className="font-medium underline">
            Settings
          </a>
          .
        </div>
      )}

      <textarea
        value={content}
        onChange={(e) => setContent(e.target.value)}
        disabled={!loaded}
        spellCheck={false}
        className="mt-6 h-[28rem] w-full rounded-lg border border-black/15 bg-transparent p-4 font-mono text-sm leading-relaxed dark:border-white/20"
      />

      <div className="mt-3 flex items-center gap-3">
        <button
          onClick={save}
          disabled={saving || !loaded}
          className="rounded-md bg-foreground px-4 py-2 text-sm font-medium text-background disabled:opacity-50"
        >
          {saving ? "Saving…" : "Save documentation"}
        </button>
        {status && <span className="text-sm text-foreground/70">{status}</span>}
      </div>
    </div>
  );
}
