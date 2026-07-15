import fs from "node:fs";
import { PATHS } from "./paths";

/**
 * App configuration store. Tokens and settings are entered in the app's
 * Settings screen and persisted here — never in .env files or committed
 * source. Today that's a gitignored local JSON file; on AWS this module will
 * back onto SSM Parameter Store (settings) + Secrets Manager (the token),
 * with the rest of the app unchanged because it only ever calls these
 * functions.
 */
/** Confluence Cloud connection (read-only doc source). Stored in-app like the
 * GitHub token — never in .env. */
export interface ConfluenceConfig {
  /** Site root, e.g. https://your-org.atlassian.net (no trailing /wiki). */
  baseUrl: string;
  email: string;
  token: string;
  pageId: string;
  pageTitle?: string;
  connectedAt?: string;
}

export interface AppConfig {
  githubToken: string;
  repoOwner: string;
  repoName: string;
  /** Login of the account the token belongs to, captured at connect time. */
  connectedLogin?: string;
  connectedAt?: string;
  /** Where the baseline documentation comes from. Defaults to "local". */
  docSource?: "local" | "confluence";
  confluence?: ConfluenceConfig;
}

export interface PublicConfluence {
  baseUrl: string;
  email: string;
  pageId: string;
  pageTitle?: string;
  connected: boolean;
  tokenMasked: string | null;
  connectedAt?: string;
}

export type PublicConfig = {
  repoOwner: string;
  repoName: string;
  connectedLogin?: string;
  connectedAt?: string;
  hasToken: boolean;
  tokenMasked: string | null;
  docSource: "local" | "confluence";
  confluence: PublicConfluence;
};

export function loadConfig(): AppConfig | null {
  try {
    const raw = fs.readFileSync(PATHS.config, "utf-8");
    return JSON.parse(raw) as AppConfig;
  } catch {
    return null;
  }
}

export function saveConfig(config: AppConfig): void {
  fs.mkdirSync(PATHS.root, { recursive: true });
  // 0600 so the token file isn't world-readable on shared machines.
  fs.writeFileSync(PATHS.config, JSON.stringify(config, null, 2), { mode: 0o600 });
}

/** Last 4 chars only, so the UI can confirm which token is set without leaking it. */
export function maskToken(token: string): string {
  if (token.length <= 4) return "••••";
  return "••••••••" + token.slice(-4);
}

function toPublicConfluence(c: ConfluenceConfig | undefined): PublicConfluence {
  if (!c) {
    return { baseUrl: "", email: "", pageId: "", connected: false, tokenMasked: null };
  }
  return {
    baseUrl: c.baseUrl,
    email: c.email,
    pageId: c.pageId,
    pageTitle: c.pageTitle,
    connected: !!c.token,
    tokenMasked: c.token ? maskToken(c.token) : null,
    connectedAt: c.connectedAt,
  };
}

/** Config shape safe to send to the browser — raw tokens are stripped. */
export function toPublicConfig(config: AppConfig | null): PublicConfig {
  if (!config) {
    return {
      repoOwner: "",
      repoName: "",
      hasToken: false,
      tokenMasked: null,
      docSource: "local",
      confluence: toPublicConfluence(undefined),
    };
  }
  return {
    repoOwner: config.repoOwner,
    repoName: config.repoName,
    connectedLogin: config.connectedLogin,
    connectedAt: config.connectedAt,
    hasToken: !!config.githubToken,
    tokenMasked: config.githubToken ? maskToken(config.githubToken) : null,
    docSource: config.docSource ?? "local",
    confluence: toPublicConfluence(config.confluence),
  };
}
