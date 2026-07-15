import fs from "node:fs";
import { PATHS } from "./paths";
import { getConfluencePage } from "./confluence";
import type { AppConfig } from "./store";
import { logger } from "./logger";

/**
 * The baseline documentation the tool checks pull requests against.
 *
 * `readDocumentation` / `writeDocumentation` are the *local* source — the
 * user-edited copy under .doc-suite/ (falling back to the committed seed), and
 * what the in-app Documentation editor reads/writes. Local file today; S3 on
 * AWS later.
 */
export function readDocumentation(): string {
  try {
    return fs.readFileSync(PATHS.documentation, "utf-8");
  } catch {
    try {
      return fs.readFileSync(PATHS.seedDocumentation, "utf-8");
    } catch {
      return "";
    }
  }
}

export function writeDocumentation(content: string): void {
  fs.mkdirSync(PATHS.root, { recursive: true });
  fs.writeFileSync(PATHS.documentation, content);
}

export interface ResolvedDocumentation {
  content: string;
  source: "local" | "confluence";
  label: string;
}

/**
 * Source-aware documentation resolver used by the analyzer. When Confluence is
 * the configured source it fetches the tracked page live; otherwise it falls
 * back to the local doc. If a Confluence fetch fails, it degrades to the local
 * doc rather than failing the whole analysis.
 */
export async function resolveDocumentation(
  config: AppConfig | null,
): Promise<ResolvedDocumentation> {
  const c = config?.confluence;
  if (config?.docSource === "confluence" && c?.pageId && c.token) {
    try {
      const { title, text } = await getConfluencePage(c);
      return { content: text, source: "confluence", label: `Confluence · ${title}` };
    } catch (err) {
      logger.warn("documentation.confluence_fallback", {
        pageId: c.pageId,
        reason: err instanceof Error ? err.message : "unknown",
      });
      return {
        content: readDocumentation(),
        source: "local",
        label: "Local documentation (Confluence fetch failed)",
      };
    }
  }
  return { content: readDocumentation(), source: "local", label: "Local documentation" };
}
