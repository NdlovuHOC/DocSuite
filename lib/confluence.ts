import { logger } from "./logger";

/**
 * Confluence Cloud REST client (read-only). Auth is HTTP Basic with an
 * Atlassian account email + API token, entered in the app's Settings and
 * stored in the app config — never in .env. Used to pull a page's content as
 * the baseline documentation a PR is checked against.
 */
export interface ConfluenceCreds {
  /** Site root, e.g. https://your-org.atlassian.net (no trailing /wiki). */
  baseUrl: string;
  email: string;
  token: string;
  pageId: string;
}

export class ConfluenceError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = "ConfluenceError";
  }
}

/** Normalize whatever the user pastes into a bare site root (strip /wiki + trailing slash). */
export function normalizeBaseUrl(input: string): string {
  return input
    .trim()
    .replace(/\/+$/, "")
    .replace(/\/wiki$/i, "");
}

/**
 * Accept either a raw numeric page id or a full Confluence page URL like
 * https://org.atlassian.net/wiki/spaces/SP/pages/123456/Title and return the id.
 */
export function parsePageId(input: string): string {
  const trimmed = input.trim();
  if (/^\d+$/.test(trimmed)) return trimmed;
  const m = trimmed.match(/\/pages\/(\d+)/);
  return m ? m[1] : trimmed;
}

function authHeader(email: string, token: string): string {
  const basic = Buffer.from(`${email}:${token}`).toString("base64");
  return `Basic ${basic}`;
}

interface PageResponse {
  id: string;
  title: string;
  body?: { storage?: { value?: string } };
  version?: { number: number };
}

async function fetchPage(creds: ConfluenceCreds): Promise<PageResponse> {
  const base = normalizeBaseUrl(creds.baseUrl);
  const url = `${base}/wiki/api/v2/pages/${parsePageId(creds.pageId)}?body-format=storage`;
  const res = await fetch(url, {
    headers: {
      Authorization: authHeader(creds.email, creds.token),
      Accept: "application/json",
    },
  });
  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    throw new ConfluenceError(
      `Confluence ${res.status} fetching page: ${detail.slice(0, 200)}`,
      res.status,
    );
  }
  return (await res.json()) as PageResponse;
}

/**
 * Verify the credentials and page access in one call. Returns the page title
 * so the app can show which page it's tracking.
 */
export async function verifyConfluence(creds: ConfluenceCreds): Promise<{ title: string }> {
  const page = await fetchPage(creds);
  return { title: page.title };
}

/** Fetch the page and return its content as plain text plus its title. */
export async function getConfluencePage(
  creds: ConfluenceCreds,
): Promise<{ title: string; text: string }> {
  const page = await fetchPage(creds);
  const storage = page.body?.storage?.value ?? "";
  logger.info("confluence.page_fetched", { pageId: parsePageId(creds.pageId), version: page.version?.number });
  return { title: page.title, text: storageToText(storage) };
}

/**
 * Convert Confluence "storage format" (XHTML with macros) to plain text.
 * Good enough for the heuristic analyzer's substring checks and as input for
 * the future AgentCore agent — block-level tags become line breaks, remaining
 * tags are stripped, and the common entities are decoded.
 */
export function storageToText(storage: string): string {
  return storage
    .replace(/<\s*br\s*\/?>/gi, "\n")
    .replace(/<\/(p|h[1-6]|li|tr|div|blockquote)\s*>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}
