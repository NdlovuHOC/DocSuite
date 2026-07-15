"use client";

import { useEffect, useState } from "react";

interface PublicConfluence {
  baseUrl: string;
  email: string;
  pageId: string;
  pageTitle?: string;
  connected: boolean;
  tokenMasked: string | null;
}
interface PublicConfig {
  repoOwner: string;
  repoName: string;
  connectedLogin?: string;
  hasToken: boolean;
  tokenMasked: string | null;
  docSource: "local" | "confluence";
  confluence: PublicConfluence;
}

const inputCls =
  "mt-1 w-full rounded-md border border-black/15 bg-transparent px-3 py-2 text-sm dark:border-white/20";
const btnCls =
  "rounded-md bg-foreground px-4 py-2 text-sm font-medium text-background disabled:opacity-50";

export default function SettingsPage() {
  const [config, setConfig] = useState<PublicConfig | null>(null);

  // GitHub form
  const [token, setToken] = useState("");
  const [owner, setOwner] = useState("");
  const [repo, setRepo] = useState("");
  const [ghSaving, setGhSaving] = useState(false);
  const [ghError, setGhError] = useState<string | null>(null);
  const [ghOk, setGhOk] = useState<string | null>(null);

  // Confluence form
  const [cfBase, setCfBase] = useState("");
  const [cfEmail, setCfEmail] = useState("");
  const [cfToken, setCfToken] = useState("");
  const [cfPage, setCfPage] = useState("");
  const [cfSaving, setCfSaving] = useState(false);
  const [cfError, setCfError] = useState<string | null>(null);
  const [cfOk, setCfOk] = useState<string | null>(null);

  function applyConfig(c: PublicConfig) {
    setConfig(c);
    setOwner(c.repoOwner);
    setRepo(c.repoName);
    setCfBase(c.confluence.baseUrl);
    setCfEmail(c.confluence.email);
    setCfPage(c.confluence.pageId);
  }

  useEffect(() => {
    fetch("/api/config")
      .then((r) => r.json())
      .then(applyConfig)
      .catch(() => setGhError("Could not load current settings."));
  }, []);

  async function saveGitHub(e: React.FormEvent) {
    e.preventDefault();
    setGhSaving(true);
    setGhError(null);
    setGhOk(null);
    try {
      const res = await fetch("/api/config", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ githubToken: token, repoOwner: owner, repoName: repo }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Failed to save.");
      applyConfig(data);
      setToken("");
      setGhOk(`Connected to ${data.repoOwner}/${data.repoName} as ${data.connectedLogin}.`);
    } catch (err) {
      setGhError(err instanceof Error ? err.message : "Failed to save.");
    } finally {
      setGhSaving(false);
    }
  }

  async function saveConfluence(e: React.FormEvent) {
    e.preventDefault();
    setCfSaving(true);
    setCfError(null);
    setCfOk(null);
    try {
      const res = await fetch("/api/confluence", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ baseUrl: cfBase, email: cfEmail, token: cfToken, pageId: cfPage }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Failed to save.");
      applyConfig(data);
      setCfToken("");
      setCfOk(`Tracking "${data.confluence.pageTitle ?? data.confluence.pageId}" as the doc source.`);
    } catch (err) {
      setCfError(err instanceof Error ? err.message : "Failed to save.");
    } finally {
      setCfSaving(false);
    }
  }

  async function disconnectConfluence() {
    setCfSaving(true);
    setCfError(null);
    setCfOk(null);
    try {
      const res = await fetch("/api/confluence", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ disconnect: true }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Failed.");
      applyConfig(data);
      setCfToken("");
      setCfOk("Disconnected. Using local documentation.");
    } catch (err) {
      setCfError(err instanceof Error ? err.message : "Failed.");
    } finally {
      setCfSaving(false);
    }
  }

  const cf = config?.confluence;

  return (
    <div className="max-w-2xl space-y-12">
      <div>
        <h1 className="text-2xl font-semibold">Settings</h1>
        <p className="mt-2 text-sm text-foreground/70">
          Credentials are entered here and stored by the app (never in a committed file), and
          validated before they&apos;re saved.
        </p>
      </div>

      {/* GitHub */}
      <section>
        <h2 className="text-lg font-semibold">Repository access (GitHub)</h2>
        {config?.hasToken && (
          <div className="mt-3 rounded-lg border border-green-600/30 bg-green-600/5 p-4 text-sm">
            <div className="font-medium text-green-700 dark:text-green-400">Connected</div>
            <div className="mt-1 text-foreground/80">
              {config.repoOwner}/{config.repoName}
              {config.connectedLogin ? ` — acting as ${config.connectedLogin}` : ""}
            </div>
            <div className="mt-1 text-foreground/60">Token on file: {config.tokenMasked}</div>
          </div>
        )}
        <form onSubmit={saveGitHub} className="mt-4 space-y-4">
          <label className="block">
            <span className="text-sm font-medium">GitHub token</span>
            <input
              type="password"
              value={token}
              onChange={(e) => setToken(e.target.value)}
              placeholder={config?.hasToken ? "Leave blank to keep the current token" : "ghp_… or fine-grained token"}
              className={inputCls}
              autoComplete="off"
            />
            <span className="mt-1 block text-xs text-foreground/60">
              <code>Contents: read</code> to analyze, <code>Pull requests: write</code> to post comments.
            </span>
          </label>
          <div className="grid grid-cols-2 gap-4">
            <label className="block">
              <span className="text-sm font-medium">Repo owner</span>
              <input value={owner} onChange={(e) => setOwner(e.target.value)} placeholder="octocat" className={inputCls} />
            </label>
            <label className="block">
              <span className="text-sm font-medium">Repo name</span>
              <input value={repo} onChange={(e) => setRepo(e.target.value)} placeholder="hello-world" className={inputCls} />
            </label>
          </div>
          {ghError && <p className="text-sm text-red-600 dark:text-red-400">{ghError}</p>}
          {ghOk && <p className="text-sm text-green-700 dark:text-green-400">{ghOk}</p>}
          <button type="submit" disabled={ghSaving} className={btnCls}>
            {ghSaving ? "Verifying…" : config?.hasToken ? "Update connection" : "Connect repository"}
          </button>
        </form>
      </section>

      {/* Confluence */}
      <section>
        <h2 className="text-lg font-semibold">Documentation source (Confluence)</h2>
        <p className="mt-1 text-sm text-foreground/70">
          Optional. Connect a Confluence Cloud page to use it as the baseline docs a PR is checked
          against. If not connected, the local documentation is used.
        </p>
        {cf?.connected && config?.docSource === "confluence" && (
          <div className="mt-3 rounded-lg border border-green-600/30 bg-green-600/5 p-4 text-sm">
            <div className="font-medium text-green-700 dark:text-green-400">Active doc source</div>
            <div className="mt-1 text-foreground/80">{cf.pageTitle ?? `Page ${cf.pageId}`}</div>
            <div className="mt-1 text-foreground/60">
              {cf.baseUrl} · page {cf.pageId} · token {cf.tokenMasked}
            </div>
          </div>
        )}
        <form onSubmit={saveConfluence} className="mt-4 space-y-4">
          <label className="block">
            <span className="text-sm font-medium">Site URL</span>
            <input
              value={cfBase}
              onChange={(e) => setCfBase(e.target.value)}
              placeholder="https://your-org.atlassian.net"
              className={inputCls}
            />
          </label>
          <div className="grid grid-cols-2 gap-4">
            <label className="block">
              <span className="text-sm font-medium">Atlassian email</span>
              <input value={cfEmail} onChange={(e) => setCfEmail(e.target.value)} placeholder="you@org.com" className={inputCls} />
            </label>
            <label className="block">
              <span className="text-sm font-medium">API token</span>
              <input
                type="password"
                value={cfToken}
                onChange={(e) => setCfToken(e.target.value)}
                placeholder={cf?.connected ? "Leave blank to keep current" : "Atlassian API token"}
                className={inputCls}
                autoComplete="off"
              />
            </label>
          </div>
          <label className="block">
            <span className="text-sm font-medium">Page URL or ID</span>
            <input
              value={cfPage}
              onChange={(e) => setCfPage(e.target.value)}
              placeholder="https://your-org.atlassian.net/wiki/spaces/DOC/pages/123456/Title — or 123456"
              className={inputCls}
            />
          </label>
          {cfError && <p className="text-sm text-red-600 dark:text-red-400">{cfError}</p>}
          {cfOk && <p className="text-sm text-green-700 dark:text-green-400">{cfOk}</p>}
          <div className="flex items-center gap-3">
            <button type="submit" disabled={cfSaving} className={btnCls}>
              {cfSaving ? "Verifying…" : cf?.connected ? "Update Confluence source" : "Connect Confluence"}
            </button>
            {cf?.connected && (
              <button
                type="button"
                onClick={disconnectConfluence}
                disabled={cfSaving}
                className="rounded-md border border-black/15 px-4 py-2 text-sm font-medium disabled:opacity-50 dark:border-white/20"
              >
                Disconnect (use local)
              </button>
            )}
          </div>
        </form>
      </section>
    </div>
  );
}
